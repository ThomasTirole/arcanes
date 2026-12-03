// Rapport automatique des erreurs du navigateur (pages élève, prof et jeux).
// But : comprendre les erreurs vues seulement en classe, comme « SyntaxError: expected expression, got '<' »
// (un fichier .js qui reçoit une page HTML à la place : filtre web de l'école, page d'erreur du proxy, cache…).
// Quand l'erreur cite un fichier, on le retélécharge pour noter ce que le serveur renvoie vraiment
// (statut, type, début du contenu). Le tout part vers /api/client-error ; l'administrateur le voit sur la page
// « Comptes ». À charger en premier, avant tout autre script.
(function () {
  'use strict';
  if (window.ArcanesErreurs) return;
  const MAX = 8;                 // au plus 8 rapports par page (évite d'inonder le serveur)
  const seen = new Set();
  let sent = 0;

  // contexte de la partie (pseudo, code) : renseigné par la page élève ; l'iframe du jeu lit celui du parent
  const api = window.ArcanesErreurs = { context: {} };
  function context() {
    let c = api.context;
    try { if (window.parent !== window && window.parent.ArcanesErreurs) c = { ...window.parent.ArcanesErreurs.context, ...c }; } catch (e) { /* rien */ }
    return c;
  }

  const sameOrigin = url => { try { return new URL(url, location.href).origin === location.origin; } catch (e) { return false; } };

  // retélécharge un fichier du site pour voir ce qu'il contient vraiment
  async function probe(url) {
    if (!url || !sameOrigin(url)) return null;
    try {
      const r = await fetch(url, { cache: 'no-store', credentials: 'same-origin' });
      const text = await r.text();
      return {
        status: r.status, type: r.headers.get('content-type') || '', redirected: r.redirected,
        finalUrl: r.url !== new URL(url, location.href).href ? r.url : undefined,
        size: text.length, start: text.slice(0, 300).replace(/\s+/g, ' '),
      };
    } catch (e) { return { fetchError: String(e && e.message || e) }; }
  }

  // plusieurs fichiers suspects (import en chaîne) : on garde ceux qui ne sont pas du JavaScript
  async function probeMany(urls) {
    const res = [];
    for (const u of urls) { const p = await probe(u); if (p) res.push({ url: u, ...p }); }
    const bad = res.filter(p => p.fetchError || p.status !== 200 || !/javascript/.test(p.type));
    return bad.length ? bad : res.slice(0, 1).map(p => ({ url: p.url, status: p.status, type: p.type, ok: true }));
  }

  // bruits connus et sans gravité (verrouillage de la souris, son bloqué avant un clic)
  const IGNORE = /pointer ?lock|exited the lock|play\(\) request|NotAllowedError|ResizeObserver loop/i;

  async function report(kind, message, file, line, col, stack, files) {
    message = String(message || '').slice(0, 500);
    if (IGNORE.test(message)) return;
    const key = kind + '|' + message + '|' + (file || '');
    if (seen.has(key) || sent >= MAX) return;
    seen.add(key);
    sent++;
    // fichier cité dans le message (imports dynamiques : « error loading dynamically imported module: URL »)
    if (!file) { const m = message.match(/https?:\/\/[^\s'")]+/); if (m) file = m[0]; }
    const body = {
      kind, message, file: file || '', line: line || 0, col: col || 0, stack: String(stack || '').slice(0, 1500),
      page: location.pathname + location.search, frame: window.parent !== window, ua: navigator.userAgent,
      context: context(), probe: files ? await probeMany(files) : await probe(file),
    };
    try {
      const data = JSON.stringify(body);
      if (!(navigator.sendBeacon && navigator.sendBeacon('/api/client-error', new Blob([data], { type: 'application/json' })))) {
        fetch('/api/client-error', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: data, keepalive: true }).catch(() => {});
      }
    } catch (e) { /* rien */ }
  }
  // rapport à la main (ex. import du décor du FPS en échec) ; extra.files = fichiers à vérifier
  api.report = (message, extra = {}) => report('manuel', message, extra.file, 0, 0, extra.stack, extra.files);

  // erreurs JavaScript et fichiers qui ne chargent pas (phase de capture : les <script>/<link> en échec)
  window.addEventListener('error', ev => {
    const t = ev.target;
    if (t && t !== window && (t.tagName === 'SCRIPT' || t.tagName === 'LINK' || t.tagName === 'IMG')) {
      report('chargement', `${t.tagName.toLowerCase()} non chargé`, t.src || t.href);
      return;
    }
    const err = ev.error;
    report('js', ev.message || (err && err.message), ev.filename, ev.lineno, ev.colno, err && err.stack);
  }, true);

  window.addEventListener('unhandledrejection', ev => {
    const r = ev.reason;
    report('promesse', (r && r.message) || String(r), '', 0, 0, r && r.stack);
  });
})();
