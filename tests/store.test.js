const test = require('node:test');
const assert = require('node:assert/strict');
const Store = require('../js/store.js');

const DAY = '2026-12-01';

function withSubject() {
  const [state, subject] = Store.addSubject(Store.emptyState(), 'Química', '#0f766e');
  return { state, subject };
}

test('validate rejects something that is not a backup', () => {
  assert.throws(() => Store.validate(null), /copia/);
  assert.throws(() => Store.validate({ subjects: 'x' }), /copia/);
});

test('validate rejects any other JSON, which would otherwise replace everything with an empty state', () => {
  assert.throws(() => Store.validate({ foo: 1 }), /copia/);
  assert.equal(Store.validate(Store.emptyState()).subjects.length, 0);
});

test('validate fills missing settings and drops cards of unknown subjects', () => {
  const { state, subject } = withSubject();
  const raw = { ...state, settings: { newPerDay: 99999 }, cards: [
    { id: 'a', subjectId: subject.id, front: 'f', back: 'b' },
    { id: 'b', subjectId: 'ghost', front: 'f', back: 'b' },
  ] };
  const clean = Store.validate(JSON.parse(JSON.stringify(raw)));
  assert.equal(clean.cards.length, 1);
  assert.equal(clean.settings.newPerDay, 10);
  assert.equal(clean.settings.pomodoro.work, 25);
});

test('validate replaces an unsafe subject color', () => {
  const { state, subject } = withSubject();
  const raw = { ...state, subjects: [{ ...subject, color: 'red;background:url(x)' }] };
  assert.match(Store.validate(raw).subjects[0].color, /^#[0-9a-f]{6}$/i);
});

test('a backup survives export and import unchanged', () => {
  const { state, subject } = withSubject();
  const withCards = Store.addCards(state, subject.id, [{ front: '¿H2O?', back: 'Agua' }]);
  assert.deepEqual(Store.validate(JSON.parse(JSON.stringify(withCards))), withCards);
});

test('removing a subject removes its cards and exams', () => {
  const { state, subject } = withSubject();
  const next = Store.removeSubject(Store.addCards(state, subject.id, [{ front: 'a', back: 'b' }]), subject.id);
  assert.equal(next.subjects.length, 0);
  assert.equal(next.cards.length, 0);
});

test('first passed attempt schedules retakes; a due retake is marked done when taken', () => {
  const { state, subject } = withSubject();
  const [withExam, exam] = Store.addExam(state, subject.id, { title: 'T', number: 1, minutes: 10, passMark: null, questions: [] });
  const failed = Store.recordAttempt(withExam, exam.id, { score: 1, total: 10, passed: false }, DAY);
  assert.equal(failed.exams[0].retakes.length, 0);
  const passed = Store.recordAttempt(failed, exam.id, { score: 9, total: 10, passed: true }, DAY);
  assert.deepEqual(passed.exams[0].retakes.map(r => r.due), ['2026-12-08', '2026-12-31']);
  const retaken = Store.recordAttempt(passed, exam.id, { score: 8, total: 10, passed: true }, '2026-12-09');
  assert.deepEqual(retaken.exams[0].retakes.map(r => r.done), [true, false]);
  assert.equal(retaken.exams[0].attempts.length, 3);
});

test('streak counts consecutive active days ending today or yesterday', () => {
  const activity = { '2026-11-28': { minutes: 10 }, '2026-11-29': { reviews: 3 }, '2026-11-30': { minutes: 5 } };
  assert.equal(Store.streak(activity, '2026-11-30'), 3);
  assert.equal(Store.streak(activity, '2026-12-01'), 3);
  assert.equal(Store.streak(activity, '2026-12-02'), 0);
});

test('logActivity adds minutes per subject without touching the old state', () => {
  const before = Store.emptyState();
  const after = Store.logActivity(Store.logActivity(before, DAY, { minutes: 20, subjectId: 's1' }), DAY, { minutes: 5, subjectId: 's1', reviews: 2 });
  assert.deepEqual(after.activity[DAY], { reviews: 2, fails: 0, newCards: 0, minutes: 25, bySubject: { s1: 25 } });
  assert.deepEqual(before.activity, {});
});

test('weekMinutes sums the last 7 days including today', () => {
  const activity = { '2026-11-24': { minutes: 100 }, '2026-11-25': { minutes: 30 }, '2026-12-01': { minutes: 20 } };
  assert.equal(Store.weekMinutes(activity, DAY), 50);
});
