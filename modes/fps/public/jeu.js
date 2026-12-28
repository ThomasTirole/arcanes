// Mode « FPS » — côté navigateur. Le jeu 3D tourne dans une iframe (index.html?embed=1) ;
// ce fichier fait le lien entre l'iframe et la partie (questions, munitions, classement).
(function () {
  'use strict';

  // plan des cartes (partagé avec le jeu et le serveur), pour la mini-carte du prof
  if (!window.FpsMaps) { const sc = document.createElement('script'); sc.src = '/modes/fps/maps.js'; document.head.append(sc); }
  const mapParam = ctx => '&map=' + encodeURIComponent((ctx.info && ctx.info.map) || 'place');

  function createPlayer(ctx) {
    const { socket, root } = ctx;
    const { el } = ctx.ui;
    const pvp = ctx.info && ctx.info.variant === 'pvp';
    const frame = el('iframe', {
      src: '/modes/fps/index.html?embed=1' + (pvp ? '&mode=pvp' : '') + mapParam(ctx), class: 'fps-frame', allow: 'fullscreen; pointer-lock', title: 'Jeu FPS',
    });
    root.replaceChildren(frame);
    let ready = false, kills = 0, ammoTimer = 0, lastAmmo = null;
    const queue = [];
    const send = msg => {
      if (ready && frame.contentWindow) frame.contentWindow.postMessage({ arcanesFps: true, ...msg }, location.origin);
      else queue.push(msg);
    };

    window.addEventListener('message', ev => {
      if (ev.origin !== location.origin || ev.source !== frame.contentWindow || !ev.data || !ev.data.arcanesFps) return;
      const m = ev.data;
      if (m.t === 'ready') {
        ready = true;
        while (queue.length) send(queue.shift());
      } else if (m.t === 'kill') {
        kills++;
        ctx.action('kill', { head: !!m.head, air: !!m.air, how: String(m.how || '') });
      } else if (m.t === 'down') {
        flushAmmo();
        ctx.action('down', {});
      } else if (m.t === 'empty' || m.t === 'reload') {
        flushAmmo();
        ctx.action(m.t, {});
      } else if (pvp && PVP_ACTIONS.includes(m.t)) {
        const { t, arcanesFps, ...data } = m;
        ctx.action(t, data);
      } else if (m.t === 'ammoLeft') {
        lastAmmo = m.ammo;
        clearTimeout(ammoTimer);
        ammoTimer = setTimeout(flushAmmo, 800);
      }
    });

    function flushAmmo() {
      clearTimeout(ammoTimer);
      if (lastAmmo) { ctx.action('ammo', { ammo: lastAmmo }); lastAmmo = null; }
    }

    socket.on('fps:ammo', a => send({ t: 'ammo', ammo: a }));
    if (pvp) {
      // événements de la partie commune → jeu (seulement quand l'iframe est prête : pas de file d'attente)
      const live = msg => { if (ready && frame.contentWindow) frame.contentWindow.postMessage({ arcanesFps: true, ...msg }, location.origin); };
      socket.on('fps:state', ps => live({ t: 'state', ps }));
      socket.on('fps:shot', m => live({ t: 'shot', ...m }));
      socket.on('fps:rocket', m => live({ t: 'rocket', ...m }));
      socket.on('fps:boom', m => live({ t: 'boom', ...m }));
      socket.on('fps:sniper', m => live({ t: 'sniper', ...m }));
      socket.on('fps:sniperAmmo', m => send({ t: 'sniperAmmo', ...m }));
      socket.on('fps:hit', m => send({ t: 'hit', ...m }));
      socket.on('fps:hitconfirm', m => send({ t: 'hitconfirm', ...m }));
      socket.on('you:scored', m => { kills = m.stuns; send({ t: 'scored', ...m }); });
    }

    return {
      setPlayers(players) {
        if (pvp) send({ t: 'roster', me: ctx.myId, players: players.map(p => ({ id: p.id, name: p.name, color: p.color })) });
      },
      onStart() { kills = 0; send({ t: 'reset' }); },
      reasons: {
        burst: ['Quiz : recharge tes armes', '#fde68a'],
        revive: ['Étourdi ! Réponds pour revenir', '#fca5a5'],
        reload: ['Plus de munitions : recharge', '#93c5fd'],
      },
      onQuizOpen() {
        flushAmmo();
        send({ t: 'pause' });
        try { frame.blur(); window.focus(); } catch (e) { /* rien */ }
      },
      quizHeader: () => el('span', { class: 'pill' }, ctx.ui.icon('sword', { size: 16, color: '#f0d79a' }), pvp ? ` ${kills} étourdis` : ` ${kills} brigands`),
      onQuizResult(res) { if (res.ammo) send({ t: 'ammo', ammo: res.ammo }); },
      onQuizDone(res) {
        if (res.ammo) send({ t: 'ammo', ammo: res.ammo });
        if (res.revive) send({ t: 'revive', spawn: res.spawn });
        send({ t: 'resume' });
        setTimeout(() => { try { frame.focus(); } catch (e) { /* rien */ } }, 50);
      },
      hide() { send({ t: 'pause' }); },
    };
  }

  const PVP_ACTIONS = ['pos', 'shoot', 'rocket', 'boom', 'punch', 'guard', 'pickup', 'snipe', 'emote'];

  // Vue du prof : grand classement en direct (+ carte vue du dessus en PvP)
  function createSpectator(ctx) {
    if (ctx.info && ctx.info.variant === 'pvp') return createPvpSpectator(ctx);
    const { socket, root } = ctx;
    const { el, dot } = ctx.ui;
    const board = el('div', { class: 'fps-board' });
    const feed = el('div', { class: 'feed', style: 'top:12px' });
    root.replaceChildren(el('div', { class: 'fps-spec' },
      el('div', { class: 'fps-spec-title' }, ctx.ui.icon('castle', { size: 26, color: '#e3b04b' }), 'Brigands étourdis'), board), feed);
    socket.on('host:stats', rows => {
      const sorted = [...rows].sort((a, b) => b.kills - a.kills || b.correct - a.correct);
      const max = Math.max(1, ...sorted.map(r => r.kills));
      board.replaceChildren(...sorted.slice(0, 20).map((r, i) => el('div', { class: 'fps-row' },
        el('span', { class: 'fps-rank' }, String(i + 1)), dot(r.color, 16), el('span', { class: 'fps-name' }, r.name),
        el('div', { class: 'fps-bar' }, el('i', { style: `width:${(r.kills / max) * 100}%;background:${r.color}` })),
        el('b', { class: 'fps-num' }, String(r.kills)))));
    });
    socket.on('feed', f => {
      const line = el('div', null, el('b', { style: `color:${f.ac}` }, f.a), ` a étourdi ${f.v}`);
      feed.prepend(line);
      while (feed.children.length > 6) feed.lastChild.remove();
      setTimeout(() => line.remove(), 5000);
    });
    return {};
  }

  // ---------------------------------------------------------------- spectateur PvP
  // Vue du prof en PvP : la partie en 3D filmée par une « régie » (iframe du jeu en &spectate=1),
  // avec une petite carte vue du dessus et la liste des joueurs. Cliquer un joueur (dans la vue, sur la
  // carte ou sur son nom) le suit ; « Caméra auto » rend la main à la régie. « Carte » : la carte en grand.
  function createPvpSpectator(ctx) {
    const { socket, root } = ctx;
    const { el } = ctx.ui;
    const frameEl = el('iframe', { src: '/modes/fps/index.html?embed=1&mode=pvp&spectate=1' + mapParam(ctx), class: 'fps-frame', title: 'Régie du FPS' });
    const canvas = el('canvas', { class: 'fps-map' });
    const mapBox = el('div', { class: 'fps-minimap', title: 'Clique un joueur pour le suivre' }, canvas);
    const feed = el('div', { class: 'feed', style: 'top:12px' });
    const btnAuto = el('button', { class: 'btn small', onclick: () => send({ t: 'spec', mode: 'auto' }) }, ctx.ui.icon('camera', { size: 16 }), ' Caméra auto');
    const btn3p = el('button', { class: 'btn small', onclick: () => setView('3p') }, '3e personne');
    const btn1p = el('button', { class: 'btn small', onclick: () => setView('1p') }, '1re personne');
    const btnMap = el('button', { class: 'btn small', onclick: () => toggleMap() }, ctx.ui.icon('map', { size: 16 }), ' Carte');
    const chips = el('div', { class: 'fps-chips' });
    root.replaceChildren(el('div', { class: 'fps-pvp' }, frameEl, mapBox,
      el('div', { class: 'fps-regie' }, el('div', { class: 'row' }, btnAuto, btn3p, btn1p, btnMap), chips)), feed);

    const g = canvas.getContext('2d');
    const players = new Map();          // id → { name, color }
    let snaps = [];                      // derniers états pour interpoler la carte
    let awp = { available: true, by: 0, backAt: 0 };   // l'AWP : à sa place, portée par un joueur, ou de retour bientôt
    const fx = [];                       // explosions et tirs à dessiner
    let ready = false, bigMap = false, spec = { mode: 'auto', view: '3p', target: null };
    let drawn = [];                      // positions dessinées (pour cliquer un joueur sur la carte)
    const queue = [];
    const send = msg => {
      if (ready && frameEl.contentWindow) frameEl.contentWindow.postMessage({ arcanesFps: true, ...msg }, location.origin);
      else if (msg.t === 'roster' || msg.t === 'spec') queue.push(msg);
    };
    const roster = () => send({ t: 'roster', me: -1, players: [...players].map(([id, p]) => ({ id, name: p.name, color: p.color })) });

    window.addEventListener('message', ev => {
      if (ev.origin !== location.origin || ev.source !== frameEl.contentWindow || !ev.data || !ev.data.arcanesFps) return;
      const m = ev.data;
      if (m.t === 'ready') { ready = true; roster(); while (queue.length) send(queue.shift()); }
      else if (m.t === 'specInfo') { spec = m; refreshButtons(); }
    });

    function setView(view) {
      if (spec.mode === 'follow' || spec.target == null) send({ t: 'spec', view });
      else send({ t: 'spec', mode: 'follow', id: spec.target, view });      // en auto : on garde le joueur à l'écran
    }
    function follow(id) { send({ t: 'spec', mode: 'follow', id, view: spec.view || '3p' }); if (bigMap) toggleMap(); }
    function toggleMap() {
      bigMap = !bigMap;
      mapBox.classList.toggle('big', bigMap);
      frameEl.style.visibility = bigMap ? 'hidden' : '';
      refreshButtons();
    }
    function refreshButtons() {
      btnAuto.classList.toggle('primary', spec.mode === 'auto');
      const v = spec.mode === 'auto' ? spec.shot : spec.view;     // en auto : le plan en cours
      btn3p.classList.toggle('primary', v === '3p');
      btn1p.classList.toggle('primary', v === '1p');
      btnMap.classList.toggle('primary', bigMap);
      for (const c of chips.children) c.classList.toggle('on', Number(c.dataset.id) === spec.target);
    }

    // liste des joueurs : ceux en train de répondre sont grisés
    let chipsKey = '';
    function refreshChips() {
      const s = snaps[snaps.length - 1];
      const inGame = new Set(s ? s.ps.map(p => p.i) : []);
      const key = [...players].map(([id, p]) => id + p.name + inGame.has(id)).join('|');
      if (key === chipsKey) return;
      chipsKey = key;
      chips.replaceChildren(...[...players].map(([id, p]) => el('button', {
        class: 'fps-chip' + (inGame.has(id) ? '' : ' away'), 'data-id': id, title: inGame.has(id) ? 'Suivre ' + p.name : p.name + ' répond aux questions',
        onclick: () => follow(id),
      }, el('i', { style: `background:${p.color}` }), p.name)));
      refreshButtons();
    }

    socket.on('fps:state', ps => {
      snaps.push({ t: performance.now(), ps }); if (snaps.length > 3) snaps.shift();
      send({ t: 'state', ps });
      refreshChips();
    });
    socket.on('fps:shot', m => {
      send({ t: 'shot', ...m });
      const s = snaps[snaps.length - 1];
      const me = s && s.ps.find(p => p.i === m.id);
      if (me && m.e) fx.push({ kind: 'shot', x: me.x, z: me.z, x2: m.e[0], z2: m.e[2], t: performance.now() });
    });
    socket.on('fps:rocket', m => send({ t: 'rocket', ...m }));
    socket.on('fps:sniper', m => send({ t: 'sniper', ...m }));
    socket.on('fps:sniperInfo', m => { awp = { ...m, backAt: performance.now() + m.back }; });
    socket.on('fps:boom', m => { send({ t: 'boom', ...m }); fx.push({ kind: 'boom', x: m.p[0], z: m.p[2], t: performance.now() }); });
    socket.on('host:stats', rows => {
      let changed = false;
      for (const r of rows) {
        const o = players.get(r.id);
        if (!o || o.name !== r.name || o.color !== r.color) { players.set(r.id, { name: r.name, color: r.color }); changed = true; }
      }
      if (changed) { roster(); refreshChips(); }
    });
    socket.on('feed', f => {
      if (f.ai != null) send({ t: 'stun', ai: f.ai, vi: f.vi });
      const line = el('div', null, el('b', { style: `color:${f.ac}` }, f.a), ' a étourdi ', el('b', { style: `color:${f.vc}` }, f.v));
      feed.prepend(line);
      while (feed.children.length > 6) feed.lastChild.remove();
      setTimeout(() => line.remove(), 5000);
    });

    // clic sur la carte : le joueur le plus proche du clic
    canvas.addEventListener('click', ev => {
      const box = canvas.getBoundingClientRect(), dpr = window.devicePixelRatio || 1;
      const x = (ev.clientX - box.left) * dpr, y = (ev.clientY - box.top) * dpr;
      let best = null, bestD = 30 * dpr;
      for (const d of drawn) { const dd = Math.hypot(d.x - x, d.y - y); if (dd < bestD) { bestD = dd; best = d.id; } }
      if (best != null) follow(best);
    });

    // repère de l'AWP : pastille blanche cerclée de rouge, avec un viseur
    function awpMark(x, y, r, u, on = true) {
      g.globalAlpha = on ? 1 : 0.55;
      g.fillStyle = '#f7ecd0'; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); if (on) g.fill();
      g.strokeStyle = '#1a120b'; g.lineWidth = 5 * u; g.stroke();
      g.strokeStyle = on ? '#c4271a' : '#f7ecd0'; g.lineWidth = 2.5 * u; g.stroke();
      if (on) {
        g.beginPath();
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { g.moveTo(x + dx * r * 0.3, y + dy * r * 0.3); g.lineTo(x + dx * r * 1.45, y + dy * r * 1.45); }
        g.stroke();
      }
      g.globalAlpha = 1;
    }
    function awpLabel(text, x, y, u) {
      g.font = `bold ${13 * u}px system-ui, sans-serif`; g.textAlign = 'center';
      g.strokeStyle = '#1a120b'; g.lineWidth = 4 * u; g.lineJoin = 'round'; g.strokeText(text, x, y);
      g.fillStyle = '#f7ecd0'; g.fillText(text, x, y);
    }

    function frame() {
      const box = canvas.getBoundingClientRect();
      const dpr = window.devicePixelRatio || 1;
      const W = Math.round(box.width * dpr), H = Math.round(box.height * dpr);
      if (!W || !H) return;
      if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
      const map = window.FpsMaps && window.FpsMaps.get(ctx.info && ctx.info.map);
      if (!map) return;
      const ARENA = map.arena;
      const size = Math.min(W, H) * 0.94;
      const k = size / (ARENA * 2);
      const ox = W / 2, oz = H / 2;
      const X = x => ox + x * k, Z = z => oz + z * k;
      const u = bigMap ? dpr : dpr * 0.7;            // taille des repères : plus petits sur la mini-carte
      g.clearRect(0, 0, W, H);
      g.fillStyle = '#6b5a45'; g.fillRect(X(-ARENA), Z(-ARENA), size, size);
      g.strokeStyle = '#b4492f'; g.lineWidth = 5 * u; g.strokeRect(X(-ARENA), Z(-ARENA), size, size);
      if (map.water) { g.fillStyle = '#4d7f86'; g.fillRect(X(-ARENA), Z(-map.water.z), size, map.water.z * 2 * k); }
      // vu du dessus : du plus bas au plus haut, plus clair en montant (les toits en sombre)
      if (!map.plan) map.plan = map.parts.filter(b => !b.bord && b.skin !== 'none' && !(b.kind === 'pad' && !b.bounce)).sort((a, b) => a.y + a.h - b.y - b.h);
      for (const b of map.plan) {
        const top = b.y + b.h;
        g.fillStyle = b.col ? b.col : b.toit ? 'rgba(61,47,36,.55)' : b.bounce ? '#b4492f' : b.kind === 'wall' ? '#3d2f24'
          : top > 7.5 ? '#c9ab7c' : top > 5 ? '#b2946a' : top > 3.5 ? '#9c815d' : top > 2 ? '#8a7258' : '#7a6650';
        g.fillRect(X(b.x - b.w / 2), Z(b.z - b.d / 2), b.w * k, b.d * k);
      }
      const now = performance.now();
      for (let i = fx.length - 1; i >= 0; i--) {
        const f = fx[i], age = (now - f.t) / 1000;
        if (age > 0.6) { fx.splice(i, 1); continue; }
        if (f.kind === 'boom') {
          g.strokeStyle = `rgba(249,115,22,${1 - age / 0.6})`; g.lineWidth = 3 * u;
          g.beginPath(); g.arc(X(f.x), Z(f.z), (1 + age * 6) * k, 0, Math.PI * 2); g.stroke();
        } else {
          g.strokeStyle = `rgba(253,230,138,${1 - age / 0.6})`; g.lineWidth = 2 * u;
          g.beginPath(); g.moveTo(X(f.x), Z(f.z)); g.lineTo(X(f.x2), Z(f.z2)); g.stroke();
        }
      }
      if (!awp.by) {
        const x = X(map.sniper[0]), y = Z(map.sniper[2]), left = Math.ceil((awp.backAt - now) / 1000);
        awpMark(x, y, (8 + (awp.available ? Math.sin(now / 300) : 0)) * u, u, awp.available);
        awpLabel(awp.available ? 'AWP' : left > 0 ? `AWP ${left} s` : 'AWP', x, y - 15 * u, u);
      }
      drawn = [];
      const a = snaps[snaps.length - 2], b = snaps[snaps.length - 1];
      if (!b) return;
      const t = Math.min(1, a ? (now - b.t) / Math.max(1, b.t - a.t) : 1);
      const prev = new Map(a ? a.ps.map(p => [p.i, p]) : []);
      g.font = `bold ${13 * u}px system-ui, sans-serif`; g.textAlign = 'center';
      for (const p of b.ps) {
        const q = prev.get(p.i) || p;
        const x = q.x + (p.x - q.x) * t, z = q.z + (p.z - q.z) * t;
        const info = players.get(p.i) || { name: '?', color: '#fff' };
        const r = 7 * u + Math.max(0, p.y) * 0.45 * u;
        drawn.push({ id: p.i, x: X(x), y: Z(z) });
        g.globalAlpha = p.v ? 0.5 : 1;
        if (p.i === spec.target) {         // joueur filmé : cercle doré
          g.strokeStyle = '#f0d79a'; g.lineWidth = 3 * u;
          g.beginPath(); g.arc(X(x), Z(z), r + 6 * u, 0, Math.PI * 2); g.stroke();
        }
        g.fillStyle = info.color;
        g.beginPath(); g.arc(X(x), Z(z), r, 0, Math.PI * 2); g.fill();
        g.strokeStyle = '#000'; g.lineWidth = 2 * u; g.stroke();
        g.strokeStyle = '#fff'; g.beginPath(); g.moveTo(X(x), Z(z));
        g.lineTo(X(x) - Math.sin(p.w) * r * 1.8, Z(z) - Math.cos(p.w) * r * 1.8); g.stroke();
        g.fillStyle = '#111'; g.fillRect(X(x) - 14 * u, Z(z) + r + 3 * u, 28 * u, 4 * u);
        g.fillStyle = p.h > 50 ? '#22c55e' : p.h > 25 ? '#eab308' : '#ef4444';
        g.fillRect(X(x) - 14 * u, Z(z) + r + 3 * u, 28 * u * (p.h / 100), 4 * u);
        if (p.i === awp.by) {              // porteur de l'AWP
          awpMark(X(x) + r + 8 * u, Z(z), 5 * u, u);
          if (!bigMap) awpLabel('AWP', X(x), Z(z) - r - 8 * u, u);
        }
        if (bigMap) { g.fillStyle = '#fff'; g.fillText(info.name + (p.i === awp.by ? ' · AWP' : ''), X(x), Z(z) - r - 5 * u); }
        g.globalAlpha = 1;
      }
    }

    refreshButtons();
    return {
      frame,
      setPlayers(list) { for (const p of list) players.set(p.id, { name: p.name, color: p.color }); roster(); refreshChips(); },
    };
  }

  window.ArcanesModes.register('fps', { css: ['fps.css'], scripts: [], createPlayer, createSpectator });
})();
