// Musique de la vue prof (projetée en classe) : ambiance qui change toute seule selon le moment,
// et réglage du volume / coupure du son à tout moment, en bas à droite (comme sur Kahoot).
// - attente (menus, salle d'attente, résultats) : « Exploration »
// - partie : « Victory Theme » puis « The Old Tower Inn », en boucle
// Musiques CC0 de RandomMind (OpenGameArt), voir public/audio/musique/LICENCES.txt.
(function () {
  'use strict';
  const { el } = window.UI;
  const DIR = '/audio/musique/';
  const SCENES = { attente: ['exploration.mp3'], partie: ['victory.mp3', 'old-tower-inn.mp3'] };
  const FADE_MS = 1500;
  const KEY = 'arcanes-musique';

  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(KEY) || '{}'); } catch (e) { saved = {}; }
  let volume = typeof saved.volume === 'number' ? saved.volume : 0.5;
  let muted = !!saved.muted;
  let scene = null, index = 0, current = null, waitingClick = false;

  const save = () => { try { localStorage.setItem(KEY, JSON.stringify({ volume, muted })); } catch (e) { /* rien */ } };
  const target = () => (muted ? 0 : volume * volume);      // courbe plus naturelle pour l'oreille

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
    a.volume = 0;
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
    const list = SCENES[scene];
    index = (index + 1) % list.length;
    play(list[index]);
  }

  // change l'ambiance (rien ne se passe si c'est déjà la bonne)
  function setScene(name) {
    if (!SCENES[name] || name === scene) return;
    scene = name; index = 0;
    play(SCENES[name][0]);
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
