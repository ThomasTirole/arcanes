// Musique de la vue prof (projetée en classe) : ambiance qui change toute seule selon le moment,
// et réglage du volume / coupure du son à tout moment, en bas à droite (comme sur Kahoot).
// - attente (menus, salle d'attente) : « L'aube sur le village », « Exploration »
// - partie : quatre morceaux, dans un ordre différent à chaque partie
// - podium : « Le triomphe » une fois, puis l'attente
// Morceaux originaux (scripts/musique/composer.py) et musiques CC0 de RandomMind : voir public/audio/musique/LICENCES.txt.
(function () {
  'use strict';
  const { el } = window.UI;
  const DIR = '/audio/musique/';
  const SCENES = {
    attente: ['aube-sur-le-village.mp3', 'exploration.mp3'],
    partie: ['charge-du-pont.mp3', 'victory.mp3', 'foire-aux-tambours.mp3', 'old-tower-inn.mp3'],
    podium: ['triomphe.mp3'],
  };
  // une scène jouée une seule fois, puis la suivante
  const SUITE = { podium: 'attente' };
  // volumes ramenés au même niveau perçu (mesuré en LUFS)
  const NIVEAU = { 'victory.mp3': 0.6, 'exploration.mp3': 1, 'aube-sur-le-village.mp3': 0.9, 'old-tower-inn.mp3': 0.95 };
  const FADE_MS = 1500;
  const KEY = 'arcanes-musique';

  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(KEY) || '{}'); } catch (e) { saved = {}; }
  let volume = typeof saved.volume === 'number' ? saved.volume : 0.5;
  let muted = !!saved.muted;
  let scene = null, ordre = [], index = 0, current = null, waitingClick = false;

  const save = () => { try { localStorage.setItem(KEY, JSON.stringify({ volume, muted })); } catch (e) { /* rien */ } };
  const target = () => (muted ? 0 : volume * volume * (current && NIVEAU[current._file] || 0.85));      // courbe plus naturelle pour l'oreille

  // fondu d'un lecteur vers un volume, puis rappel
  function fade(a, to, ms, done) {
    const from = a.volume, t0 = performance.now();
    clearInterval(a._fade);
    a._fade = setInterval(() => {
      const k = Math.min(1, (performance.now() - t0) / ms);
      a.volume = from + (to - from) * k;
      if (k >= 1) { clearInterval(a._fade); if (done) done(); }
    }, 40);
  }

  function play(file) {
    const old = current;
    const a = new Audio(DIR + file);
    a.volume = 0; a._file = file;
    a.addEventListener('ended', () => { if (current === a) next(); });
    current = a;
    if (old) fade(old, 0, FADE_MS, () => old.pause());
    a.play().then(() => fade(a, target(), FADE_MS)).catch(() => {
      // le navigateur bloque le son tant qu'on n'a pas cliqué sur la page : on attend le premier clic
      if (waitingClick) return;
      waitingClick = true;
      const resume = () => {
        waitingClick = false;
        document.removeEventListener('pointerdown', resume, true);
        document.removeEventListener('keydown', resume, true);
        if (current) current.play().then(() => fade(current, target(), FADE_MS)).catch(() => {});
      };
      document.addEventListener('pointerdown', resume, true);
      document.addEventListener('keydown', resume, true);
    });
  }
  function next() {
    if (SUITE[scene]) { setScene(SUITE[scene]); return; }
    const list = ordre;
    index = (index + 1) % list.length;
    play(list[index]);
  }

  // change l'ambiance (rien ne se passe si c'est déjà la bonne)
  function setScene(name) {
    if (!SCENES[name] || name === scene) return;
    scene = name; index = 0;
    // partie : on mélange, pour ne pas toujours entendre le même début
    ordre = SCENES[name].slice();
    if (name === 'partie') for (let i = ordre.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [ordre[i], ordre[j]] = [ordre[j], ordre[i]]; }
    play(ordre[0]);
  }

  // ---- réglage : bouton haut-parleur (couper) + curseur de volume
  const btn = el('button', { type: 'button', class: 'music-btn', onclick: () => setMuted(!muted) });
  const range = el('input', { type: 'range', min: '0', max: '100', step: '1', class: 'music-range', 'aria-label': 'Volume de la musique' });
  range.value = String(Math.round(volume * 100));
  range.addEventListener('input', () => {
    volume = Number(range.value) / 100;
    if (muted && volume > 0) muted = false;
    apply();
  });
  function setMuted(m) { muted = m; apply(); }
  function apply() {
    save();
    btn.replaceChildren(window.Icons.icon(muted || volume === 0 ? 'volumeOff' : 'volume', { size: 22 }));
    btn.title = muted ? 'Remettre le son' : 'Couper le son';
    btn.setAttribute('aria-label', btn.title);
    range.style.setProperty('--v', `${muted ? 0 : volume * 100}%`);
    if (current) { clearInterval(current._fade); current.volume = target(); }
  }
  document.body.append(el('div', { class: 'music-ctrl' }, btn, range));
  apply();

  window.Musique = { setScene, setMuted };
})();
