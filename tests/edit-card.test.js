const test = require('node:test');
const assert = require('node:assert/strict');
const Srs = require('../js/srs.js');
const Store = require('../js/store.js');

const DAY = '2026-12-12';
const reviewed = { reps: 4, interval: 12, ease: 2.4, due: '2026-12-24', lapses: 2, goodDays: [DAY], lastReview: DAY };
const stateWith = card => ({ ...Store.emptyState(), subjects: [{ id: 's1', name: 'Fisiología', color: '#0f766e' }], cards: [card] });
const card = (extra = {}) => ({ id: 'c1', subjectId: 's1', front: '¿Qué hace la insulina?', back: 'Baja la glucosa', ...Srs.newCardState(), ...reviewed, ...extra });

test('editCard trims the new text and keeps the review history', () => {
  const state = stateWith(card());

  const next = Store.editCard(state, state.cards[0], '  ¿Qué hace la insulina en el hígado?  ', '  Guarda glucosa como glucógeno  ');

  assert.equal(next.cards[0].front, '¿Qué hace la insulina en el hígado?');
  assert.equal(next.cards[0].back, 'Guarda glucosa como glucógeno');
  assert.equal(next.cards[0].reps, 4);
  assert.equal(next.cards[0].due, '2026-12-24');
  assert.equal(next.cards[0].lapses, 2);
  assert.deepEqual(next.cards[0].goodDays, [DAY]);
});

test('editCard leaves the state untouched and the other cards alone', () => {
  const state = stateWith(card());
  const other = { ...card(), id: 'c2', front: 'Otra', back: 'Otra' };
  state.cards.push(other);

  const next = Store.editCard(state, state.cards[0], 'Nueva pregunta', 'Nueva respuesta');

  assert.equal(state.cards[0].front, '¿Qué hace la insulina?');
  assert.equal(next.cards[1], other);
});

test('editCard rejects a card without a question, or without an answer when the question has no cloze', () => {
  const state = stateWith(card());

  assert.equal(Store.editCard(state, state.cards[0], '   ', 'Baja la glucosa'), null);
  assert.equal(Store.editCard(state, state.cards[0], '¿Qué hace la insulina?', '  '), null);
});

test('editCard accepts an empty answer when the question hides words between braces', () => {
  const state = stateWith(card());

  const next = Store.editCard(state, state.cards[0], 'La {{insulina}} baja la glucosa', '');

  assert.equal(next.cards[0].back, '');
});

test('editCard rejects text too long to survive the backup validation', () => {
  const state = stateWith(card());

  assert.equal(Store.editCard(state, state.cards[0], 'x'.repeat(20001), 'Corta'), null);
  assert.equal(Store.editCard(state, state.cards[0], 'Corta', 'x'.repeat(20001)), null);
});
