const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const Srs = require('../js/srs.js');
const Store = require('../js/store.js');

const subject = () => Store.addSubject(Store.emptyState(), 'Inmunología');

test('cards whose text differs only in a number are two cards, not one', () => {
  const [state, s] = subject();
  const pack = {
    cards: [{ front: '¿Qué hacen los linfocitos T CD4?', back: 'Coordinan la respuesta' }, { front: '¿Qué hacen los linfocitos T CD8?', back: 'Matan células infectadas' }],
    exams: [],
  };

  const [next, added] = Store.addPack(state, s.id, pack);

  assert.equal(added, 2);
  assert.deepEqual(next.cards.map(c => c.back), ['Coordinan la respuesta', 'Matan células infectadas']);
});

test('the same card written with LaTeX instead of unicode keeps its progress and adds nothing', () => {
  const [state, s] = subject();
  const [withCard] = Store.addPack(state, s.id, { cards: [{ front: 'Fuerza entre cargas q₁·q₂/r²', back: 'Ley de Coulomb' }], exams: [] });
  const studied = { ...withCard, cards: [{ ...withCard.cards[0], ...Srs.review(withCard.cards[0], Srs.GRADE.GOOD, '2026-12-12') }] };

  const [next, added] = Store.addPack(studied, s.id, { cards: [{ front: 'Fuerza entre cargas $\\frac{q_1 q_2}{r^2}$', back: 'Ley de Coulomb' }], exams: [] });

  assert.equal(added, 0);
  assert.equal(next.cards.length, 1);
  assert.equal(next.cards[0].reps, 1);
  assert.equal(next.cards[0].front, 'Fuerza entre cargas $\\frac{q_1 q_2}{r^2}$');
});

test('no two texts of the same bundled pack collide, so every card of the material is added', () => {
  global.window = {};
  require(path.join(__dirname, '..', 'js', 'contenido.js'));
  const { packs } = global.window.CONTENIDO;
  const collisions = [];

  for (const pack of packs) {
    const [state, s] = subject();
    const texts = [...(pack.cards || []).map(c => c.front), ...(pack.exams || []).flatMap(e => e.questions.map(q => q.text))];
    const [next] = Store.addPack(state, s.id, { cards: texts.map(front => ({ front, back: front })), exams: [] });
    if (next.cards.length !== new Set(texts).size) collisions.push(pack.subjectName || pack.canvasId);
  }

  assert.deepEqual(collisions, []);
});
