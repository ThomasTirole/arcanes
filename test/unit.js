// Tests rapides sans réseau : correction des questions à plusieurs réponses, import Excel.
'use strict';
const assert = require('assert');
const { Session } = require('../lib/session');

// faux socket.io : on capture ce qui est envoyé
const sent = [];
const io = { to: () => ({ emit: (ev, data) => sent.push({ ev, data }) }), sockets: { sockets: new Map() } };
const quiz = { title: 'T', questions: [{ text: 'Pairs ?', choices: ['1', '2', '3', '4'], correct: [1, 3], explanation: 'deux et quatre' }] };
const s = new Session(io, '123456', quiz, { showAnswer: 'on' });
s.state = 'playing';
const fakeSocket = { id: 'a', join() {} };
const { token } = s.addPlayer(fakeSocket, 'Léa');
const p = s.players.get(token);

function ask(pick) {
  s.startQuiz(p, 1, 'burst');
  const order = p.quiz.current.order;          // ordre mélangé vu par l'élève
  const shown = pick.map(orig => order.indexOf(orig));
  sent.length = 0;
  s.answer(p, shown);
  return sent.find(m => m.ev === 'quiz:result').data;
}

assert.strictEqual(ask([1, 3]).correct, true, 'toutes les bonnes réponses → juste');
assert.strictEqual(ask([1]).correct, false, 'une seule des deux → faux');
assert.strictEqual(ask([1, 2, 3]).correct, false, 'bonnes réponses + une fausse → faux');
assert.strictEqual(ask([0, 2]).correct, false, 'que des fausses → faux');
const r = ask([3]);
assert.strictEqual(r.explanation, 'deux et quatre', 'explication envoyée quand l’élève se trompe');
assert.strictEqual(ask([1, 3]).explanation, undefined, 'pas d’explication quand c’est juste');

const st = s.computeResults().questions[0];
assert.strictEqual(st.asked, 6);
assert.strictEqual(st.correct, 2);
assert.deepStrictEqual(st.picks, [1, 4, 2, 4]);
assert.strictEqual(st.wrong[0].name, 'Léa');
assert.strictEqual(st.wrong[0].count, 4);

// import Excel/CSV (même code que dans le navigateur)
global.window = {};
require('../public/js/import.js');
const { rowsToQuestions } = window.QuizIO;
const res = rowsToQuestions([
  ['Question Text', 'Question Type', 'Option 1', 'Option 2', 'Option 3', 'Option 4', 'Option 5', 'Correct Answer', 'Time in seconds', 'Image Link', 'Answer explanation'],
  ['Capitale ?', 'Multiple Choice', 'Zurich', 'Berne', 'Genève', '', '', '2', '30', '', 'Berne est la ville fédérale.'],
  ['Pairs ?', 'Checkbox', '1', '2', '3', '4', '', '2,4', '30', '', ''],
  ['Avis ?', 'Open-Ended', '', '', '', '', '', '', '30', '', ''],
]);
assert.strictEqual(res.questions.length, 2);
assert.deepStrictEqual(res.questions[1].correct, [1, 3]);
assert.strictEqual(res.questions[0].explanation, 'Berne est la ville fédérale.');
assert.strictEqual(res.skipped, 1);

const { keepsOrder } = require('../lib/session');
assert.ok(keepsOrder({ choices: ['a', 'b', 'c', 'Les réponses 2 et 3 sont correctes'] }), 'référence à des réponses → ordre gardé');
assert.ok(keepsOrder({ choices: ['x', 'Toutes les réponses'] }));
assert.ok(keepsOrder({ choices: ['x', 'y'], fixedOrder: true }));
assert.ok(!keepsOrder({ choices: ['=SOMME(A1:A10)', 'HTTP 404', 'Version 2'] }), 'pas de faux positif courant');

// FPS : chaque carte est jouable (apparitions libres et posées sur un sol, AWP accessible), menu des cartes à jour
const MAPS = require('../modes/fps/public/maps.js');
const Fps = require('../modes/fps/server.js');
assert.deepStrictEqual(Fps.settings.find(x => x.key === 'map').options.map(o => o.value), MAPS.ids, 'réglage Carte = cartes de maps.js');
assert.strictEqual(MAPS.get('nimporte').id, 'place', 'carte inconnue → la place');
for (const mapId of MAPS.ids) {
  const m = MAPS.get(mapId);
  const inside = (x, y, z, r, h) => m.parts.some(b => x + r > b.x - b.w / 2 && x - r < b.x + b.w / 2 && z + r > b.z - b.d / 2 && z - r < b.z + b.d / 2 && y + h > b.y && y < b.y + b.h - 1e-6);
  const onFloor = (x, y, z) => Math.abs(y) < 1e-6 || m.parts.some(b => Math.abs(b.y + b.h - y) < 1e-6 && Math.abs(x - b.x) <= b.w / 2 && Math.abs(z - b.z) <= b.d / 2);
  assert.ok(m.spawns.length >= 12, mapId + ' : assez de points d’apparition');
  for (const [x, y, z] of [...m.spawns, m.sniper]) {
    assert.ok(!inside(x, y, z, 0.4, 1.8), `${mapId} : ${[x, y, z]} dans un mur`);
    assert.ok(onFloor(x, y, z), `${mapId} : ${[x, y, z]} dans le vide`);
  }
  for (const [x, z] of m.robots) for (const [a, c] of [[0, 0], [1.5, 1.5], [-1.5, 1.5], [1.5, -1.5], [-1.5, -1.5]]) assert.ok(!inside(x + a, 0, z + c, 0.5, 1.8), `${mapId} : brigand dans un mur ${[x + a, z + c]}`);
}
// danses : numéro vérifié, arrêtée quand on bouge ou qu'on attaque
{
  const fake = { map: MAPS.get('place'), attacked: Fps.prototype.attacked, emitAll() {}, findTarget: () => null, canHit: () => false };
  const pl = { x: 0, y: 0, z: 0, hp: 100, em: 0, ammo: [5, 0], last: { shoot: 0 }, invulnUntil: 0 };
  const act = (t, d) => Fps.prototype.pvpAction.call(fake, pl, t, d);
  act('emote', { id: 3 }); assert.strictEqual(pl.em, 4);
  act('pos', { x: 0.5, y: 0, z: 0 }); assert.strictEqual(pl.em, 4);
  act('pos', { x: 2, y: 0, z: 0 }); assert.strictEqual(pl.em, 0);
  act('emote', { id: 99 }); assert.strictEqual(pl.em, 0);
  act('emote', { id: 'x' }); assert.strictEqual(pl.em, 0);
  act('emote', { id: 0 }); act('shoot', {}); assert.strictEqual(pl.em, 0);
}
console.log('OK — tests unitaires réussis');
