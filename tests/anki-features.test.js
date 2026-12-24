const test = require('node:test');
const assert = require('node:assert/strict');
const Srs = require('../js/srs.js');
const Store = require('../js/store.js');
const Pool = require('../js/pool.js');
const Stats = require('../js/stats.js');
const Images = require('../js/images.js');

test('images are accepted by their first bytes, not their name, and capped at 10 MB', () => {
  const png = [0x89, 0x50, 0x4e, 0x47];
  const pdf = [0x25, 0x50, 0x44, 0x46];

  assert.equal(Images.sniff(png), 'image/png');
  assert.equal(Images.check(1000, png), null);
  assert.match(Images.check(1000, pdf), /PNG, JPG/);
  assert.match(Images.check(Images.MAX_BYTES + 1, png), /muy grande/);
  assert.match(Images.check(0, png), /vacía/);
});

const DAY = '2026-12-05';
const card = (id, extra = {}) => ({ id, subjectId: 's1', front: `front ${id}`, back: `back ${id}`, ...Srs.newCardState(), ...extra });

function withSubject() {
  const [state, subject] = Store.addSubject(Store.emptyState(), 'Anatomía', '#0f766e');
  return [state, subject];
}

test('a card failed 8 times is a leech, 7 is not', () => {
  assert.equal(Srs.isLeech(card('a', { lapses: 8 })), true);
  assert.equal(Srs.isLeech(card('b', { lapses: 7 })), false);
});

test('activity counts failed reviews and undoing a failed review takes it back', () => {
  const [state] = withSubject();

  const logged = Store.logActivity(state, DAY, { reviews: 1, fails: 1 });
  const undone = Store.undoReview(logged, card('x'), DAY, false, true);

  assert.equal(logged.activity[DAY].fails, 1);
  assert.equal(undone.activity[DAY].fails, 0);
  assert.equal(Store.validate(logged).activity[DAY].fails, 1);
});

test('retention is the share of reviews not failed in the last days', () => {
  const activity = { '2026-12-04': { reviews: 10, fails: 2 }, '2026-12-05': { reviews: 10, fails: 0 }, '2026-10-01': { reviews: 50, fails: 50 } };

  const r = Stats.retention(activity, DAY, 30);

  assert.deepEqual(r, { reviews: 20, fails: 2, rate: 0.9 });
  assert.equal(Stats.retention({}, DAY, 30).rate, null);
});

test('forecast counts due cards per day, with overdue ones today, skipping new and paused cards', () => {
  const cards = [
    card('late', { reps: 1, lastReview: '2026-11-01', due: '2026-11-20' }),
    card('today', { reps: 1, lastReview: '2026-12-01', due: DAY }),
    card('tomorrow', { reps: 1, lastReview: '2026-12-01', due: '2026-12-06' }),
    card('paused', { reps: 1, lastReview: '2026-12-01', due: '2026-12-06', paused: true }),
    card('new'),
    card('far', { reps: 4, lastReview: '2026-12-01', due: '2027-03-01' }),
  ];

  assert.deepEqual(Stats.forecast(cards, DAY, 3), [2, 1, 0]);
});

test('maturity splits cards into new, learning and mature (interval of 21 days or more)', () => {
  const cards = [card('n'), card('l', { reps: 2, lastReview: DAY, interval: 6 }), card('m', { reps: 5, lastReview: DAY, interval: 30 })];

  assert.deepEqual(Stats.maturity(cards), { fresh: 1, learning: 1, mature: 1 });
});

test('exam score by subject counts right answers per subject', () => {
  const questions = [
    { n: 1, answer: 'a', subjectId: 's1' }, { n: 2, answer: 'b', subjectId: 's1' }, { n: 3, answer: 'c', subjectId: 's2' },
  ];
  const answers = new Map([[1, 'a'], [2, 'a'], [3, 'c']]);

  assert.deepEqual(Pool.scoreBySubject(questions, answers), [{ subjectId: 's1', right: 1, total: 2 }, { subjectId: 's2', right: 1, total: 1 }]);
});

test('an occlusion card keeps a valid box, loses a broken one, and stays out of games and generated exams', () => {
  const [state, subject] = withSubject();
  const box = { imageId: 'img-1', x: 0.1, y: 0.2, w: 0.3, h: 0.1 };
  const withCards = Store.addCards(state, subject.id, [
    { front: 'Imagen tapada', back: 'Fémur', occlusion: box },
    { front: 'Imagen rota', back: 'Tibia', occlusion: { ...box, w: 5 } },
    ...['a', 'b', 'c', 'd', 'e'].map(x => ({ front: `pregunta ${x}`, back: `respuesta ${x}` })),
  ]);

  const saved = Store.validate(withCards).cards;
  const pool = Pool.buildPool(withCards, subject.id);
  const exam = Pool.generateQuestions(withCards, [subject.id], DAY, 20);

  assert.deepEqual(saved[0].occlusion, box);
  assert.equal(saved[1].occlusion, undefined);
  assert.ok(pool.every(i => !/Imagen tapada/.test(i.prompt)));
  assert.ok(exam.every(q => !/Imagen tapada/.test(q.text)));
});
