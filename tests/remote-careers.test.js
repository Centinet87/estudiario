const test = require('node:test');
const assert = require('node:assert/strict');
const Store = require('../js/store.js');
const Remotas = require('../js/carreras-remotas.js');
const Plans = require('../js/planes.js');

const exam = title => ({ number: 1, title, minutes: 10, passMark: { need: 1, total: 1 }, questions: [{ n: 1, text: `¿${title}?`, options: [{ key: 'a', text: 'sí' }, { key: 'b', text: 'no' }], answer: 'a', explanation: '' }] });

function remote(version = 1, extra = []) {
  return {
    formato: 1, id: 'civil-demo', nombre: 'Ingeniería Demo', institucion: 'U', area: 'tecnologia', version, actualizada: '2026-12-22',
    modulos: [
      { nombre: 'Cálculo I', semestre: 1, tarjetas: [{ front: '¿Límite?', back: 'Valor al que se acerca' }], examenes: [exam('Cálculo I')], pdfs: [{ titulo: 'Libro', url: 'https://openstax.org/x', fuente: 'OpenStax', licencia: 'CC BY-NC-SA 4.0' }] },
      { nombre: 'Integración del Saber I', semestre: 2, tarjetas: [], examenes: [], pdfs: [] },
      ...extra,
    ],
  };
}

const catalog = careers => ({ formato: 1, carreras: careers });
const entry = { id: 'civil-demo', nombre: 'Ingeniería Demo', version: 1, datos: 'carreras/civil-demo/carrera.json', semestres: 2, modulos: 2, tarjetas: 1, examenes: 1, pdfs: 1 };

test('cleanCatalog keeps valid careers and drops repeated, unnamed or out-of-repo entries', () => {
  const careers = Remotas.cleanCatalog(catalog([entry, { ...entry }, { ...entry, id: 'x', nombre: '' }, { ...entry, id: 'evil', datos: 'https://evil.example/c.json' }, { ...entry, id: 'b', datos: 'carreras/../x/carrera.json' }]));
  assert.deepEqual(careers.map(c => c.id), ['civil-demo']);
  assert.equal(careers[0].area, 'general');
  assert.throws(() => Remotas.cleanCatalog({ carreras: [] }), /formato/);
});

test('cleanCareer checks the id against the catalog and cleans modules, cards, exams and PDFs', () => {
  const raw = remote();
  raw.modulos.push({ nombre: 'Cálculo I', semestre: 3 }, { nombre: 'Sin semestre' });
  raw.modulos[0].tarjetas.push({ front: '', back: 'x' });
  raw.modulos[0].examenes.push({ title: 'Malo', questions: [{ n: 1, text: '¿?', options: [{ key: 'a', text: 'x' }], answer: 'z' }] });
  raw.modulos[0].pdfs.push({ titulo: 'Malicioso', url: 'javascript:alert(1)', fuente: 'x', licencia: 'y' }, { titulo: 'Fuera', archivo: '../../x.pdf', fuente: 'x', licencia: 'y' }, { titulo: 'Bien', archivo: 'pdfs/apunte.pdf', fuente: 'x', licencia: 'CC0' });
  const career = Remotas.cleanCareer(raw, 'civil-demo');
  assert.deepEqual(career.modulos.map(m => m.nombre), ['Cálculo I', 'Integración del Saber I']);
  assert.equal(career.modulos[0].tarjetas.length, 1);
  assert.equal(career.modulos[0].examenes.length, 1);
  assert.deepEqual(career.modulos[0].pdfs.map(p => p.titulo), ['Libro', 'Bien']);
  assert.throws(() => Remotas.cleanCareer(raw, 'otra'), /id/);
  assert.throws(() => Remotas.cleanCareer({ ...raw, formato: 2 }), /formato/);
});

test('toPlan keeps the semester order, with an empty list for a semester without courses', () => {
  const plan = Remotas.toPlan(Remotas.cleanCareer(remote(1, [{ nombre: 'Taller', semestre: 4 }])));
  assert.deepEqual(plan.semesters, [['Cálculo I'], ['Integración del Saber I'], [], ['Taller']]);
  assert.equal(plan.id, 'civil-demo');
});

test('install creates the career with its version, cards, exams and PDFs, and a second install adds nothing', () => {
  const career = Remotas.cleanCareer(remote());
  const [once, added] = Remotas.install(Store.emptyState(), career);
  assert.equal(once.careers.length, 1);
  assert.deepEqual([once.careers[0].plan, once.careers[0].contentVersion, once.careers[0].kind], ['civil-demo', 1, 'tecnologia']);
  assert.equal(once.subjects.length, 2);
  assert.equal(added.cards, 2); // one card and one made from the exam question
  assert.equal(once.exams.length, 1);
  assert.equal(once.subjects.find(s => s.name === 'Cálculo I').pdfs[0].url, 'https://openstax.org/x');
  const [twice, again] = Remotas.install(once, career);
  assert.equal(again.cards, 0);
  assert.equal(twice.subjects.length, 2);
  assert.equal(twice.careers.length, 1);
});

test('status says new, update or up to date, and an update keeps review progress and moves renumbered courses', () => {
  let s = Store.emptyState();
  assert.equal(Remotas.status(s, entry).kind, 'nueva');
  [s] = Remotas.install(s, Remotas.cleanCareer(remote()));
  assert.equal(Remotas.status(s, entry).kind, 'al-dia');
  assert.equal(Remotas.status(s, { ...entry, version: 2 }).kind, 'actualizar');
  s = { ...s, cards: s.cards.map(c => ({ ...c, reps: 4, interval: 12 })) };
  // Version 2 inserts a new Integración del Saber I in semester 2 and renumbers the old one to II, in semester 4.
  const v2 = remote(2, [{ nombre: 'Integración del Saber II', semestre: 4 }]);
  v2.modulos[1] = { nombre: 'Integración del Saber I', semestre: 2 };
  v2.modulos[0].tarjetas[0] = { front: '¿Límite?', back: 'El valor al que se acerca la función' };
  const [next] = Remotas.install(s, Remotas.cleanCareer(v2));
  assert.equal(next.careers[0].contentVersion, 2);
  const card = next.cards.find(c => c.front === '¿Límite?');
  assert.deepEqual([card.back, card.reps, card.interval], ['El valor al que se acerca la función', 4, 12]);
  const semOf = name => next.semesters.find(x => x.id === next.subjects.find(sub => sub.name === name).semesterId).name;
  assert.equal(semOf('Integración del Saber II'), 'Semestre 4');
});

test('install moves a course the new version places in another semester', () => {
  let [s] = Remotas.install(Store.emptyState(), Remotas.cleanCareer(remote()));
  const moved = remote(2);
  moved.modulos[1].semestre = 3;
  [s] = Remotas.install(s, Remotas.cleanCareer(moved));
  const subject = s.subjects.find(x => x.name === 'Integración del Saber I');
  assert.equal(s.semesters.find(x => x.id === subject.semesterId).name, 'Semestre 3');
  assert.equal(s.subjects.filter(x => x.name === 'Integración del Saber I').length, 1);
});

test('a ready-made plan added from the app counts as installed at version 0, so the download completes it', () => {
  const plan = Plans.find(p => p.id === 'civil-electronica-ucsc');
  const s = Store.addPlan(Store.emptyState(), plan);
  const st = Remotas.status(s, { id: plan.id, nombre: plan.name, version: 1 });
  assert.deepEqual([st.kind, st.installed], ['actualizar', 0]);
});

test('validate keeps the downloaded version and the PDF list across a reload, and drops unsafe PDFs', () => {
  const [s] = Remotas.install(Store.emptyState(), Remotas.cleanCareer(remote()));
  const raw = JSON.parse(JSON.stringify(s));
  raw.subjects[0].pdfs.push({ titulo: 'x', url: 'javascript:alert(1)', fuente: 'a', licencia: 'b' });
  const clean = Store.validate(raw);
  assert.equal(clean.careers[0].contentVersion, 1);
  assert.deepEqual(clean.subjects[0].pdfs.map(p => p.titulo), ['Libro']);
  const noPlan = Store.validate({ ...raw, careers: [{ id: 'c', name: 'Mía', contentVersion: 3 }], semesters: [], subjects: [], cards: [] });
  assert.equal(noPlan.careers[0].contentVersion, undefined);
});

function memoryStorage() {
  const data = new Map();
  return { getItem: k => (data.has(k) ? data.get(k) : null), setItem: (k, v) => data.set(k, String(v)) };
}

test('loadCatalog reads GitHub, saves a copy, and shows that copy when there is no connection', async () => {
  const storage = memoryStorage();
  const urls = [];
  const online = async url => { urls.push(url); return { ok: true, json: async () => catalog([entry]) }; };
  const first = await Remotas.loadCatalog({ fetchFn: online, storage, now: 1000 });
  assert.deepEqual([first.offline, first.careers.length], [false, 1]);
  assert.equal(urls[0], `${Remotas.BASE_URL}carreras/catalogo.json`);
  assert.match(Remotas.BASE_URL, /^https:\/\/raw\.githubusercontent\.com\/Centinet87\/estudiario\/main\/$/);
  const offline = async () => { throw new Error('sin red'); };
  const second = await Remotas.loadCatalog({ fetchFn: offline, storage, now: 2000 });
  assert.deepEqual([second.offline, second.at, second.careers[0].id], [true, 1000, 'civil-demo']);
  await assert.rejects(Remotas.loadCatalog({ fetchFn: offline, storage: memoryStorage() }), /conexión/);
});

test('downloadCareer fetches the career file the catalog names, inside the content repo', async () => {
  let asked = null;
  const fetchFn = async url => { asked = url; return { ok: true, json: async () => remote() }; };
  const career = await Remotas.downloadCareer(entry, { fetchFn });
  assert.equal(asked, `${Remotas.BASE_URL}carreras/civil-demo/carrera.json`);
  assert.equal(career.modulos.length, 2);
  await assert.rejects(Remotas.downloadCareer(entry, { fetchFn: async () => ({ ok: false, status: 404 }) }), /404/);
});
