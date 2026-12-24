// App state: shape, validation of backups (a trust boundary), localStorage persistence and pure update helpers.
(function (root) {
  const Srs = root.Srs || require('./srs.js');
  const STORAGE_KEY = 'estudio-app.v1';
  const VERSION = 1;
  const MAX_TEXT = 20000;
  const MAX_ITEMS = 50000;
  const COLOR_RE = /^#[0-9a-f]{6}$/i;
  const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
  const PALETTE = ['#c2410c', '#0f766e', '#6d28d9', '#be123c', '#1d4ed8', '#4d7c0f', '#a16207', '#0e7490'];

  const Areas = root.Areas || require('./areas.js');
  const Life = root.Life || require('./life.js');
  const CAREER_KINDS = Areas.KEYS;

  /**
   * A career's area sets its look and how sessions study. Until the user picks one it is guessed:
   * from the career name, then from what most of its subjects are about (when state is given), then from the source.
   */
  function careerKind(career, state) {
    if (!career) return 'general';
    if (CAREER_KINDS.includes(career.kind)) return career.kind;
    const semIds = state ? new Set(state.semesters.filter(s => s.careerId === career.id).map(s => s.id)) : new Set();
    const subjectNames = state ? state.subjects.filter(s => semIds.has(s.semesterId)).map(s => s.name) : [];
    return Areas.guess(career.name) || Areas.majority(subjectNames) || (career.source === 'canvas' ? 'ciencias' : 'general');
  }

  function careerOf(state, subjectId) {
    const subject = state.subjects.find(s => s.id === subjectId);
    const sem = subject && state.semesters.find(s => s.id === subject.semesterId);
    return (sem && state.careers.find(c => c.id === sem.careerId)) || null;
  }

  /** A pack with a kind (e.g. law ethics) only goes to subjects of careers of that kind; one without a kind fits any. */
  function packFits(state, subjectId, pack) {
    return !pack.kind || careerKind(careerOf(state, subjectId), state) === pack.kind;
  }

  /**
   * The state seen from one career: only its subjects and their cards, exams, notes. A null career sees everything.
   * A note written with no subject chosen belongs to no career, so it stays visible in every one.
   */
  function scope(state, careerId) {
    if (!careerId) return state;
    const semIds = new Set(state.semesters.filter(s => s.careerId === careerId).map(s => s.id));
    const subjects = state.subjects.filter(s => semIds.has(s.semesterId));
    const ids = new Set(subjects.map(s => s.id));
    const mine = x => ids.has(x.subjectId);
    return { ...state, subjects, cards: state.cards.filter(mine), exams: state.exams.filter(mine), notes: state.notes.filter(n => !n.subjectId || mine(n)) };
  }

  function defaultSettings() {
    return {
      newPerDay: 10,
      session: { cards: 10, warmup: 5, learn: 25, close: 10 },
      sunday: { quiz: 25, apply: 20, plan: 15 },
      pomodoro: { work: 25, rest: 5, longRest: 15, every: 4 },
      endless: { work: 45, rest: 10, longRest: 30, every: 3 },
      weeklyGoal: 300,
      sound: true,
      life: true,
      reminder: { on: false, time: '20:00' },
      leechAction: 'pause',
    };
  }

  function emptyState() {
    return { version: VERSION, careers: [], semesters: [], subjects: [], cards: [], exams: [], notes: [], plan: {}, activity: {}, life: {}, settings: defaultSettings(), scores: {}, lastBackup: null, canvasSyncedAt: null, seedLoaded: false, activeCareerId: null };
  }

  function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 8); }

  // ---------- validation ----------
  function fail(why) { throw new Error(`El archivo no es una copia válida: ${why}.`); }
  const isText = (v, max = MAX_TEXT) => typeof v === 'string' && v.length <= max;
  const date = v => (typeof v === 'string' && DATE_RE.test(v) ? v : null);
  const num = (v, def, min, max) => (Number.isFinite(v) && v >= min && v <= max ? v : def);

  function list(raw, key) {
    const v = raw[key];
    if (v === undefined) return [];
    if (!Array.isArray(v) || v.length > MAX_ITEMS) fail(`"${key}" debe ser una lista`);
    return v;
  }

  const PDF_PATH_RE = /^pdfs\/[A-Za-z0-9._-]+\.pdf$/;
  const HTTPS_RE = /^https:\/\/[^\s"'<>]+$/;
  const MAX_PDFS = 20;

  /**
   * PDFs a downloaded career lists for a subject: a file in the content repo ("archivo") or a page that opens in the
   * browser ("url", https only). Anything else is dropped, so a bad entry can never become a javascript: link.
   */
  function cleanPdfs(list) {
    if (!Array.isArray(list)) return [];
    return list.slice(0, MAX_PDFS).filter(p => p && isText(p.titulo, 200) && p.titulo.trim() && isText(p.fuente, 200) && p.fuente.trim() && isText(p.licencia, 100) && p.licencia.trim()
      && ((typeof p.archivo === 'string') !== (typeof p.url === 'string'))
      && (typeof p.archivo === 'string' ? PDF_PATH_RE.test(p.archivo) && !p.archivo.includes('..') : p.url.length <= 500 && HTTPS_RE.test(p.url)))
      .map(p => ({ titulo: p.titulo.trim(), ...(p.archivo ? { archivo: p.archivo } : { url: p.url }), fuente: p.fuente, licencia: p.licencia }));
  }

  function cleanSubject(s, semesterIds) {
    if (!s || !isText(s.id, 64) || !isText(s.name, 200) || !s.name.trim()) fail('hay una materia sin nombre');
    const subject = { id: s.id, name: s.name.trim(), color: COLOR_RE.test(s.color) ? s.color : PALETTE[0] };
    if (Number.isSafeInteger(s.canvasId) && s.canvasId > 0) subject.canvasId = s.canvasId;
    if (semesterIds.has(s.semesterId)) subject.semesterId = s.semesterId;
    if (typeof s.icon === 'string' && /^[a-z]{2,20}$/.test(s.icon)) subject.icon = s.icon;
    const pdfs = cleanPdfs(s.pdfs);
    if (pdfs.length) subject.pdfs = pdfs;
    return subject;
  }

  function cleanCareer(c) {
    if (!c || !isText(c.id, 64) || !isText(c.name, 200) || !c.name.trim()) return null;
    const career = c.source === 'canvas' ? { id: c.id, name: c.name.trim(), source: 'canvas' } : { id: c.id, name: c.name.trim() };
    const withPlan = c.source !== 'canvas' && isText(c.plan, 64) ? { ...career, plan: c.plan } : career;
    // The version of a career downloaded from the content repo, so the app can offer to update it.
    const withVersion = withPlan.plan && Number.isInteger(c.contentVersion) && c.contentVersion > 0 && c.contentVersion <= 1e6 ? { ...withPlan, contentVersion: c.contentVersion } : withPlan;
    return CAREER_KINDS.includes(c.kind) ? { ...withVersion, kind: c.kind } : withVersion;
  }

  function cleanSemester(s, careerIds) {
    if (!s || !isText(s.id, 64) || !careerIds.has(s.careerId) || !isText(s.name, 200) || !s.name.trim()) return null;
    return { id: s.id, careerId: s.careerId, name: s.name.trim() };
  }

  function cleanCard(c, ids) {
    if (!c || !isText(c.id, 64) || !ids.has(c.subjectId) || !isText(c.front) || !isText(c.back)) return null;
    const base = Srs.newCardState();
    return {
      id: c.id, subjectId: c.subjectId, front: c.front, back: c.back,
      reps: num(c.reps, 0, 0, 1e5), interval: num(c.interval, 0, 0, 1e5), ease: num(c.ease, base.ease, Srs.MIN_EASE, 5),
      due: date(c.due), lapses: num(c.lapses, 0, 0, 1e5),
      goodDays: Array.isArray(c.goodDays) ? c.goodDays.filter(d => date(d)).slice(-20) : [], lastReview: date(c.lastReview),
      ...(date(c.lastLapse) ? { lastLapse: date(c.lastLapse) } : {}),
      ...(c.paused === true ? { paused: true } : {}),
      ...(cleanOcclusion(c.occlusion) ? { occlusion: cleanOcclusion(c.occlusion) } : {}),
    };
  }

  const isFraction = v => typeof v === 'number' && v >= 0 && v <= 1;

  /** An image card's hidden box, as fractions of the image so it fits any screen size; null if malformed. */
  function cleanOcclusion(o) {
    if (!o || !isText(o.imageId, 64) || ![o.x, o.y, o.w, o.h].every(isFraction) || o.x + o.w > 1 || o.y + o.h > 1 || !o.w || !o.h) return null;
    return { imageId: o.imageId, x: o.x, y: o.y, w: o.w, h: o.h, ...(o.hideAll === true ? { hideAll: true } : {}) };
  }

  function cleanQuestion(q, ids) {
    if (!q || !isText(q.text) || !Number.isInteger(q.n)) return null;
    const options = Array.isArray(q.options)
      ? q.options.filter(o => o && isText(o.key, 2) && isText(o.text)).map(o => ({ key: o.key, text: o.text }))
      : null;
    const steps = Array.isArray(q.steps) ? q.steps.filter(st => st && isText(st.label, 60) && isText(st.text)).map(st => ({ label: st.label, text: st.text })) : [];
    const clean = { n: q.n, text: q.text, options, answer: isText(q.answer, 2) ? q.answer : null, explanation: isText(q.explanation) ? q.explanation : '', ...(steps.length ? { steps } : {}) };
    return ids.has(q.subjectId) ? { ...clean, subjectId: q.subjectId } : clean;
  }

  function cleanExam(e, ids) {
    if (!e || !isText(e.id, 64) || !ids.has(e.subjectId) || !isText(e.title, 300) || !Array.isArray(e.questions)) return null;
    const pm = e.passMark;
    return {
      id: e.id, subjectId: e.subjectId, title: e.title,
      number: Number.isInteger(e.number) ? e.number : null, minutes: num(e.minutes, null, 1, 600),
      passMark: pm && Number.isInteger(pm.need) && Number.isInteger(pm.total) && pm.total > 0 ? { need: pm.need, total: pm.total } : null,
      questions: e.questions.map(q => cleanQuestion(q, ids)).filter(Boolean),
      attempts: (Array.isArray(e.attempts) ? e.attempts : []).filter(a => a && date(a.date))
        .map(a => ({ date: a.date, score: num(a.score, 0, 0, 1e4), total: num(a.total, 0, 0, 1e4), passed: a.passed === true })),
      retakes: (Array.isArray(e.retakes) ? e.retakes : []).filter(r => r && date(r.due)).map(r => ({ due: r.due, done: r.done === true })),
      cardsMade: e.cardsMade === true,
      ...(e.generated === true ? { generated: true } : {}),
    };
  }

  const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
  // Anki's leech actions: suspend the card, or only tag it and keep it in the queue.
  const LEECH_ACTIONS = ['pause', 'mark'];

  function cleanSettings(s = {}) {
    const defaults = defaultSettings();
    const group = (key, max) => Object.fromEntries(Object.entries(defaults[key]).map(([k, v]) => [k, num((s[key] || {})[k], v, 1, max)]));
    return {
      newPerDay: num(s.newPerDay, defaults.newPerDay, 0, 200), session: group('session', 180), sunday: group('sunday', 180),
      pomodoro: group('pomodoro', 180), endless: group('endless', 180), weeklyGoal: num(s.weeklyGoal, defaults.weeklyGoal, 0, 10000), sound: s.sound !== false, life: s.life !== false,
      reminder: { on: (s.reminder || {}).on === true, time: TIME.test((s.reminder || {}).time) ? s.reminder.time : defaults.reminder.time },
      leechAction: LEECH_ACTIONS.includes(s.leechAction) ? s.leechAction : defaults.leechAction,
    };
  }

  function cleanActivity(a) {
    const out = {};
    for (const [day, v] of Object.entries(a && typeof a === 'object' ? a : {})) {
      if (!date(day) || !v || typeof v !== 'object') continue;
      const bySubject = {};
      for (const [id, m] of Object.entries(v.bySubject || {})) if (isText(id, 64)) bySubject[id] = num(m, 0, 0, 1440);
      out[day] = { reviews: num(v.reviews, 0, 0, 1e5), fails: num(v.fails, 0, 0, 1e5), newCards: num(v.newCards, 0, 0, 1e5), minutes: num(v.minutes, 0, 0, 1440), bySubject };
    }
    return out;
  }

  function cleanPlan(p, ids) {
    const out = {};
    for (const [day, tasks] of Object.entries(p && typeof p === 'object' ? p : {})) {
      if (!date(day) || !Array.isArray(tasks)) continue;
      out[day] = tasks.filter(t => t && isText(t.id, 64) && isText(t.text, 500))
        .map(t => ({ id: t.id, text: t.text, subjectId: ids.has(t.subjectId) ? t.subjectId : null, done: t.done === true }));
    }
    return out;
  }

  function cleanNote(n, ids) {
    if (!n || !isText(n.id, 64) || !date(n.date) || !isText(n.text)) return null;
    return { id: n.id, date: n.date, subjectId: ids.has(n.subjectId) ? n.subjectId : null, kind: isText(n.kind, 40) ? n.kind : 'nota', text: n.text };
  }

  /** Validates untrusted data (a backup file or localStorage) and returns a clean state. Throws with a Spanish message. */
  function validate(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) fail('no tiene el formato esperado');
    // Every save has its subject and card lists; any other JSON would replace everything with nothing.
    if (!Array.isArray(raw.subjects) || !Array.isArray(raw.cards)) fail('no tiene el formato esperado');
    const careers = list(raw, 'careers').map(cleanCareer).filter(Boolean);
    const careerIds = new Set(careers.map(c => c.id));
    const semesters = list(raw, 'semesters').map(s => cleanSemester(s, careerIds)).filter(Boolean);
    const semesterIds = new Set(semesters.map(s => s.id));
    const subjects = list(raw, 'subjects').map(s => cleanSubject(s, semesterIds));
    const ids = new Set(subjects.map(s => s.id));
    const scores = {};
    for (const [k, v] of Object.entries(raw.scores && typeof raw.scores === 'object' ? raw.scores : {})) if (isText(k, 40)) scores[k] = num(v, 0, 0, 1e6);
    return {
      version: VERSION, careers, semesters, subjects,
      cards: list(raw, 'cards').map(c => cleanCard(c, ids)).filter(Boolean),
      exams: list(raw, 'exams').map(e => cleanExam(e, ids)).filter(Boolean),
      notes: list(raw, 'notes').map(n => cleanNote(n, ids)).filter(Boolean),
      plan: cleanPlan(raw.plan, ids), activity: cleanActivity(raw.activity), life: Life.clean(raw.life), settings: cleanSettings(raw.settings),
      scores, lastBackup: date(raw.lastBackup), canvasSyncedAt: isText(raw.canvasSyncedAt, 40) ? raw.canvasSyncedAt : null, seedLoaded: raw.seedLoaded === true,
      activeCareerId: careerIds.has(raw.activeCareerId) ? raw.activeCareerId : null,
    };
  }

  // ---------- persistence ----------
  /** @returns {{state:object, error:string|null}} a broken save is kept under another key, never overwritten */
  function load(storage) {
    const text = storage.getItem(STORAGE_KEY);
    if (!text) return { state: emptyState(), error: null };
    try {
      return { state: validate(JSON.parse(text)), error: null };
    } catch (err) {
      storage.setItem(`${STORAGE_KEY}.dañado.${Date.now()}`, text);
      return { state: emptyState(), error: `No pude leer tus datos guardados (${err.message}). Guardé una copia aparte y empecé en blanco.` };
    }
  }

  function save(state, storage) {
    try {
      storage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (err) {
      throw new Error('No pude guardar: el navegador no tiene espacio. Exporta una copia y borra materias que no uses.');
    }
  }

  // ---------- pure updates ----------
  const replaceIn = (state, key, item) => ({ ...state, [key]: state[key].map(x => (x.id === item.id ? item : x)) });
  const removeFrom = (state, key, id) => ({ ...state, [key]: state[key].filter(x => x.id !== id) });

  function addSubject(state, name, color, semesterId) {
    const subject = { id: uid(), name: name.trim(), color: COLOR_RE.test(color) ? color : PALETTE[state.subjects.length % PALETTE.length] };
    if (semesterId) subject.semesterId = semesterId;
    return [{ ...state, subjects: [...state.subjects, subject] }, subject];
  }

  // ---------- career → semester → subject ----------
  function addCareer(state, name, source) {
    const career = source ? { id: uid(), name: name.trim(), source } : { id: uid(), name: name.trim() };
    return [{ ...state, careers: [...state.careers, career] }, career];
  }

  function addSemester(state, careerId, name) {
    const semester = { id: uid(), careerId, name: name.trim() };
    return [{ ...state, semesters: [...state.semesters, semester] }, semester];
  }

  const withSemester = (subject, semesterId) => {
    const { semesterId: _old, ...rest } = subject;
    return semesterId ? { ...rest, semesterId } : rest;
  };

  /** Subjects in removed semesters stay, just without a semester. */
  const unfile = (state, gone) => ({ ...state, subjects: state.subjects.map(s => (gone.includes(s.semesterId) ? withSemester(s, null) : s)) });

  function removeSemester(state, id) { return unfile({ ...state, semesters: state.semesters.filter(s => s.id !== id) }, [id]); }

  function removeCareer(state, id) {
    const gone = state.semesters.filter(s => s.careerId === id).map(s => s.id);
    const activeCareerId = state.activeCareerId === id ? null : state.activeCareerId;
    return unfile({ ...state, activeCareerId, careers: state.careers.filter(c => c.id !== id), semesters: state.semesters.filter(s => s.careerId !== id) }, gone);
  }

  function moveSubject(state, subjectId, semesterId) {
    return { ...state, subjects: state.subjects.map(s => (s.id === subjectId ? withSemester(s, semesterId) : s)) };
  }

  /** Files subjects that have no semester yet under career → semester, creating both by name when missing. */
  /** Adds the example career's subjects and exams, skipping subjects that already exist by name. */
  function addSeed(state, seed) {
    let next = state;
    const placements = [];
    for (const item of seed.subjects) {
      let subject = next.subjects.find(s => s.name === item.name);
      if (!subject) {
        [next, subject] = addSubject(next, item.name);
        [next] = addExam(next, subject.id, item.exam);
      }
      placements.push({ subjectId: subject.id, semester: item.semester });
    }
    return { ...placeSubjects(next, seed.name, placements), seedLoaded: true };
  }

  function placeSubjects(state, careerName, placements, source) {
    const pending = placements.filter(p => state.subjects.some(s => s.id === p.subjectId && !s.semesterId));
    if (!pending.length) return state;
    const found = state.careers.find(c => (source ? c.source === source : !c.source && c.name === careerName));
    let [next, career] = found ? [state, found] : addCareer(state, careerName, source);
    for (const { subjectId, semester } of pending) {
      let sem = next.semesters.find(s => s.careerId === career.id && s.name === semester);
      if (!sem) [next, sem] = addSemester(next, career.id, semester);
      next = moveSubject(next, subjectId, sem.id);
    }
    return next;
  }

  /** Adds a study plan as a career with "Semestre N" semesters; idempotent, only looks for names inside that career. */
  /** The career a ready-made plan was loaded into, found by its id even after a rename. */
  function planCareer(state, plan) {
    return state.careers.find(c => !c.source && ((plan.id && c.plan === plan.id) || c.name === plan.name)) || null;
  }

  function addPlan(state, plan) {
    const found = planCareer(state, plan);
    let [next, career] = found ? [state, found] : addCareer(state, plan.name);
    if (!found) {
      career = { ...career, ...(plan.id ? { plan: plan.id } : {}), ...(CAREER_KINDS.includes(plan.kind) ? { kind: plan.kind } : {}) };
      next = replaceIn(next, 'careers', career);
    }
    plan.semesters.forEach((names, i) => {
      const semName = `Semestre ${i + 1}`;
      let sem = next.semesters.find(s => s.careerId === career.id && s.name === semName);
      if (!sem) [next, sem] = addSemester(next, career.id, semName);
      const mine = new Set(next.semesters.filter(s => s.careerId === career.id).map(s => s.id));
      for (const name of names) {
        if (!next.subjects.some(s => mine.has(s.semesterId) && s.name === name)) [next] = addSubject(next, name, null, sem.id);
      }
    });
    return next;
  }

  function removeSubject(state, id) {
    const keep = x => x.subjectId !== id;
    return { ...removeFrom(state, 'subjects', id), cards: state.cards.filter(keep), exams: state.exams.filter(keep) };
  }

  function addCards(state, subjectId, pairs) {
    const cards = pairs.map(p => ({ id: uid(), subjectId, front: p.front, back: p.back, ...Srs.newCardState(), ...(cleanOcclusion(p.occlusion) ? { occlusion: cleanOcclusion(p.occlusion) } : {}) }));
    return { ...state, cards: [...state.cards, ...cards] };
  }

  /** Card text for an exam question: the right option plus the explanation, or the model answer. */
  function questionCard(q) {
    const back = q.options
      ? `${q.answer}) ${(q.options.find(o => o.key === q.answer) || {}).text || ''}${q.explanation ? `. ${q.explanation}` : ''}`
      : q.explanation || '(sin pauta)';
    return { front: q.text, back };
  }

  const sameFront = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase();

  /** Adds a card per question unless the subject already has one with that question. @returns {[object, number]} */
  function addQuestionCards(state, subjectId, questions) {
    const own = state.cards.filter(c => c.subjectId === subjectId);
    const fresh = questions.map(questionCard).filter((p, i, all) => !own.some(c => sameFront(c.front, p.front)) && all.findIndex(o => sameFront(o.front, p.front)) === i);
    return [addCards(state, subjectId, fresh), fresh.length];
  }

  /** Adds the exam and turns its questions into cards. */
  function addExam(state, subjectId, parsed) {
    const exam = { id: uid(), subjectId, title: parsed.title, number: parsed.number, minutes: parsed.minutes, passMark: parsed.passMark, questions: parsed.questions, attempts: [], retakes: [], cardsMade: true };
    const [withCards] = addQuestionCards(state, subjectId, parsed.questions);
    return [{ ...withCards, exams: [...withCards.exams, exam] }, exam];
  }

  const MINUTES_PER_QUESTION = 2;
  const PASS_RATIO = 0.6;

  /** Saves a generated exam as is: its questions already come from cards or exams, so no new cards. */
  function addGeneratedExam(state, subjectId, title, questions) {
    const total = questions.length;
    const exam = { id: uid(), subjectId, title, number: null, minutes: total * MINUTES_PER_QUESTION, passMark: { need: Math.ceil(total * PASS_RATIO), total }, questions, attempts: [], retakes: [], cardsMade: true, generated: true };
    return [{ ...state, exams: [...state.exams, exam] }, exam];
  }

  /**
   * The words and numbers of a text without its formulas, so "q₁·q₂/r²" and "$\frac{q_1 q_2}{r^2}$" match:
   * bundled content can be rewritten (e.g. into LaTeX) and still find the card it already made.
   * NFKD makes "N°22" and "N.° 22" the same key; the digits must stay, or "CD4" and "CD8" become one card.
   */
  const textKey = s => String(s).replace(/\\[a-zA-Z]+/g, '').normalize('NFKD').toLowerCase().replace(/[^a-z0-9]/g, '');

  /** Adds new cards and rewrites the text of known ones (same words), keeping their review progress. @returns {[object, number]} */
  function upsertCards(state, subjectId, cards) {
    const own = new Map(state.cards.filter(c => c.subjectId === subjectId).map(c => [textKey(c.front), c]));
    const fresh = [];
    const changed = new Map();
    for (const card of cards) {
      const key = textKey(card.front);
      const known = own.get(key);
      if (!known) { own.set(key, card); fresh.push(card); continue; }
      if (known.id && (known.front !== card.front || known.back !== card.back)) changed.set(known.id, { ...known, front: card.front, back: card.back });
    }
    const updated = changed.size ? { ...state, cards: state.cards.map(c => changed.get(c.id) || c) } : state;
    return [fresh.length ? addCards(updated, subjectId, fresh) : updated, fresh.length];
  }

  /** Course content bundle: adds what is new and refreshes the text of cards and exams it made before. @returns {[object, number]} */
  function addPack(state, subjectId, pack) {
    let [next, added] = upsertCards(state, subjectId, pack.cards);
    for (const exam of pack.exams) {
      const known = next.exams.find(e => e.subjectId === subjectId && e.title === exam.title);
      if (!known) {
        const before = next.cards.length;
        [next] = addExam(next, subjectId, exam);
        added += next.cards.length - before;
        continue;
      }
      if (JSON.stringify(known.questions) === JSON.stringify(exam.questions)) continue;
      next = replaceIn(next, 'exams', { ...known, questions: exam.questions });
      let n;
      [next, n] = upsertCards(next, subjectId, exam.questions.map(questionCard));
      added += n;
    }
    return [next, added];
  }

  /** One-time cards for exams saved before exams made their own cards. @returns {[object, number]} */
  function fillExamCards(state) {
    let next = state;
    let added = 0;
    for (const exam of state.exams.filter(e => !e.cardsMade)) {
      const [withCards, n] = addQuestionCards(next, exam.subjectId, exam.questions);
      next = replaceIn(withCards, 'exams', { ...exam, cardsMade: true });
      added += n;
    }
    return [next, added];
  }

  /** Missed exam questions: their studied cards lapse back to today; a card deleted earlier is created again. */
  function markMissed(state, subjectId, questions, day) {
    const missed = questions.map(q => q.text);
    const cards = state.cards.map(c => (c.subjectId === subjectId && !Srs.isNew(c) && missed.some(t => sameFront(t, c.front)) ? Srs.review(c, Srs.GRADE.AGAIN, day) : c));
    return addQuestionCards({ ...state, cards }, subjectId, questions)[0];
  }

  /** Saves an attempt; the first pass schedules retakes at +1 week and +1 month, and taking a due retake marks it done. */
  function recordAttempt(state, examId, attempt, day) {
    const exam = state.exams.find(e => e.id === examId);
    if (!exam) return state;
    const firstPass = attempt.passed && !exam.attempts.some(a => a.passed);
    let retakes = firstPass ? Srs.retakeDates(day).map(due => ({ due, done: false })) : exam.retakes;
    const dueIndex = retakes.findIndex(r => !r.done && r.due <= day);
    if (!firstPass && dueIndex !== -1) retakes = retakes.map((r, i) => (i === dueIndex ? { ...r, done: true } : r));
    return replaceIn(state, 'exams', { ...exam, attempts: [...exam.attempts, { ...attempt, date: day }], retakes });
  }

  /** Saves (or, if empty, removes) one day's quality-of-life check-in. */
  function setLife(state, day, entry) {
    const { [day]: _old, ...rest } = state.life || {};
    const clean = Life.cleanEntry(entry);
    return { ...state, life: clean ? { ...rest, [day]: clean } : rest };
  }

  const clearLife = state => ({ ...state, life: {} });

  /** @param {{minutes?:number, reviews?:number, fails?:number, newCards?:number, subjectId?:string}} delta */
  function logActivity(state, day, delta) {
    const old = state.activity[day] || { reviews: 0, fails: 0, newCards: 0, minutes: 0, bySubject: {} };
    const minutes = delta.minutes || 0;
    const bySubject = { ...old.bySubject };
    if (delta.subjectId && minutes) bySubject[delta.subjectId] = (bySubject[delta.subjectId] || 0) + minutes;
    const entry = { reviews: old.reviews + (delta.reviews || 0), fails: (old.fails || 0) + (delta.fails || 0), newCards: old.newCards + (delta.newCards || 0), minutes: old.minutes + minutes, bySubject };
    return { ...state, activity: { ...state.activity, [day]: entry } };
  }

  /** Pauses a card (it leaves the review queue, keeping its progress) or brings it back. */
  function togglePause(state, cardId) {
    const card = state.cards.find(c => c.id === cardId);
    if (!card) return state;
    const { paused, ...rest } = card;
    return replaceIn(state, 'cards', paused ? rest : { ...rest, paused: true });
  }

  /**
   * Rewrites a card's text, keeping its review history. Returns null when the text is unusable
   * (no question, or no answer on a card without cloze) or too long to survive validation, so the form stays open.
   */
  function editCard(state, card, front, back) {
    const text = { front: String(front).trim(), back: String(back).trim() };
    if (!text.front || (!text.back && !Srs.hasCloze(text.front))) return null;
    if (!isText(text.front) || !isText(text.back)) return null;
    return replaceIn(state, 'cards', { ...card, ...text });
  }

  /** Reverts one review: the card as it was and one review less that day; anything else logged since stays. */
  function undoReview(state, card, day, wasNew, wasFail = false) {
    const next = state.cards.some(c => c.id === card.id) ? replaceIn(state, 'cards', card) : state;
    return logActivity(next, day, { reviews: -1, newCards: wasNew ? -1 : 0, fails: wasFail ? -1 : 0 });
  }

  const isActive = a => !!a && ((a.minutes || 0) > 0 || (a.reviews || 0) > 0);

  /** Consecutive active days ending today; today not done yet does not break the streak. */
  function streak(activity, day) {
    let cursor = isActive(activity[day]) ? day : Srs.addDays(day, -1);
    let count = 0;
    while (isActive(activity[cursor])) { count++; cursor = Srs.addDays(cursor, -1); }
    return count;
  }

  function lastDays(day, n) { return Array.from({ length: n }, (_, i) => Srs.addDays(day, i - n + 1)); }

  // Minutes, plus one per review, that mark each shade of the activity map.
  const HEAT_STEPS = [1, 15, 30, 45];

  /** Days from the Monday `weeks` weeks back up to today, each with a shade 0-4 for how much was studied. */
  function activityGrid(activity, day, weeks) {
    const weekday = (new Date(`${day}T12:00`).getDay() + 6) % 7;
    const days = lastDays(day, (weeks - 1) * 7 + weekday + 1);
    return days.map(d => {
      const a = activity[d] || {};
      const score = (a.minutes || 0) + (a.reviews || 0);
      return { day: d, minutes: a.minutes || 0, reviews: a.reviews || 0, level: HEAT_STEPS.filter(step => score >= step).length };
    });
  }

  function weekMinutes(activity, day) {
    return lastDays(day, 7).reduce((sum, d) => sum + ((activity[d] && activity[d].minutes) || 0), 0);
  }

  const api = {
    STORAGE_KEY, PALETTE, emptyState, defaultSettings, uid, validate, load, save, replaceIn, removeFrom, planCareer, undoReview, togglePause, editCard,
    addSubject, removeSubject, cleanPdfs, addCareer, addSemester, removeCareer, removeSemester, moveSubject, placeSubjects, addSeed, addPlan, careerKind, careerOf, packFits, scope, CAREER_KINDS, addCards, addExam, addGeneratedExam, addPack, questionCard, fillExamCards, markMissed, recordAttempt, setLife, clearLife, logActivity, streak, lastDays, weekMinutes, activityGrid,
  };
  root.Store = api;
  if (typeof module !== 'undefined') module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
