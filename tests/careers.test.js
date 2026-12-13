const test = require('node:test');
const assert = require('node:assert/strict');
const Store = require('../js/store.js');
const Timer = require('../js/timer.js');
const Sessions = require('../js/sessions.js');

function twoCareers() {
  let s = Store.emptyState();
  let med, eng, s1, s2, a, b;
  [s, med] = Store.addCareer(s, 'Medicina autodidacta');
  [s, eng] = Store.addCareer(s, 'Mi carrera (Canvas)', 'canvas');
  [s, s1] = Store.addSemester(s, med.id, 'Semestre 1');
  [s, s2] = Store.addSemester(s, eng.id, 'Semestre 1');
  [s, a] = Store.addSubject(s, 'Fisiología', null, s1.id);
  [s, b] = Store.addSubject(s, 'Electricidad', null, s2.id);
  s = Store.addCards(s, a.id, [{ front: 'f1', back: 'b1' }]);
  s = Store.addCards(s, b.id, [{ front: 'f2', back: 'b2' }]);
  return { s, med, eng, a, b };
}

test('careerKind uses the saved kind, else guesses from the name and source', () => {
  assert.equal(Store.careerKind({ name: 'Medicina autodidacta' }), 'medicina');
  assert.equal(Store.careerKind({ name: 'Mi carrera (Canvas)', source: 'canvas' }), 'ciencias');
  assert.equal(Store.careerKind({ name: 'Cosas varias' }), 'general');
  assert.equal(Store.careerKind({ name: 'Medicina', kind: 'general' }), 'general');
  assert.equal(Store.careerKind(null), 'general');
});

test('scope keeps only the subjects, cards and exams of one career', () => {
  const { s, med, a } = twoCareers();
  const scoped = Store.scope(s, med.id);
  assert.deepEqual(scoped.subjects.map(x => x.id), [a.id]);
  assert.deepEqual(scoped.cards.map(c => c.front), ['f1']);
  assert.equal(Store.scope(s, null), s);
});

test('scope keeps the notes of its career plus the ones written without a subject', () => {
  const { s, med, a, b } = twoCareers();
  const notes = [
    { id: 'n1', date: '2026-12-12', subjectId: a.id, kind: 'Tarjetas', text: 'de medicina' },
    { id: 'n2', date: '2026-12-12', subjectId: b.id, kind: 'Tarjetas', text: 'de la otra carrera' },
    { id: 'n3', date: '2026-12-12', subjectId: null, kind: 'Tema nuevo', text: 'sin materia' },
  ];

  const scoped = Store.scope({ ...s, notes }, med.id);

  assert.deepEqual(scoped.notes.map(n => n.id), ['n1', 'n3']);
});

test('careerOf finds the career of a subject', () => {
  const { s, eng, b } = twoCareers();
  assert.equal(Store.careerOf(s, b.id).id, eng.id);
  assert.equal(Store.careerOf(s, 'missing'), null);
});

test('validate keeps a valid kind and an active career that exists', () => {
  const { s, med } = twoCareers();
  const withKind = Store.replaceIn({ ...s, activeCareerId: med.id }, 'careers', { ...med, kind: 'ciencias' });
  const clean = Store.validate(JSON.parse(JSON.stringify(withKind)));
  assert.equal(clean.activeCareerId, med.id);
  assert.equal(clean.careers.find(c => c.id === med.id).kind, 'ciencias');
  const bad = Store.validate(JSON.parse(JSON.stringify({ ...s, activeCareerId: 'nope', careers: s.careers.map(c => ({ ...c, kind: 'x' })) })));
  assert.equal(bad.activeCareerId, null);
  assert.equal(bad.careers[0].kind, undefined);
});

test('study blocks follow the kind of career', () => {
  const settings = { work: 45, rest: 10, longRest: 30, every: 3 };
  const labels = kind => Sessions.endlessPhases(settings, kind).filter(p => p.work).map(p => p.label);
  assert.notDeepEqual(labels('ciencias'), labels('medicina'));
  assert.ok(labels('ciencias').some(l => /problema/i.test(l)));
  assert.deepEqual(labels(undefined), labels('general'));
  for (const kind of ['humanidades', 'sociales', 'negocios', 'artes', 'tecnologia', 'derecho', 'educacion', 'agro']) assert.notDeepEqual(labels(kind), labels('general'), kind);
  const guided = Sessions.guidedPhases({ cards: 10, warmup: 5, learn: 25, close: 10 }, 'ciencias');
  assert.deepEqual(guided.map(p => p.minutes), [10, 5, 25, 10]);
  assert.ok(guided.every(p => p.work && p.hint));
});

test('careerKind recognizes every area from the career name', () => {
  const cases = {
    'Licenciatura en Historia': 'humanidades', 'Licenciatura en Letras': 'humanidades', 'Filosofía': 'humanidades',
    'Psicología': 'sociales', 'Sociología': 'sociales', 'Derecho': 'derecho', 'Ingeniería Comercial': 'negocios', 'Contador Auditor': 'negocios',
    'Diseño Gráfico': 'artes', 'Arquitectura': 'artes', 'Enfermería': 'medicina', 'Ingeniería Civil Informática': 'tecnologia',
    'Ingeniería Civil Eléctrica': 'tecnologia', 'Licenciatura en Física': 'ciencias', 'Bioquímica': 'medicina', 'Química y Farmacia': 'medicina',
    'Pedagogía en Historia y Ciencias Sociales': 'educacion', 'Educación Parvularia': 'educacion', 'Medicina Veterinaria': 'agro',
    'Agronomía': 'agro', 'Ingeniería Forestal': 'agro', 'Biología Marina': 'agro', 'Aritmética': 'ciencias',
  };
  for (const [name, kind] of Object.entries(cases)) assert.equal(Store.careerKind({ name }), kind, name);
});

test('a career with an unclear name takes the area most of its subjects belong to', () => {
  let s = Store.emptyState();
  let career, sem;
  [s, career] = Store.addCareer(s, 'Mi carrera');
  [s, sem] = Store.addSemester(s, career.id, 'Semestre 1');
  for (const name of ['Historia de Chile', 'Literatura latinoamericana', 'Economía']) [s] = Store.addSubject(s, name, null, sem.id);
  assert.equal(Store.careerKind(career, s), 'humanidades');
  assert.equal(Store.careerKind(career), 'general');
});
