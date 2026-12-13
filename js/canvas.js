// Canvas LMS data produced by tools/sync-canvas.js: validation (it is a file on disk, so a trust boundary),
// linking Canvas courses to subjects, and the list of upcoming tasks. Pure functions.
(function (root) {
  const Store = root.Store || require('./store.js');
  const Pool = root.Pool || require('./pool.js');
  const MAX_COURSES = 200;
  const MAX_TASKS = 500;
  const MAX_MATERIALS = 5000;
  const MATERIAL_TYPES = new Set(['pdf', 'slides', 'doc', 'sheet', 'video', 'file', 'page', 'link', 'task']);
  const DAY_MS = 86400000;
  const OVERDUE_DAYS = 7;
  const AHEAD_DAYS = 21;
  const CAREER_NAME = 'Mi carrera (Canvas)';
  const NO_TERM = 'Sin período';

  const isId = v => Number.isSafeInteger(v) && v > 0;
  const isText = (v, max) => typeof v === 'string' && v.trim() !== '' && v.length <= max;
  const isTime = v => typeof v === 'string' && !Number.isNaN(Date.parse(v));

  /** Keeps only well-formed courses and tasks; task links must point to the same Canvas site. @returns {object|null} */
  function validate(raw) {
    if (!raw || typeof raw !== 'object' || !isTime(raw.syncedAt) || !isText(raw.baseUrl, 200)) return null;
    let base;
    try { base = new URL(raw.baseUrl); } catch (err) { return null; }
    if (base.protocol !== 'https:') return null;
    const isSameSite = url => { try { const u = new URL(url); return u.protocol === 'https:' && u.host === base.host; } catch (err) { return false; } };
    const courses = (Array.isArray(raw.courses) ? raw.courses : []).slice(0, MAX_COURSES)
      .filter(c => c && isId(c.id) && isText(c.name, 200)).map(c => ({ id: c.id, name: c.name.trim(), term: isText(c.term, 100) ? c.term.trim() : NO_TERM }));
    const tasks = (Array.isArray(raw.tasks) ? raw.tasks : []).slice(0, MAX_TASKS)
      .filter(t => t && isId(t.courseId) && isText(t.title, 300) && (t.due == null || isTime(t.due)) && isSameSite(t.url))
      .map(t => ({ courseId: t.courseId, title: t.title.trim(), due: t.due || null, url: t.url, done: t.done === true }));
    const materials = (Array.isArray(raw.materials) ? raw.materials : []).slice(0, MAX_MATERIALS)
      .filter(m => m && isId(m.id) && isId(m.courseId) && isText(m.title, 300) && isText(m.module, 300) && MATERIAL_TYPES.has(m.type) && isSameSite(m.url))
      .map(m => ({ id: m.id, courseId: m.courseId, module: m.module.trim(), title: m.title.trim(), type: m.type, url: m.url, isNew: m.isNew === true }));
    return { syncedAt: raw.syncedAt, baseUrl: base.origin, courses, tasks, materials };
  }

  /** One course's material grouped by module, keeping the order Canvas gives. @returns {{module:string, items:object[]}[]} */
  function materialByModule(materials, courseId) {
    const groups = new Map();
    for (const m of materials.filter(x => x.courseId === courseId)) groups.set(m.module, [...(groups.get(m.module) || []), m]);
    return [...groups].map(([module, items]) => ({ module, items }));
  }

  /** Links each course to a subject (same canvasId, else same name, else a new one) and files new ones under the Canvas career, one semester per term. @returns {[object, number]} */
  function mergeCourses(state, courses) {
    let next = state;
    let created = 0;
    for (const course of courses) {
      if (next.subjects.some(s => s.canvasId === course.id)) continue;
      const twin = next.subjects.find(s => !s.canvasId && Pool.normalize(s.name) === Pool.normalize(course.name));
      if (twin) { next = Store.replaceIn(next, 'subjects', { ...twin, canvasId: course.id }); continue; }
      const [withSubject, subject] = Store.addSubject(next, course.name);
      next = Store.replaceIn(withSubject, 'subjects', { ...subject, canvasId: course.id });
      created += 1;
    }
    const placements = courses.map(c => ({ subjectId: (next.subjects.find(s => s.canvasId === c.id) || {}).id, semester: c.term || NO_TERM }));
    return [Store.placeSubjects(next, CAREER_NAME, placements, 'canvas'), created];
  }

  /** Pending tasks from a week ago to three weeks ahead, soonest first; undated ones last. */
  function upcomingTasks(tasks, now) {
    const from = now - OVERDUE_DAYS * DAY_MS;
    const to = now + AHEAD_DAYS * DAY_MS;
    const at = t => (t.due ? Date.parse(t.due) : Infinity);
    return tasks.filter(t => !t.done && (!t.due || (at(t) >= from && at(t) <= to))).sort((a, b) => at(a) - at(b));
  }

  const api = { validate, mergeCourses, upcomingTasks, materialByModule };
  root.Canvas = api;
  if (typeof module !== 'undefined') module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
