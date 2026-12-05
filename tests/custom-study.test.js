const test = require('node:test');
const assert = require('node:assert/strict');
const Srs = require('../js/srs.js');
const Store = require('../js/store.js');

const DAY = '2026-12-05';
const card = (id, extra = {}) => ({ id, subjectId: 's1', front: `front ${id}`, back: `back ${id}`, ...Srs.newCardState(), ...extra });

test('a failed review records the day of the lapse, a good one keeps it', () => {
  const failed = Srs.review(card('a', { reps: 2, interval: 3, lastReview: '2026-12-01', due: DAY }), Srs.GRADE.AGAIN, DAY);
  const later = Srs.review(failed, Srs.GRADE.GOOD, '2026-12-06');

  assert.equal(failed.lastLapse, DAY);
  assert.equal(later.lastLapse, DAY);
});

test('forgotten queue holds cards failed in the last N days, newest lapse first, minus paused and done today', () => {
  const cards = [
    card('old', { reps: 1, lastReview: '2026-11-01', lastLapse: '2026-11-01', due: '2026-12-20' }),
    card('recent', { reps: 1, lastReview: '2026-12-03', lastLapse: '2026-12-03', due: '2026-12-08' }),
    card('newest', { reps: 0, lastReview: '2026-12-04', lastLapse: '2026-12-04', due: '2026-12-04' }),
    card('paused', { reps: 1, lastReview: '2026-12-04', lastLapse: '2026-12-04', due: '2026-12-08', paused: true }),
    card('done', { reps: 2, lastReview: DAY, lastLapse: '2026-12-04', due: '2026-12-07' }),
    card('never', { reps: 3, lastReview: '2026-12-04', due: '2026-12-10' }),
  ];

  assert.deepEqual(Srs.forgottenQueue(cards, DAY, 7).map(c => c.id), ['newest', 'recent']);
});

test('ahead queue holds reviews due in the next N days, soonest first, without new, paused or due ones', () => {
  const cards = [
    card('today', { reps: 1, lastReview: '2026-12-01', due: DAY }),
    card('in3', { reps: 1, lastReview: '2026-12-01', due: '2026-12-08' }),
    card('in1', { reps: 1, lastReview: '2026-12-01', due: '2026-12-06' }),
    card('in9', { reps: 1, lastReview: '2026-12-01', due: '2026-12-14' }),
    card('paused', { reps: 1, lastReview: '2026-12-01', due: '2026-12-06', paused: true }),
    card('new'),
  ];

  assert.deepEqual(Srs.aheadQueue(cards, DAY, 7).map(c => c.id), ['in1', 'in3']);
});

test('settings keep a valid leech action and fall back to pausing', () => {
  assert.equal(Store.defaultSettings().leechAction, 'pause');
  assert.equal(Store.validate({ ...Store.emptyState(), settings: { leechAction: 'mark' } }).settings.leechAction, 'mark');
  assert.equal(Store.validate({ ...Store.emptyState(), settings: { leechAction: 'delete' } }).settings.leechAction, 'pause');
});

test('an occlusion card keeps its lapse day and the «hide all zones» mode', () => {
  const [state, subject] = Store.addSubject(Store.emptyState(), 'Anatomía', '#0f766e');
  const box = { imageId: 'img-1', x: 0.1, y: 0.2, w: 0.3, h: 0.1, hideAll: true };
  const withCards = Store.addCards(state, subject.id, [{ front: 'Imagen tapada', back: 'Fémur', occlusion: box }]);
  const saved = Store.validate({ ...withCards, cards: [{ ...withCards.cards[0], lastLapse: DAY }] }).cards[0];

  assert.deepEqual(saved.occlusion, box);
  assert.equal(saved.lastLapse, DAY);
});

test('a card reviewed ahead today leaves the ahead queue even if its new due day is still inside the window', () => {
  const ahead = card('a', { reps: 1, interval: 1, lastReview: '2026-12-04', due: '2026-12-06' });
  const graded = Srs.review(ahead, Srs.GRADE.GOOD, DAY);

  assert.ok(graded.due <= Srs.addDays(DAY, 7));
  assert.deepEqual(Srs.aheadQueue([graded], DAY, 7), []);
});
