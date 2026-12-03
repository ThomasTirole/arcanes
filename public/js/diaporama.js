// Récap du quiz en diaporama (page prof, après une partie).
// Une question par page, à projeter : d'abord la question et les réponses seules (la classe réfléchit),
// puis « Voir la réponse » : répartition des réponses de la classe, bonne réponse, explication (Nota).
// Clavier : Espace / flèche droite = étape suivante, flèche gauche = précédente, F = plein écran, Échap = fermer.
(function () {
  'use strict';
  const { el } = window.UI;

  function openSlides(report) {
    const qs = report.questions.filter(q => q.asked > 0).sort((a, b) => a.index - b.index);
    if (!qs.length) { alert('Aucune question n\'a été posée pendant cette partie.'); return; }
    let i = 0, revealed = false;

    const root = el('div', { class: 'slides', tabindex: '-1' });
    const close = () => { document.removeEventListener('keydown', onKey, true); if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); root.remove(); };

    function render() {
      const q = qs[i];
      const good = new Set(q.correctChoices || []);
      const answered = q.asked - (q.timeouts || 0);
      const pctOf = n => (answered ? Math.round((n / answered) * 100) : 0);
      const most = Math.max(1, ...(q.picks || [0]));
      const first = /^\p{L}/u.test(q.text) ? q.text[0] : '';
      const pct = Math.round((q.correct / q.asked) * 100);
      const hasty = q.hasty || 0;

      const rows = (q.choices || []).map((c, k) => {
        const n = (q.picks || [])[k] || 0;
        const ok = good.has(k);
        return el('div', { class: 'sl-ans' + (revealed && ok ? ' ok' : '') + (revealed && !ok ? ' ko' : '') },
          el('span', { class: 'n' }, String(k + 1)),
          el('span', { class: 'txt' }, c, revealed && ok ? window.Icons.icon('check', { size: 22 }) : ''),
          revealed ? el('div', { class: 'bar' }, el('i', { style: `width:${(n / most) * 100}%` })) : el('span'),
          el('span', { class: 'cnt' }, revealed ? `${n} élève${n > 1 ? 's' : ''}` : ''));
      });

      root.replaceChildren(
        el('div', { class: 'sl-top' },
          el('span', { class: 'sl-kicker' }, 'Récapitulatif · ', report.quizTitle || ''),
          el('span', { class: 'sl-count' }, el('b', null, String(i + 1)), ` / ${qs.length}`)),
        el('div', { class: 'sl-page' },
          el('div', { class: 'sl-q' },
            first ? el('span', { class: 'initial' }, first) : '',
            el('p', null, first ? q.text.slice(1) : q.text)),
          good.size > 1 ? el('div', { class: 'sl-multi' }, `${good.size} bonnes réponses à cocher`) : '',
          el('div', { class: 'sl-answers' }, rows),
          revealed && q.explanation ? el('div', { class: 'sl-nota' }, el('span', { class: 'nota' }, 'Nota'), el('p', null, q.explanation)) : ''),
        el('div', { class: 'sl-foot' },
          el('span', { class: 'sl-score' }, revealed
            ? [el('b', null, `${pct} %`), ` de réussite · ${q.asked} réponse${q.asked > 1 ? 's' : ''}`
              + (q.timeouts ? ` · ${q.timeouts} sans réponse` : '') + (hasty ? ` · ${hasty} au hasard` : '')]
            : 'Laissez la classe réfléchir, puis montrez la réponse.'),
          el('div', { class: 'sl-nav' },
            el('button', { type: 'button', class: 'sl-btn', disabled: i === 0 && !revealed, onclick: back }, 'Précédente'),
            el('button', { type: 'button', class: 'sl-btn main', onclick: forward },
              revealed ? (i < qs.length - 1 ? 'Suivante' : 'Terminer') : 'Voir la réponse'),
            el('button', { type: 'button', class: 'sl-btn', onclick: fullscreen, title: 'Plein écran (F)' }, window.Icons.icon('expand', { size: 18 })),
            el('button', { type: 'button', class: 'sl-btn', onclick: close, title: 'Fermer (Échap)' }, window.Icons.icon('cross', { size: 18 })))));
    }

    function forward() {
      if (!revealed) revealed = true;
      else if (i < qs.length - 1) { i++; revealed = false; }
      else { close(); return; }
      render();
    }
    function back() {
      if (revealed) revealed = false;
      else if (i > 0) { i--; revealed = true; }
      render();
    }
    function fullscreen() {
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
      else if (root.requestFullscreen) root.requestFullscreen().catch(() => {});
    }
    function onKey(e) {
      if (['ArrowRight', 'Space', 'Enter', 'PageDown'].includes(e.code)) { e.preventDefault(); forward(); }
      else if (['ArrowLeft', 'PageUp', 'Backspace'].includes(e.code)) { e.preventDefault(); back(); }
      else if (e.code === 'KeyF') { e.preventDefault(); fullscreen(); }
      else if (e.code === 'Escape' && !document.fullscreenElement) { e.preventDefault(); close(); }
    }

    document.addEventListener('keydown', onKey, true);
    document.body.append(root);
    render();
    root.focus();
  }

  window.openSlides = openSlides;
})();
