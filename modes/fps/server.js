'use strict';
// ---------------------------------------------------------------------------
// Mode « FPS ». Le jeu 3D tourne dans le navigateur de chaque élève (public/game.js).
// Deux variantes, choisies au lancement :
//   - « robots » : chacun dans SA propre arène contre des vagues de robots ;
//   - « pvp »    : tous dans la même arène, on s'étourdit entre élèves.
// Le serveur gère les questions, les munitions, le classement et le rapport ;
// en PvP il est aussi seul juge des points de vie (les navigateurs annoncent leurs
// touches, le serveur vérifie munitions, distances et cadence avant d'appliquer).
//   - vague de questions → munitions (balles + roquettes)
//   - étourdi → 1 question pour revenir ; plus de munitions → 2 questions
// ---------------------------------------------------------------------------
const { Session } = require('../../lib/session');
const MAPS = require('./public/maps.js');   // cartes : même fichier que le jeu

// munitions gagnées par réponse : [balles, roquettes]
const GAIN = { correct: [12, 2], wrongAcc: [5, 0], wrong: [2, 0] };
const MAX_AMMO = [60, 10];
const MAX_KILLS_PER_SEC = 6;     // mode robots : garde-fou sur les robots annoncés

// PvP
const HP = 100;
const DMG = { body: 34, head: 68, punch: 40, rocketMax: 90 };
// AWP (arme bonus) : posé au point le plus en vue de la carte (maps.js), un tir = étourdi, 5 balles.
// Vidé : il revient à sa place après 30 s ; porteur étourdi, parti ou déconnecté : après 5 s.
const SNIPER = { ammo: 5, dmg: 100, rate: 1200, respawn: 30000, dropped: 5000, range: 90 };
const RATE = { revolver: 280, rocket: 800, punch: 400 };   // ms minimum entre deux actions (≈ cadence du jeu)
const EMOTES = 16;               // nombre de danses et gestes (danses.js)
const PROTECT_MS = 4000;         // protection après chaque retour dans l'arène (finit dès qu'on attaque)
const MENU_PROTECT_MAX = 30000;  // réglages ouverts pendant la protection : invisible, au plus 30 s
const STUN_DELAY = 1500;         // temps entre « Étourdi » et la question (évite les clics réflexes)
const FREQ = {
  low: { burst: 2, every: 90000 },
  med: { burst: 3, every: 70000 },
  high: { burst: 4, every: 50000 },
};

const num = (v, d = 0) => (Number.isFinite(Number(v)) ? Number(v) : d);
const dist3 = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

class FpsSession extends Session {
  static id = 'fps';
  static meta = {
    name: 'FPS — tournoi médiéval',
    icon: 'castle',
    description: 'Combat à l\'arbalète et au bâton de feu, à la première personne, sur la place du village ou dans une citadelle : les bonnes réponses rechargent les armes. Contre des brigands, ou chacun pour soi entre élèves. Sur PC, souris conseillée.',
  };
  static accommodationsHint = 'les mauvaises réponses donnent aussi quelques carreaux';
  static settings = [
    { key: 'variant', label: 'Mode de jeu', type: 'select', default: 'robots',
      options: [
        { value: 'robots', label: 'Contre des brigands (chacun dans son arène)' },
        { value: 'pvp', label: 'Chacun pour soi (les élèves s\'affrontent)' },
      ] },
    { key: 'map', label: 'Carte', type: 'select', default: 'place',
      options: [
        { value: 'place', label: 'La place du village' },
        { value: 'citadelle', label: 'La citadelle (sur plusieurs étages)' },
        { value: 'gue', label: 'Le gué des deux forts (rivière et pont)' },
      ] },
    { key: 'frequency', label: 'Fréquence des questions', type: 'select', default: 'med',
      options: [
        { value: 'low', label: 'Basse — 2 questions / 90 s' },
        { value: 'med', label: 'Moyenne — 3 questions / 70 s' },
        { value: 'high', label: 'Haute — 4 questions / 50 s' },
      ] },
  ];
  static help = {
    text: 'Réponds aux questions pour recharger tes armes (carreaux d\'arbalète et boules de feu), puis étourdis un maximum d\'adversaires. '
      + 'Étourdi ou plus de munitions ? Retour aux questions. Clique dans le jeu pour viser à la souris.',
    controls: [
      ['WASD', 'bouger'],
      ['Souris / Flèches', 'viser'],
      ['Clic / Entrée', 'tirer'],
      ['Espace', 'sauter'],
      ['Maj', 'dash'],
      ['C', 'glisser'],
      ['Clic droit / F', 'couteau'],
      ['Q', 'dernière arme'],
      ['B', 'danser'],
    ],
  };
  static columns = [
    { key: 'kills', label: 'Étourdis' },
    { key: 'downs', label: 'Subis' },
  ];

  get freq() { return FREQ[this.settings.frequency]; }
  get pvp() { return this.settings.variant === 'pvp'; }

  get map() { return MAPS.get(this.settings.map); }

  clientInfo() { return { variant: this.settings.variant, map: this.map.id }; }

  initPlayer(p) {
    Object.assign(p, {
      ammo: [0, 0], kills: 0, downs: 0, killTimes: [],
      x: 0, y: 0, z: 0, yaw: 0, pitch: 0, sl: 0, hp: HP, invulnUntil: 0,
      last: { shoot: 0, rocket: 0, punch: 0, snipe: 0 }, sniper: 0, pendingRevive: false, spawned: false,
      em: 0, emX: 0, emZ: 0,
    });
  }

  playerScore(p) { return { kills: p.kills, downs: p.downs }; }
  compareRows(a, b) { return b.kills - a.kills || b.accuracy - a.accuracy || a.downs - b.downs; }
  stateIcon(p) { return { quiz: 'quiz', play: 'arena', away: 'away' }[p.state] || p.state; }
  nextQuizIn(now) { return this.nextBurstAt - now; }

  sendAmmo(p) { this.emitTo(p, 'fps:ammo', p.ammo.slice()); }

  onStart(now) {
    this.sniper = { available: true, holder: null, respawnAt: 0 };
    for (const p of this.players.values()) p.sniper = 0;
    this.nextBurstAt = now + this.freq.every;
    const ids = [];
    for (const p of this.players.values()) {
      if (p.connected) { this.startQuiz(p, this.freq.burst, 'burst'); ids.push(p); }
      else p.state = 'away';
    }
    this.freezeClock(ids, this.freq.burst);   // quiz de départ : le temps de partie ne démarre qu'après
  }
  onLateJoin(p) { this.startQuiz(p, this.freq.burst, 'burst'); }
  onRejoin(p) { p.spawned = false; p.reviveAt = 0; p.guard = false; this.startQuiz(p, 1, 'burst'); }

  onAnswer(p, { correct, hasty }) {
    // réponse au hasard (anti-hasard) : pas de munitions
    const g = hasty ? [0, 0] : correct ? GAIN.correct : (this.settings.accommodations ? GAIN.wrongAcc : GAIN.wrong);
    const before = p.ammo.slice();
    p.ammo = p.ammo.map((a, i) => Math.min(MAX_AMMO[i], a + g[i]));
    const gained = p.ammo.map((a, i) => a - before[i]);
    const reward = [gained[0] ? `+${gained[0]} carreaux` : '', gained[1] ? `+${gained[1]} boules de feu` : ''].filter(Boolean).join(', ');
    let retry = false;
    if (p.quiz.reason === 'revive' && !correct && !this.settings.accommodations && p.quiz.misses < 2) {
      p.quiz.misses++;
      retry = true;
    }
    return { reward, retry, extra: { ammo: p.ammo.slice() } };
  }

  // choisit le point d'apparition le plus éloigné des joueurs en jeu
  spawnPoint(p) {
    const list = this.map.spawns;
    let best = list[0], bestD = -1;
    for (const [x, y, z] of list) {
      let d = Infinity;
      for (const o of this.players.values()) {
        if (o === p || o.state !== 'play') continue;
        d = Math.min(d, Math.hypot(o.x - x, o.y - y, o.z - z));
      }
      d += Math.random() * 4;
      if (d > bestD) { bestD = d; best = [x, y, z]; }
    }
    return best;
  }

  onQuizDone(p) {
    p.state = 'play';
    p.em = 0;
    const out = { ammo: p.ammo.slice() };
    if (this.pvp) {
      // en PvP : réapparition après un étourdissement (ou à la première entrée)
      if (p.pendingRevive || !p.spawned) {
        const [x, y, z] = this.spawnPoint(p);
        Object.assign(p, { x, y, z, yaw: Math.atan2(x, z), hp: HP, spawned: true });
        out.spawn = { x, y, z, yaw: p.yaw };
        out.revive = true;
      }
      // après chaque série de questions : quelques secondes protégé (le temps de se repérer / régler la souris)
      p.invulnUntil = Date.now() + PROTECT_MS;
      p.guard = false;
      out.hp = p.hp;
    } else {
      out.revive = p.pendingRevive;
    }
    p.pendingRevive = false;
    return out;
  }

  startQuiz(p, n, reason) {
    if (reason === 'revive') p.pendingRevive = true;
    super.startQuiz(p, n, reason);
  }

  // ------------------------------------------------------------------ PvP
  findTarget(id) {
    for (const o of this.players.values()) if (o.id === Number(id)) return o;
    return null;
  }

  canHit(attacker, target) {
    return target && target !== attacker && target.state === 'play' && target.hp > 0 && !target.guard
      && !target.reviveAt && Date.now() >= target.invulnUntil;
  }

  // attaquer met fin à sa propre protection
  attacked(p) { p.invulnUntil = 0; p.guard = false; p.em = 0; }

  // étourdi : la question arrive un peu plus tard (update)
  stun(p) {
    p.reviveAt = Date.now() + STUN_DELAY;
    p.em = 0;
    if (p.sniper) this.dropSniper(p, SNIPER.dropped);
  }

  // l'AWP quitte son porteur et revient au centre après un délai
  dropSniper(p, delay) {
    p.sniper = 0;
    this.emitTo(p, 'fps:sniperAmmo', { ammo: 0 });
    this.sniper = { available: false, holder: null, respawnAt: Date.now() + delay };
    this.sniperChanged();
  }

  sniperState() { return { available: this.sniper.available }; }
  // pour la mini-carte du prof seulement : qui la porte, ou dans combien de secondes elle revient
  sniperChanged() {
    const sn = this.sniper;
    this.emitAll('fps:sniper', this.sniperState());
    this.emitHost('fps:sniperInfo', { available: sn.available, by: sn.holder ? sn.holder.id : 0, back: sn.available || sn.holder ? 0 : Math.max(0, sn.respawnAt - Date.now()) });
  }

  damage(target, amount, attacker, push) {
    if (!this.canHit(attacker, target) || amount <= 0) return;
    target.hp = Math.max(0, target.hp - Math.round(amount));
    target.lastHurt = Date.now();
    this.emitTo(target, 'fps:hit', { by: attacker ? attacker.name : '', dmg: Math.round(amount), hp: target.hp, push: push || null });
    this.emitTo(attacker, 'fps:hitconfirm', { id: target.id, dmg: Math.round(amount), stun: target.hp <= 0 });
    if (target.hp > 0) return;
    target.downs++;
    attacker.kills++;
    this.emitAll('feed', { a: attacker.name, ac: attacker.color, v: target.name, vc: target.color, ai: attacker.id, vi: target.id });
    this.emitTo(attacker, 'you:scored', { stuns: attacker.kills, victim: target.name });
    this.stun(target);
  }

  pvpAction(p, type, data) {
    const now = Date.now();
    if (type === 'guard') {
      // menu des réglages ouvert : invisible et intouchable, seulement si on était encore protégé
      if (data.on && (now < p.invulnUntil || p.guard)) { p.guard = true; p.guardUntil = now + MENU_PROTECT_MAX; }
      else if (!data.on && p.guard) { p.guard = false; p.invulnUntil = now + 1500; }
      return;
    }
    if (type === 'pos') {
      const ARENA = this.map.arena;
      const x = Math.max(-ARENA, Math.min(ARENA, num(data.x, p.x)));
      const z = Math.max(-ARENA, Math.min(ARENA, num(data.z, p.z)));
      const y = Math.max(-1, Math.min(24, num(data.y, p.y)));
      // pas de téléportation : au plus 6 m par message (≈ 120 m/s à 20 envois par seconde)
      const d = Math.hypot(x - p.x, y - p.y, z - p.z);
      const k = d > 6 ? 6 / d : 1;
      p.x += (x - p.x) * k; p.y += (y - p.y) * k; p.z += (z - p.z) * k;
      p.yaw = num(data.yaw, p.yaw); p.pitch = num(data.pitch, p.pitch); p.sl = data.sl ? 1 : 0;
      if (p.em && Math.hypot(p.x - p.emX, p.z - p.emZ) > 1) p.em = 0;   // on bouge : la danse s'arrête
      return;
    }
    if (type === 'emote') {
      // danse ou geste (roue, touche B) : 0 à 15, -1 = arrêt ; les autres le voient dans fps:state
      const i = Math.floor(num(data.id, -1));
      p.em = i >= 0 && i < EMOTES && p.hp > 0 && !p.reviveAt ? i + 1 : 0;
      p.emX = p.x; p.emZ = p.z;
      return;
    }
    if (type === 'shoot') {
      if (p.ammo[0] <= 0 || now - p.last.shoot < RATE.revolver - 60) return;
      p.last.shoot = now;
      p.ammo[0]--;
      this.attacked(p);
      const t = data.hit ? this.findTarget(data.hit) : null;
      if (t && this.canHit(p, t) && dist3(p, t) < 90) this.damage(t, data.head ? DMG.head : DMG.body, p);
      const e = Array.isArray(data.e) ? data.e.slice(0, 3).map(v => num(v)) : null;
      this.emitAll('fps:shot', { id: p.id, e });
      return;
    }
    if (type === 'pickup') {
      if (!this.sniper.available || p.hp <= 0 || p.reviveAt || dist3(p, { x: this.map.sniper[0], y: this.map.sniper[1], z: this.map.sniper[2] }) > 3) return;
      this.sniper = { available: false, holder: p, respawnAt: 0 };
      p.sniper = SNIPER.ammo;
      this.emitTo(p, 'fps:sniperAmmo', { ammo: p.sniper });
      this.sniperChanged();
      return;
    }
    if (type === 'snipe') {
      if (p.sniper <= 0 || p.hp <= 0 || now - p.last.snipe < SNIPER.rate - 100) return;
      p.last.snipe = now;
      p.sniper--;
      this.attacked(p);
      const t = data.hit ? this.findTarget(data.hit) : null;
      if (t && this.canHit(p, t) && dist3(p, t) < SNIPER.range) this.damage(t, SNIPER.dmg, p);
      const e = Array.isArray(data.e) ? data.e.slice(0, 3).map(v => num(v)) : null;
      this.emitAll('fps:shot', { id: p.id, e, k: 's' });
      if (p.sniper <= 0) this.dropSniper(p, SNIPER.respawn);
      else this.emitTo(p, 'fps:sniperAmmo', { ammo: p.sniper });
      return;
    }
    if (type === 'rocket') {
      if (p.ammo[1] <= 0 || now - p.last.rocket < RATE.rocket - 80) return;
      p.last.rocket = now;
      p.ammo[1]--;
      this.attacked(p);
      p.rocketsInFlight = (p.rocketsInFlight || 0) + 1;
      const o = Array.isArray(data.o) ? data.o.map(v => num(v)) : [p.x, p.y + 1.5, p.z];
      const dir = Array.isArray(data.d) ? data.d.map(v => num(v)) : [0, 0, -1];
      this.emitAll('fps:rocket', { id: p.id, k: num(data.k), o, d: dir });
      return;
    }
    if (type === 'boom') {
      // explosion d'une roquette tirée : le navigateur du tireur calcule qui est dans le souffle
      if (!p.rocketsInFlight) return;
      p.rocketsInFlight--;
      const at = Array.isArray(data.p) ? { x: num(data.p[0]), y: num(data.p[1]), z: num(data.p[2]) } : null;
      if (!at) return;
      this.emitAll('fps:boom', { id: p.id, k: num(data.k), p: [at.x, at.y, at.z] });
      for (const h of Array.isArray(data.hits) ? data.hits.slice(0, 12) : []) {
        const t = this.findTarget(h.id);
        if (!t || !this.canHit(p, t)) continue;
        const d = dist3(at, { x: t.x, y: t.y + 0.9, z: t.z });
        if (d > 5.5) continue;                                   // trop loin de l'explosion selon le serveur
        const dmg = Math.min(DMG.rocketMax, Math.max(0, num(h.dmg)));
        const push = [at.x, at.y, at.z].map((c, i) => [t.x, t.y + 0.9, t.z][i] - c);
        const pl = Math.hypot(...push) || 1;
        this.damage(t, dmg, p, push.map(c => (c / pl) * 12));
      }
      return;
    }
    if (type === 'punch') {
      if (now - p.last.punch < RATE.punch - 60) return;
      p.last.punch = now;
      this.attacked(p);
      const t = this.findTarget(data.id);
      if (t && this.canHit(p, t) && dist3(p, t) < 3.6) {
        const dx = t.x - p.x, dz = t.z - p.z, l = Math.hypot(dx, dz) || 1;
        this.damage(t, DMG.punch, p, [(dx / l) * 14, 4, (dz / l) * 14]);
      }
    }
  }

  onAction(p, type, data) {
    if (type === 'ammo') {
      // le navigateur signale les munitions restantes (seulement à la baisse)
      if (Array.isArray(data.ammo)) p.ammo = p.ammo.map((a, i) => Math.max(0, Math.min(a, Number(data.ammo[i]) || 0)));
      return;
    }
    if ((type === 'empty' || type === 'reload') && p.state === 'play') { this.startQuiz(p, 2, 'reload'); return; }
    if (p.reviveAt) return;      // étourdi, en attente de la question
    if (this.pvp) { if (p.state === 'play') this.pvpAction(p, type, data); return; }

    // mode robots
    if (type === 'kill' && p.state === 'play') {
      const now = Date.now();
      p.killTimes = p.killTimes.filter(t => now - t < 1000);
      if (p.killTimes.length >= MAX_KILLS_PER_SEC) return;
      p.killTimes.push(now);
      p.kills++;
      this.emitAll('feed', { a: p.name, ac: p.color, v: data.head ? 'un brigand (tête)' : 'un brigand', vc: '#9ca3af' });
    } else if (type === 'down' && p.state === 'play') {
      p.downs++;
      this.stun(p);
    }
  }

  update(now) {
    if (now >= this.nextBurstAt) {
      this.nextBurstAt = now + this.freq.every;
      if (this.endAt - now > 20000) {
        const ids = [];
        for (const p of this.players.values()) {
          if (p.connected && p.state === 'play' && !p.reviveAt) { this.startQuiz(p, this.freq.burst, 'burst'); ids.push(p); }
        }
        this.freezeClock(ids, this.freq.burst);   // temps de partie arrêté pendant le quiz général
      }
    }
    for (const p of this.players.values()) {
      if (p.reviveAt && now >= p.reviveAt) {
        p.reviveAt = 0;
        if (p.state === 'play') this.startQuiz(p, 1, 'revive');
        else p.pendingRevive = true;      // déjà dans des questions : il réapparaîtra à la fin
      }
      if (p.guard && now > p.guardUntil) { p.guard = false; p.invulnUntil = 0; }
    }
    if (this.pvp) {
      // régénération identique à celle du jeu : +10 PV/s après 3 s sans être touché
      for (const p of this.players.values()) {
        if (p.state === 'play' && p.hp > 0 && p.hp < HP && now - (p.lastHurt || 0) > 3000) p.hp = Math.min(HP, p.hp + 10 / 30);
      }
    }
    // PvP : position de tout le monde, ~15 fois par seconde
    if (this.pvp) {
      const sn = this.sniper, h = sn.holder;
      if (h && !h.connected) this.dropSniper(h, SNIPER.dropped);
      else if (!sn.available && !h && now >= sn.respawnAt) { sn.available = true; this.sniperChanged(); }
      // rappel régulier : pour ceux qui viennent d'arriver
      if (this.tickCount % 30 === 0) this.sniperChanged();
    }
    if (this.pvp && this.tickCount % 2 === 0) {
      // couronne : le premier du classement (au moins un étourdi)
      let lead = null;
      for (const p of this.players.values()) if (p.kills > 0 && (!lead || p.kills > lead.kills)) lead = p;
      const ps = [];
      for (const p of this.players.values()) {
        if (p.state !== 'play' || p.guard) continue;
        ps.push({
          i: p.id, x: +p.x.toFixed(2), y: +p.y.toFixed(2), z: +p.z.toFixed(2),
          w: +p.yaw.toFixed(3), t: +p.pitch.toFixed(2), sl: p.sl, h: Math.round(p.hp), v: now < p.invulnUntil ? 1 : 0,
          c: p === lead ? 1 : 0, e: p.em,
        });
      }
      this.emitAll('fps:state', ps);
    }
  }
}

module.exports = FpsSession;
