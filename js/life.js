// Quality of life: the daily check-in (sleep, mood, stress, exercise), its validation and what Hoy and Semana say about it. Pure functions.
(function (root) {
  const Srs = root.Srs || require('./srs.js');
  const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
  const NOTE_MAX = 200;
  const SHORT_SLEEP = 6;
  const GOOD_SLEEP = 7;
  const HIGH_STRESS = 4;
  const DEBT_NIGHTS = 3;
  const MIN_CHECKINS = 7;
  const STRESS_DAYS = 3;
  const LATE_FROM = 23;
  const LATE_UNTIL = 5;
  const FIELDS = { sleep: [0, 14], mood: [1, 5], stress: [1, 5], exercise: [0, 600] };

  /** One day's check-in from untrusted data; fields out of range are dropped. @returns {object|null} */
  function cleanEntry(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    const out = {};
    for (const [key, [min, max]] of Object.entries(FIELDS)) {
      const v = raw[key];
      if (Number.isFinite(v) && v >= min && v <= max) out[key] = v;
    }
    if (typeof raw.note === 'string' && raw.note.trim()) out.note = raw.note.trim().slice(0, NOTE_MAX);
    return Object.keys(out).length ? out : null;
  }

  function clean(raw) {
    const out = {};
    for (const [day, entry] of Object.entries(raw && typeof raw === 'object' ? raw : {})) {
      const cleaned = DATE_RE.test(day) && cleanEntry(entry);
      if (cleaned) out[day] = cleaned;
    }
    return out;
  }

  const isShort = e => e && Number.isFinite(e.sleep) && e.sleep < SHORT_SLEEP;
  const isStressed = e => e && e.stress >= HIGH_STRESS;
  const lastDays = (life, day, n) => Array.from({ length: n }, (_, i) => life[Srs.addDays(day, -i)]);

  /** What Hoy should say about today's check-in, or null when there is nothing to adjust. */
  function advice(life, day) {
    const today = life[day];
    if (!today) return null;
    if (lastDays(life, day, DEBT_NIGHTS).every(isShort)) return { kind: 'debt', title: 'Llevas varias noches durmiendo poco', text: 'Dormir es cuando se fija lo que estudiaste. Hoy repasa lo justo y prioriza acostarte temprano: rinde más que una hora extra de estudio.' };
    if (lastDays(life, day, STRESS_DAYS).every(isStressed)) return { kind: 'stress', title: 'Varios días seguidos con mucho estrés', text: 'Baja la carga esta semana: metas más chicas, pausas reales y algo de movimiento. Si se mantiene, conversa con alguien de confianza o con el servicio de apoyo estudiantil de tu universidad.' };
    if (isShort(today) || isStressed(today)) return { kind: 'light', title: 'Hoy, un día liviano', text: 'Con poco sueño o mucho estrés cuesta aprender cosas nuevas. Haz Repasar en bloques cortos, sin tema nuevo, y ponte una hora para parar.' };
    return null;
  }

  const average = list => Math.round(list.reduce((a, b) => a + b, 0) / list.length);

  /** Study minutes on days after a good night vs a short one, once there are enough check-ins with sleep. */
  function sleepInsight(life, activity) {
    const days = Object.keys(life).filter(d => Number.isFinite(life[d].sleep));
    if (days.length < MIN_CHECKINS) return null;
    const minutes = d => (activity[d] && activity[d].minutes) || 0;
    const good = days.filter(d => life[d].sleep >= GOOD_SLEEP).map(minutes);
    const short = days.filter(d => life[d].sleep < GOOD_SLEEP).map(minutes);
    if (!good.length || !short.length) return null;
    return { good: average(good), short: average(short), days: days.length };
  }

  const mean1 = list => (list.length ? Math.round((list.reduce((a, b) => a + b, 0) / list.length) * 10) / 10 : null);

  /** Average sleep and mood and total exercise over `days`, or null with no check-ins there. */
  function weekSummary(life, days) {
    const entries = days.map(d => life[d]).filter(Boolean);
    if (!entries.length) return null;
    const values = key => entries.map(e => e[key]).filter(Number.isFinite);
    return { sleep: mean1(values('sleep')), mood: mean1(values('mood')), exercise: values('exercise').reduce((a, b) => a + b, 0), checkins: entries.length };
  }

  /** Studying this late eats into the sleep that fixes what was studied. */
  const isLate = (date = new Date()) => date.getHours() >= LATE_FROM || date.getHours() < LATE_UNTIL;

  const api = { FIELDS, NOTE_MAX, GOOD_SLEEP, cleanEntry, clean, advice, sleepInsight, weekSummary, isLate };
  root.Life = api;
  if (typeof module !== 'undefined') module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
