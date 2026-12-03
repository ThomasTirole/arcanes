'use strict';
// Erreurs remontées par les navigateurs (public/js/erreurs.js) : les 300 dernières, gardées dans
// data/erreurs-navigateur.json pour survivre à un redémarrage. Visibles par les administrateurs.
const fs = require('fs');
const path = require('path');

const KEEP = 300;
const cut = (v, n) => String(v == null ? '' : v).slice(0, n);

class ClientErrorStore {
  constructor(dataDir) {
    this.file = path.join(dataDir, 'erreurs-navigateur.json');
    this.list = [];
    try { this.list = JSON.parse(fs.readFileSync(this.file, 'utf8')); } catch (e) { this.list = []; }
    if (!Array.isArray(this.list)) this.list = [];
    this.timer = null;
  }

  // nettoie ce qui arrive du navigateur (rien n'est fiable : longueurs bornées, champs connus seulement)
  add(body, ip) {
    const b = body && typeof body === 'object' ? body : {};
    const ctx = b.context && typeof b.context === 'object' ? b.context : {};
    const probes = (Array.isArray(b.probe) ? b.probe : b.probe ? [b.probe] : []).slice(0, 6).map(p => ({
      url: cut(p.url, 200), status: Number(p.status) || 0, type: cut(p.type, 80), redirected: !!p.redirected,
      finalUrl: cut(p.finalUrl, 200), size: Number(p.size) || 0, start: cut(p.start, 300), fetchError: cut(p.fetchError, 200),
    }));
    const e = {
      at: Date.now(), kind: cut(b.kind, 20), message: cut(b.message, 500), file: cut(b.file, 300),
      line: Number(b.line) || 0, col: Number(b.col) || 0, stack: cut(b.stack, 1500),
      page: cut(b.page, 200), frame: !!b.frame, ua: cut(b.ua, 250), ip: cut(ip, 60),
      pseudo: cut(ctx.pseudo, 40), code: cut(ctx.code, 12), mode: cut(ctx.mode, 30), probe: probes,
    };
    this.list.unshift(e);
    if (this.list.length > KEEP) this.list.length = KEEP;
    this.save();
    return e;
  }

  clear() { this.list = []; this.save(); }

  save() {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      fs.writeFile(this.file, JSON.stringify(this.list), err => { if (err) console.warn('Erreurs navigateur non enregistrées', err.message); });
    }, 1000);
    if (this.timer.unref) this.timer.unref();
  }
}

module.exports = { ClientErrorStore };
