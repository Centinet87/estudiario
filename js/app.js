// App shell: state, router, the timer that keeps running across screens, and the Medicine example loader.
(function () {
  const { h, toast } = Ui;
  const TIMER_KEY = 'estudio-app.timer';
  const TICK_MS = 250;
  const BACKUP_REMINDER_DAYS = 7;

  const SCROLL_SLACK = 8;
  const TOPBAR_HEIGHT = 56;

  const NAV = [
    ['hoy', 'Hoy'], ['materias', 'Materias'], ['repasar', 'Repasar'], ['examenes', 'Exámenes'],
    ['crono', 'Cronómetro'], ['semana', 'Semana'], ['juegos', 'Juegos'], ['ajustes', 'Ajustes'],
  ];
  // On phones these three move from the bottom bar to the top bar, so the bottom keeps five.
  const TOP_ROUTES = new Set(['examenes', 'semana', 'ajustes']);
  const TABS = new Set(NAV.map(([route]) => route));
  // Inner pages light up the tab they belong to, so you always see where you are.
  const TAB_OF = { materia: 'materias', carrera: 'materias', examen: 'examenes', dificiles: 'repasar', olvidadas: 'repasar', adelantar: 'repasar' };

  const App = {
    state: null,
    isReady: false,
    views: {},
    timer: null,
    canvas: null,
    today: () => Srs.today(),
    subject: id => App.state.subjects.find(s => s.id === id) || null,
    activeCareer: () => App.state.careers.find(c => c.id === App.state.activeCareerId) || null,
    /** What lists show: one subject asked by name is always reachable; otherwise only the active career. */
    scope: subjectId => (subjectId ? App.state : Store.scope(App.state, App.state.activeCareerId)),
    kindFor: subjectId => Store.careerKind(Store.careerOf(App.state, subjectId) || App.activeCareer(), App.state),
    setCareer(id) { if (id !== App.state.activeCareerId) App.commit({ ...App.state, activeCareerId: id }, { render: false }); },

    /**
     * Replaces the state, saves it, and re-renders unless told not to.
     * `derived` marks a change the app itself works out from bundled data (seed, Canvas, packs),
     * not the user's work: it is saved but never pushed, so it cannot beat the account copy.
     */
    commit(next, { render = true, derived = false } = {}) {
      App.state = next;
      try { Store.save(next, localStorage); } catch (err) { toast(err.message, 'error'); }
      if (App.isReady && !derived) Cloud.changed();
      if (render) App.render();
    },

    /** Re-renders after data changed elsewhere (cloud, another tab), unless that would throw away an exam in progress. */
    refreshFromOutside() {
      if (App.leaveGuard && App.leaveGuard()) { toast('Llegaron cambios desde otra pestaña o dispositivo; los verás al salir de esta página.'); return; }
      App.render();
    },
    go(route) { if (location.hash === `#${route}`) App.render(); else location.hash = route; },

    route() {
      const [name, ...params] = (location.hash.slice(1) || 'hoy').split('/').map(decodeURIComponent);
      return { name: App.views[name] ? name : 'hoy', params };
    },

    render() {
      const { name, params } = App.route();
      const main = document.getElementById('main');
      main.replaceChildren();
      App.onKey = null;
      App.leaveGuard = null;
      renderedDay = App.today();
      if (name === 'carrera' && App.state.careers.some(c => c.id === params[0])) App.setCareer(params[0]);
      if (App.careerBar) Ui.put(main, App.careerBar());
      App.views[name](main, params);
      applyLook(main, name, params);
      document.body.classList.remove('bars-hidden');
      document.body.dataset.route = name;
      document.querySelectorAll('a[data-route]').forEach(a => a.setAttribute('aria-current', a.dataset.route === (TAB_OF[name] || name) ? 'page' : 'false'));
      renderTimerPill();
      main.focus({ preventScroll: true });
    },

    backupIsOld() {
      const s = App.state;
      if (!s.subjects.length || (window.Cloud && Cloud.user)) return false; // signed in, the cloud keeps the copy
      return !s.lastBackup || Srs.daysBetween(s.lastBackup, App.today()) >= BACKUP_REMINDER_DAYS;
    },

    loadSeed() {
      App.commit(Store.addSeed(App.state, window.SEMILLA), { render: false });
      toast(`Cargué ${window.SEMILLA.subjects.length} materias de ${window.SEMILLA.name} con su examen.`);
      App.go('materias');
    },

    // ---------- timer runtime ----------
    setTimer(t) {
      App.timer = t;
      if (t) localStorage.setItem(TIMER_KEY, JSON.stringify(t)); else localStorage.removeItem(TIMER_KEY);
      renderTimerPill();
    },

    /** Stops the timer and logs its study minutes to the subject. */
    finishTimer() {
      const t = App.timer;
      if (!t) return 0;
      const minutes = Math.round(Timer.workMs(t, Date.now()) / 60000);
      App.setTimer(null);
      document.title = 'Estudiario';
      if (minutes > 0) {
        App.commit(Store.logActivity(App.state, App.today(), { minutes, subjectId: t.subjectId }), { render: false });
        toast(`Registré ${Ui.plural(minutes, 'minuto', 'minutos')} de estudio.`);
      }
      return minutes;
    },
  };

  const DAY_CHECK_MS = 60000;
  const DAY_PAGES = new Set(['hoy', 'semana']);
  let renderedDay = null;

  /** Past midnight with the app open (or back from the background), Hoy and Semana move to the new day. */
  function refreshIfNewDay() {
    if (document.hidden || renderedDay === App.today() || !DAY_PAGES.has(App.route().name)) return;
    App.render();
  }

  function tick() {
    const t = App.timer;
    if (!t) return;
    const now = Date.now();
    if (Timer.isPhaseOver(t, now)) {
      const ended = Timer.phase(t);
      const next = Timer.advance(t, now);
      if (App.state.settings.sound) Ui.beep(next.done ? 3 : 2);
      App.setTimer(next);
      if (next.done) { toast('¡Terminaste! Buen trabajo.'); App.finishTimer(); }
      else toast(`Terminó «${ended.label}». Ahora: ${Timer.phase(next).label}.`);
      if (App.route().name === 'crono') App.render();
      return;
    }
    const remaining = Timer.remainingMs(t, now);
    const shown = Timer.format(remaining ?? Timer.elapsedMs(t, now));
    document.title = `${shown} · ${Timer.phase(t).label}`;
    document.querySelectorAll('[data-timer-clock]').forEach(el => { el.textContent = shown; });
    document.querySelectorAll('[data-timer-progress]').forEach(el => {
      const p = Timer.phase(t);
      const frac = p.minutes ? 1 - remaining / (p.minutes * 60000) : 0;
      el.style.setProperty('--p', String(Math.min(1, Math.max(0, frac))));
    });
  }

  function renderTimerPill() {
    const box = document.getElementById('timer-pill');
    const t = App.timer;
    box.replaceChildren();
    if (!t || App.route().name === 'crono') { box.hidden = true; return; }
    box.hidden = false;
    box.append(h('a', { href: '#crono', class: 'pill', 'aria-label': 'Ir al cronómetro' },
      h('span', { class: Timer.isPaused(t) ? 'dot paused' : 'dot' }),
      h('span', null, Timer.phase(t).label), h('strong', { 'data-timer-clock': '' }, '--:--')));
    tick();
  }

  function restoreTimer() {
    try {
      const saved = JSON.parse(localStorage.getItem(TIMER_KEY) || 'null');
      const isValid = saved && Array.isArray(saved.phases) && saved.phases.length && Number.isFinite(saved.phaseStart) && Number.isInteger(saved.index) && saved.phases[saved.index];
      App.timer = isValid && !saved.done ? saved : null;
    } catch (err) {
      App.timer = null;
    }
  }

  /** Adds the courses of a newer Canvas sync as subjects (once per sync). */
  function syncCanvas() {
    App.canvas = window.CANVAS ? Canvas.validate(window.CANVAS) : null;
    if (!App.canvas || App.state.canvasSyncedAt === App.canvas.syncedAt) return;
    const [merged, created] = Canvas.mergeCourses(App.state, App.canvas.courses);
    App.commit({ ...merged, canvasSyncedAt: App.canvas.syncedAt }, { render: false });
    if (created) toast(`Agregué ${Ui.plural(created, 'curso', 'cursos')} de Canvas como materias.`);
  }

  /** Material bundled by tools/generar-contenido.js, added to its Canvas subject or to the example subject of that name; repeated runs add nothing. */
  function loadContent() {
    let next = App.state;
    let added = 0;
    for (const pack of (window.CONTENIDO && window.CONTENIDO.packs) || []) {
      // A study plan subject may sit in two careers (e.g. Habilidades Comunicativas): each gets the material.
      for (const subject of next.subjects.filter(s => (pack.canvasId ? s.canvasId === pack.canvasId : s.name === pack.subjectName) && Store.packFits(next, s.id, pack))) {
        const [withPack, n] = Store.addPack(next, subject.id, pack);
        next = withPack;
        added += n;
      }
    }
    // The example exams are refreshed the same way, so fixes to their text (e.g. formulas in LaTeX) reach saved copies.
    for (const item of (window.SEMILLA && window.SEMILLA.subjects) || []) {
      const subject = item.exam && next.subjects.find(s => s.name === item.name);
      // Only exams still there: one the user deleted must stay deleted.
      if (subject && next.exams.some(e => e.subjectId === subject.id && e.title === item.exam.title)) [next] = Store.addPack(next, subject.id, { cards: [], exams: [item.exam] });
    }
    if (next === App.state) return;
    App.commit(next, { render: false, derived: true });
    App.refreshFromOutside();
    if (added) toast(`Agregué ${Ui.plural(added, 'tarjeta', 'tarjetas')} del material de tus cursos.`);
  }

  const CONTENT_SRC = 'js/contenido.js';
  let contentLoaded = null;

  function loadScript(src) {
    return new Promise((resolve, reject) => {
      const el = document.createElement('script');
      el.src = src;
      el.onload = resolve;
      el.onerror = () => reject(new Error(`No pude cargar ${src}.`));
      document.head.append(el);
    });
  }

  /**
   * The bundled course material weighs over a megabyte, so index.html does not load it: it comes in
   * after the first screen is drawn, and only once. Then the subjects that have a pack get their cards.
   */
  function refreshContent() {
    contentLoaded = contentLoaded || loadScript(CONTENT_SRC);
    return contentLoaded.then(loadContent).catch(err => toast(err.message, 'error'));
  }

  const IDLE_TIMEOUT_MS = 4000;
  const whenIdle = fn => (window.requestIdleCallback ? window.requestIdleCallback(fn, { timeout: IDLE_TIMEOUT_MS }) : setTimeout(fn, 300));

  /** Saves from before careers existed: file the example subjects under their career and semesters, once. */
  function placeOldSeed() {
    if (!window.SEMILLA || App.state.careers.length) return;
    const placements = window.SEMILLA.subjects.map(item => ({ subjectId: (App.state.subjects.find(s => s.name === item.name) || {}).id, semester: item.semester }));
    const next = Store.placeSubjects(App.state, window.SEMILLA.name, placements);
    if (next !== App.state) App.commit(next, { render: false });
  }

  /** The study plan's own career is added on first start; after that only the user decides (deleting it sticks). */
  function placeSeedOnce() {
    if (!window.SEMILLA || App.state.seedLoaded) return;
    App.commit(Store.addSeed(App.state, window.SEMILLA), { render: false });
  }

  /** A bundled extra course, added once like the study plan; deleting it sticks.
      Its own localStorage flag, not seedLoaded, so it is added alongside the study plan and only on first start. */
  function placeExtraCourseOnce(seed, flagKey) {
    if (!seed || localStorage.getItem(flagKey)) return;
    let next = Store.addSeed(App.state, { name: seed.name, subjects: seed.subjects });
    for (const item of seed.subjects) {
      const subject = next.subjects.find(s => s.name === item.name);
      if (subject && item.cards && item.cards.length) [next] = Store.addPack(next, subject.id, { cards: item.cards, exams: [] });
    }
    App.commit(next, { render: false });
    localStorage.setItem(flagKey, '1');
  }

  const SUBJECT_ROUTES = new Set(['materia', 'repasar', 'dificiles', 'olvidadas', 'adelantar', 'juegos']);

  /** The page takes the look of its career (or the active one), and the color of the subject it is about. */
  function applyLook(main, name, params) {
    const subjectId = SUBJECT_ROUTES.has(name) ? params[0] : name === 'crono' && App.timer ? App.timer.subjectId : null;
    const subject = App.subject(subjectId);
    const kind = App.kindFor(subject && subject.id);
    document.body.dataset.theme = kind;
    main.toggleAttribute('data-subject', !!subject);
    if (subject) main.style.setProperty('--accent', subject.color); else main.style.removeProperty('--accent');
  }

  function buildNav() {
    const nav = document.getElementById('nav');
    nav.replaceChildren(...NAV.map(([route, label]) =>
      h('a', { href: `#${route}`, 'data-route': route, 'aria-label': label, class: TOP_ROUTES.has(route) ? 'nav-top' : null },
        h('span', { class: 'nav-icon' }, Ui.icon(route)), h('span', { class: 'nav-label' }, label))));
    const top = document.getElementById('topbar');
    top.replaceChildren(
      h('a', { class: 'topbar-brand', href: '#hoy' }, h('img', { class: 'brand-mark', src: 'icon.svg', alt: '', width: '30', height: '30' }), h('span', null, 'Estudiario')),
      h('nav', { class: 'topbar-actions', 'aria-label': 'Más secciones' },
        NAV.filter(([route]) => TOP_ROUTES.has(route)).map(([route, label]) =>
          h('a', { class: 'topbar-btn', href: `#${route}`, 'data-route': route, 'aria-label': label }, Ui.icon(route), h('span', { class: 'topbar-label', 'aria-hidden': 'true' }, label)))));
  }

  /** Like Instagram: the top bar slides away while scrolling down and comes back on the way up. */
  function hideBarsOnScroll() {
    let lastY = window.scrollY;
    window.addEventListener('scroll', () => {
      const y = window.scrollY;
      if (Math.abs(y - lastY) < SCROLL_SLACK) return;
      document.body.classList.toggle('bars-hidden', y > lastY && y > TOPBAR_HEIGHT);
      lastY = y;
    }, { passive: true });
  }

  /** Each page keeps where you left it, so going back lands on the same spot; a new page opens at the top. */
  const scrollMemory = new Map();
  let shownHash = location.hash;

  async function onRoute() {
    if (location.hash === shownHash) return;
    // Each new history entry remembers the page it came from; entries reached with «back» keep theirs.
    if (!history.state || !('from' in history.state)) history.replaceState({ from: shownHash || '#hoy' }, '');
    const warning = App.leaveGuard && App.leaveGuard();
    if (warning) {
      const to = location.hash;
      history.replaceState(null, '', shownHash || '#hoy'); // stay put while asking; replaceState fires no event
      if (!(await Ui.confirmBox(warning, 'Salir', true))) return;
      App.leaveGuard = null;
      location.hash = to;
      return;
    }
    scrollMemory.set(shownHash, window.scrollY);
    shownHash = location.hash;
    App.render();
    window.scrollTo(0, scrollMemory.get(shownHash) || 0);
  }

  /** Tapping the tab you are on goes back to its top, as in Instagram. Hopping from tab to tab replaces the
      history entry, so the phone's back button goes to Hoy and then out instead of through every tab visited. */
  function onTabClick(e) {
    if (e.ctrlKey || e.metaKey || e.shiftKey) return;
    if (goBackInstead(e.target.closest('a.back-link'))) { e.preventDefault(); return; }
    const link = e.target.closest('a[data-route]');
    if (!link || e.ctrlKey || e.metaKey || e.shiftKey) return;
    const target = link.getAttribute('href');
    if (target === (location.hash || '#hoy')) { e.preventDefault(); window.scrollTo({ top: 0, behavior: 'smooth' }); return; }
    const here = App.route().name;
    if (TABS.has(here) && here !== 'hoy') { e.preventDefault(); location.replace(target); }
  }

  const routeOf = hash => (hash || '#hoy').slice(1).split('/')[0] || 'hoy';
  const tabOf = hash => TAB_OF[routeOf(hash)] || routeOf(hash);

  /** A «←» link returns through history when you came from the same section, so you land where you were (and at
      the same scroll); from elsewhere it opens its own target, which is what its label says. */
  function goBackInstead(link) {
    const from = history.state && history.state.from;
    if (!link || !from || tabOf(from) !== tabOf(link.getAttribute('href'))) return false;
    history.back();
    return true;
  }

  /** On a computer, Esc leaves an inner page the way its «←» link would. */
  function escapeBack(e) {
    if (e.key !== 'Escape' || e.defaultPrevented || document.querySelector('dialog[open]')) return;
    if (e.target.closest && e.target.closest('input, textarea, select, [contenteditable]')) return;
    const link = document.querySelector('main a.back-link');
    if (link) link.click();
  }

  function start() {
    const { state, error } = Store.load(localStorage);
    App.state = state;
    restoreTimer();
    placeOldSeed();
    placeSeedOnce();
    placeExtraCourseOnce(window.SEMILLA_FORENSE, 'forense-loaded');
    placeExtraCourseOnce(window.SEMILLA_COMPORTAMIENTO, 'comportamiento-loaded');
    const [filled, added] = Store.fillExamCards(App.state);
    if (filled !== App.state) App.commit(filled, { render: false });
    if (added) toast(`Creé ${Ui.plural(added, 'tarjeta', 'tarjetas')} con las preguntas de tus exámenes.`);
    syncCanvas();
    App.loadContent = refreshContent;
    // PDFs of deleted subjects would only take space.
    Pdfs.removeOrphans(App.state.subjects.map(s => s.id)).catch(err => toast(`No pude ordenar tus PDF guardados: ${err.message}`, 'error'));
    // Same for pictures of image cards that were deleted.
    Images.removeUnused(App.state.cards.filter(c => c.occlusion).map(c => c.occlusion.imageId)).catch(err => toast(`No pude ordenar tus imágenes guardadas: ${err.message}`, 'error'));
    buildNav();
    hideBarsOnScroll();
    MathText.watch(document.body);
    if (error) toast(error, 'error');
    window.addEventListener('hashchange', onRoute);
    // A reload or closed tab would lose an exam in progress too; the browser shows its own warning.
    window.addEventListener('beforeunload', e => { if (App.leaveGuard && App.leaveGuard()) e.preventDefault(); });
    document.addEventListener('click', onTabClick);
    document.addEventListener('keydown', escapeBack);
    document.addEventListener('keydown', e => { if (App.onKey && !e.ctrlKey && !e.metaKey && !e.altKey) App.onKey(e); });
    window.addEventListener('storage', e => { if (e.key === Store.STORAGE_KEY) { App.state = Store.load(localStorage).state; App.refreshFromOutside(); } });
    setInterval(tick, TICK_MS);
    setInterval(refreshIfNewDay, DAY_CHECK_MS);
    document.addEventListener('visibilitychange', refreshIfNewDay);
    App.render();
    App.isReady = true;
    whenIdle(refreshContent);
    // Only the account panel is redrawn, so a sync never steals focus from a field being edited.
    Cloud.onChange = () => {
      const panel = document.getElementById('cloud-panel');
      if (panel) panel.replaceWith(App.cloudPanel());
      if (Cloud.user) document.getElementById('backup-notice')?.remove();
    };
    Cloud.start();
  }

  window.App = App;
  document.addEventListener('DOMContentLoaded', start);
})();
