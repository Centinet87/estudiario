// Careers published in the carreras/ folder of this app's own GitHub repository (main branch): catalog, validation
// (a trust boundary: the files are fetched at run time, so they are checked like any outside data) and installing a career.
(function (root) {
  const Store = root.Store || require('./store.js');
  const BASE_URL = 'https://raw.githubusercontent.com/Centinet87/estudiario/main/';
  const CACHE_KEY = 'estudio-app.catalogo';
  const FORMAT = 1;
  const ID_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/;
  const DATA_PATH_RE = /^carreras\/[a-z0-9-]+\/carrera\.json$/;
  const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
  const MAX_CAREERS = 200;
  const MAX_MODULES = 150;
  const MAX_CARDS = 500;
  const MAX_EXAMS = 20;
  const MAX_QUESTIONS = 200;
  const MAX_SEMESTER = 20;
  const MAX_TEXT = 20000;

  function fail(why) { throw new Error(`La carrera descargada no es válida: ${why}.`); }
  const isText = (v, max) => typeof v === 'string' && v.trim().length > 0 && v.length <= max;
  const count = v => (Number.isInteger(v) && v >= 0 && v <= 1e6 ? v : 0);

  /** The catalog's careers, cleaned; entries that do not fit the format are dropped, not trusted. */
  function cleanCatalog(raw) {
    if (!raw || typeof raw !== 'object' || raw.formato !== FORMAT || !Array.isArray(raw.carreras)) throw new Error('El catálogo de carreras no tiene el formato esperado.');
    const seen = new Set();
    return raw.carreras.slice(0, MAX_CAREERS).filter(c => c && ID_RE.test(c.id) && !seen.has(c.id) && seen.add(c.id)
      && isText(c.nombre, 200) && Number.isInteger(c.version) && c.version > 0 && DATA_PATH_RE.test(c.datos))
      .map(c => ({
        id: c.id, nombre: c.nombre.trim(), institucion: isText(c.institucion, 200) ? c.institucion.trim() : '',
        area: Store.CAREER_KINDS.includes(c.area) ? c.area : 'general', version: c.version, actualizada: DATE_RE.test(c.actualizada) ? c.actualizada : null,
        semestres: count(c.semestres), modulos: count(c.modulos), tarjetas: count(c.tarjetas), examenes: count(c.examenes), pdfs: count(c.pdfs), datos: c.datos,
      }));
  }

  function cleanCard(c) {
    return c && isText(c.front, MAX_TEXT) && isText(c.back, MAX_TEXT) ? { front: c.front, back: c.back } : null;
  }

  function cleanExam(e) {
    if (!e || !isText(e.title, 300) || !Array.isArray(e.questions)) return null;
    const questions = e.questions.slice(0, MAX_QUESTIONS).map(q => {
      if (!q || !Number.isInteger(q.n) || !isText(q.text, MAX_TEXT)) return null;
      const options = Array.isArray(q.options) ? q.options.filter(o => o && isText(o.key, 2) && isText(o.text, MAX_TEXT)).map(o => ({ key: o.key, text: o.text })) : null;
      const answer = options && options.some(o => o.key === q.answer) ? q.answer : null;
      if (options && !answer) return null;
      const steps = Array.isArray(q.steps) ? q.steps.filter(st => st && isText(st.label, 60) && isText(st.text, MAX_TEXT)).map(st => ({ label: st.label, text: st.text })) : [];
      return { n: q.n, text: q.text, options, answer, explanation: typeof q.explanation === 'string' ? q.explanation.slice(0, MAX_TEXT) : '', ...(steps.length ? { steps } : {}) };
    }).filter(Boolean);
    if (!questions.length) return null;
    const pm = e.passMark;
    return {
      number: Number.isInteger(e.number) ? e.number : null, title: e.title, minutes: Number.isFinite(e.minutes) && e.minutes >= 1 && e.minutes <= 600 ? e.minutes : null,
      passMark: pm && Number.isInteger(pm.need) && Number.isInteger(pm.total) && pm.total > 0 ? { need: pm.need, total: pm.total } : null, questions,
    };
  }

  /** A downloaded carrera.json, cleaned. Throws in Spanish when it cannot be used at all. */
  function cleanCareer(raw, expectedId) {
    if (!raw || typeof raw !== 'object' || raw.formato !== FORMAT) fail('no tiene el formato esperado');
    if (!ID_RE.test(raw.id) || (expectedId && raw.id !== expectedId)) fail('su id no coincide con el catálogo');
    if (!isText(raw.nombre, 200)) fail('no tiene nombre');
    if (!Number.isInteger(raw.version) || raw.version < 1) fail('no tiene versión');
    if (!Array.isArray(raw.modulos) || !raw.modulos.length) fail('no tiene módulos');
    const names = new Set();
    const modulos = raw.modulos.slice(0, MAX_MODULES).filter(m => m && isText(m.nombre, 200) && !names.has(m.nombre.trim()) && names.add(m.nombre.trim())
      && Number.isInteger(m.semestre) && m.semestre >= 1 && m.semestre <= MAX_SEMESTER)
      .map(m => ({
        nombre: m.nombre.trim(), semestre: m.semestre,
        tarjetas: (Array.isArray(m.tarjetas) ? m.tarjetas : []).slice(0, MAX_CARDS).map(cleanCard).filter(Boolean),
        examenes: (Array.isArray(m.examenes) ? m.examenes : []).slice(0, MAX_EXAMS).map(cleanExam).filter(Boolean),
        pdfs: Store.cleanPdfs(m.pdfs),
      }));
    if (!modulos.length) fail('ningún módulo tiene nombre y semestre');
    return { id: raw.id, nombre: raw.nombre.trim(), institucion: isText(raw.institucion, 200) ? raw.institucion.trim() : '', area: Store.CAREER_KINDS.includes(raw.area) ? raw.area : 'general', version: raw.version, modulos };
  }

  /** The study plan of a career: one list of course names per semester, in order, with empty semesters kept. */
  function toPlan(career) {
    const last = Math.max(...career.modulos.map(m => m.semestre));
    const semesters = Array.from({ length: last }, (_, i) => career.modulos.filter(m => m.semestre === i + 1).map(m => m.nombre));
    return { id: career.id, name: career.nombre, kind: career.area, semesters };
  }

  /** Where a career in the catalog stands in this state: not installed, installed at an older version, or up to date. */
  function status(state, entry) {
    const career = Store.planCareer(state, { id: entry.id, name: entry.nombre });
    if (!career) return { kind: 'nueva', career: null };
    const installed = career.contentVersion || 0;
    return { kind: installed >= entry.version ? 'al-dia' : 'actualizar', career, installed };
  }

  /**
   * Adds a downloaded career, or brings an installed one up to its version: subjects that moved semester are moved,
   * new ones are created, cards and exams are added or refreshed keeping review progress, and PDF lists are replaced.
   * @returns {[object, {cards:number, subjects:number}]}
   */
  function install(state, career) {
    const plan = toPlan(career);
    let next = state;
    let found = Store.planCareer(next, plan);
    if (found) next = moveToPlannedSemesters(next, found, career);
    const before = next.subjects.length;
    next = Store.addPlan(next, plan);
    found = Store.planCareer(next, plan);
    next = Store.replaceIn(next, 'careers', { ...found, plan: plan.id, contentVersion: career.version });
    const semIds = new Set(next.semesters.filter(s => s.careerId === found.id).map(s => s.id));
    let cards = 0;
    for (const m of career.modulos) {
      const subject = next.subjects.find(s => semIds.has(s.semesterId) && s.name === m.nombre);
      if (!subject) continue;
      let added;
      [next, added] = Store.addPack(next, subject.id, { cards: m.tarjetas, exams: m.examenes });
      cards += added;
      const { pdfs: _old, ...rest } = next.subjects.find(s => s.id === subject.id);
      next = Store.replaceIn(next, 'subjects', m.pdfs.length ? { ...rest, pdfs: m.pdfs } : rest);
    }
    return [next, { cards, subjects: next.subjects.length - before }];
  }

  /** A course that sits in another semester of the same career moves to the semester the new version gives it. */
  function moveToPlannedSemesters(state, career, remote) {
    let next = state;
    for (const m of remote.modulos) {
      const mine = next.semesters.filter(s => s.careerId === career.id);
      const subject = next.subjects.find(s => mine.some(sem => sem.id === s.semesterId) && s.name === m.nombre);
      const target = `Semestre ${m.semestre}`;
      if (!subject || mine.find(s => s.id === subject.semesterId).name === target) continue;
      let sem = mine.find(s => s.name === target);
      if (!sem) [next, sem] = Store.addSemester(next, career.id, target);
      next = Store.moveSubject(next, subject.id, sem.id);
    }
    return next;
  }

  /** Raw address of a file in a career's folder; only repo paths that the validation let through get here. */
  const fileUrl = (careerId, repoPath) => `${BASE_URL}carreras/${careerId}/${repoPath}`;

  async function getJson(fetchFn, url) {
    const res = await fetchFn(url, { cache: 'no-cache' });
    if (!res.ok) throw new Error(`GitHub respondió ${res.status}.`);
    return res.json();
  }

  /**
   * The catalog from GitHub; without connection, the last copy read. @returns {Promise<{careers:object[], at:number, offline:boolean}>}
   * Throws only when there is neither a connection nor a saved copy.
   */
  async function loadCatalog({ fetchFn = root.fetch && root.fetch.bind(root), storage = root.localStorage, now = Date.now() } = {}) {
    try {
      const careers = cleanCatalog(await getJson(fetchFn, `${BASE_URL}carreras/catalogo.json`));
      try { storage.setItem(CACHE_KEY, JSON.stringify({ at: now, careers })); } catch (err) { /* shortcut: no cache if storage is full; the list still shows. */ }
      return { careers, at: now, offline: false };
    } catch (err) {
      let saved = null;
      try { saved = JSON.parse(storage.getItem(CACHE_KEY) || 'null'); } catch (parseErr) { saved = null; }
      if (saved && Array.isArray(saved.careers) && Number.isFinite(saved.at)) {
        return { careers: cleanCatalog({ formato: FORMAT, carreras: saved.careers }), at: saved.at, offline: true };
      }
      throw new Error(`No pude leer el catálogo de carreras (${err.message}). Revisa tu conexión.`);
    }
  }

  async function downloadCareer(entry, { fetchFn = root.fetch && root.fetch.bind(root) } = {}) {
    return cleanCareer(await getJson(fetchFn, BASE_URL + entry.datos), entry.id);
  }

  /** A PDF stored in the content repo, downloaded as a File the PDF store accepts. */
  async function downloadPdf(careerId, pdf, { fetchFn = root.fetch && root.fetch.bind(root) } = {}) {
    const res = await fetchFn(fileUrl(careerId, pdf.archivo));
    if (!res.ok) throw new Error(`GitHub respondió ${res.status}.`);
    const blob = await res.blob();
    return new File([blob], `${pdf.titulo}.pdf`, { type: 'application/pdf' });
  }

  const api = { BASE_URL, CACHE_KEY, cleanCatalog, cleanCareer, toPlan, status, install, fileUrl, loadCatalog, downloadCareer, downloadPdf };
  root.Remotas = api;
  if (typeof module !== 'undefined') module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
