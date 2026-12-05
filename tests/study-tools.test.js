const test = require('node:test');
const assert = require('node:assert/strict');
const Srs = require('../js/srs.js');
const Pool = require('../js/pool.js');
const Store = require('../js/store.js');

const DAY = '2026-12-05';
const card = (id, extra = {}) => ({ id, subjectId: 's1', front: `front ${id}`, back: `back ${id}`, ...Srs.newCardState(), ...extra });

test('hard queue keeps failed or low-ease cards, worst first, and skips new and paused ones', () => {
  const cards = [
    card('ok', { reps: 3, lastReview: '2026-12-01', due: '2026-12-20', ease: 2.5 }),
    card('lapsed', { reps: 1, lastReview: '2026-12-01', due: '2026-12-09', lapses: 1, ease: 2.3 }),
    card('worst', { reps: 1, lastReview: '2026-12-01', due: '2026-12-09', lapses: 3, ease: 1.3 }),
    card('paused', { reps: 1, lastReview: '2026-12-01', lapses: 4, paused: true }),
    card('new'),
  ];

  const ids = Srs.hardQueue(cards, DAY).map(c => c.id);

  assert.deepEqual(ids, ['worst', 'lapsed']);
});

test('hard queue drops a card graded well today but keeps one failed again today', () => {
  const failed = card('failed', { reps: 1, lastReview: DAY, due: DAY, lapses: 2 });
  const passed = card('passed', { reps: 2, lastReview: DAY, due: '2026-12-06', lapses: 2 });

  const ids = Srs.hardQueue([failed, passed], DAY).map(c => c.id);

  assert.deepEqual(ids, ['failed']);
});

test('search matches every word, ignores accents and case, and returns nothing for a blank query', () => {
  const cards = [
    card('a', { front: '¿Qué es la insuficiencia cardíaca?', back: 'Incapacidad del corazón' }),
    card('b', { front: 'Ley de Ohm', back: 'V = I·R' }),
  ];

  assert.deepEqual(Pool.searchCards(cards, 'CARDIACA corazon').map(c => c.id), ['a']);
  assert.deepEqual(Pool.searchCards(cards, 'ohm').map(c => c.id), ['b']);
  assert.deepEqual(Pool.searchCards(cards, '   '), []);
  assert.deepEqual(Pool.searchCards(cards, 'nada que ver'), []);
});

test('search ranks front matches before back matches and respects the limit', () => {
  const cards = [card('back', { front: 'x', back: 'riñón' }), card('front', { front: 'riñón', back: 'y' }), card('both', { front: 'riñón', back: 'riñón' })];

  assert.deepEqual(Pool.searchCards(cards, 'rinon').map(c => c.id), ['front', 'both', 'back']);
  assert.equal(Pool.searchCards(cards, 'rinon', 2).length, 2);
});

test('reminder settings default to off at 20:00 and reject a malformed time', () => {
  assert.deepEqual(Store.emptyState().settings.reminder, { on: false, time: '20:00' });

  const bad = Store.validate({ ...Store.emptyState(), settings: { reminder: { on: true, time: '25:99' } } });
  const good = Store.validate({ ...Store.emptyState(), settings: { reminder: { on: true, time: '07:30' } } });

  assert.deepEqual(bad.settings.reminder, { on: true, time: '20:00' });
  assert.deepEqual(good.settings.reminder, { on: true, time: '07:30' });
});
