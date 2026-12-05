// "Repasar": spaced repetition review. Write the answer first (retrieval), then reveal and grade. Keys: Enter, 1-4.
(function () {
  const { h, plural } = Ui;
  const GRADES = [
    [Srs.GRADE.AGAIN, 'Otra vez', 'again'], [Srs.GRADE.HARD, 'Difícil', 'hard'],
    [Srs.GRADE.GOOD, 'Bien', 'good'], [Srs.GRADE.EASY, 'Fácil', 'easy'],
  ];

  // Set by the view: «Difíciles» reviews the cards you fail most instead of today's due ones.
  let isHardMode = false;

  function queueFor(subjectId) {
    const state = App.scope(subjectId);
    const today = App.today();
    const cards = state.cards.filter(c => !subjectId || c.subjectId === subjectId);
    if (isHardMode) return Srs.hardQueue(cards, today);
    const act = state.activity[today] || { newCards: 0 };
    return Srs.dueQueue(cards, today, state.settings.newPerDay, act.newCards);
  }

  /** The session's rotating deck brought up to date: answered cards wait at the back, cards no longer due leave. */
  function syncedDeck(subjectId, deck) {
    return Srs.syncDeck(deck, queueFor(subjectId).map(c => c.id));
  }

  const isTouch = () => window.matchMedia('(pointer: coarse)').matches;

  const intervalLabel =days => (days <= 0 ? 'hoy' : days === 1 ? '1 día' : days < 30 ? `${days} días` : `${Math.round(days / 30)} mes${days >= 60 ? 'es' : ''}`);

  /** Puts back the state from before the last grade and shows that card again: a mis-tap is not final. */
  function undoLast(box, subjectId, session) {
    const { card, day, wasNew, wasFail } = session.last;
    App.commit(Store.undoReview(App.state, card, day, wasNew, wasFail), { render: false });
    show(box, subjectId, { reviewed: session.reviewed - 1, last: null, deck: [card.id, ...session.deck.filter(id => id !== card.id)] }, 'from-left');
  }

  function undoButton(box, subjectId, session) {
    if (!session.last) return null;
    return h('button', { class: 'link small undo', type: 'button', onclick: () => undoLast(box, subjectId, session) }, '↶ Deshacer la última');
  }

  const SWIPE_MIN_PX = 60;
  const DRAG_START_PX = 8;
  // Matches the .fly-right / .fly-left transition in styles.css.
  const FLY_MS = 220;
  const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /** The card leaves toward the side it was sent, then the next one comes in. */
  function flyOut(card, step, then) {
    card.classList.add('leaving', step > 0 ? 'fly-right' : 'fly-left');
    setTimeout(then, reducedMotion() ? 0 : FLY_MS);
  }

  /** Forward (1) passes to the next card without grading; back (-1) undoes the last grade, or brings back the card just passed. */
  function move(box, subjectId, session, step, card) {
    if (card.classList.contains('leaving')) return;
    const undo = step < 0 && session.last && !session.skipped;
    if (!undo && session.deck.length < 2) { Ui.toast('Es la única tarjeta pendiente.'); return; }
    App.onKey = null;
    flyOut(card, step, () => (undo ? undoLast(box, subjectId, session)
      : show(box, subjectId, { ...session, deck: Srs.rotate(session.deck, step), skipped: true }, step > 0 ? 'from-right' : 'from-left')));
  }

  /**
   * Sideways swipes on touch screens: the card follows the finger; past SWIPE_MIN_PX right goes on, left goes back,
   * otherwise it springs back. A swipe fires no click, so it never shows the answer.
   */
  function onSwipe(el, go) {
    let start = null;
    let dragging = false;
    const settle = () => { start = null; el.classList.remove('dragging'); el.style.setProperty('--dx', 0); };
    el.addEventListener('touchstart', e => { start = { x: e.touches[0].clientX, y: e.touches[0].clientY }; dragging = false; }, { passive: true });
    el.addEventListener('touchmove', e => {
      if (!start) return;
      const dx = e.touches[0].clientX - start.x;
      if (!dragging) {
        if (Math.abs(dx) < DRAG_START_PX) return;
        // A mostly vertical start is a scroll, not a swipe.
        if (Math.abs(dx) <= Math.abs(e.touches[0].clientY - start.y)) { start = null; return; }
        dragging = true;
        el.classList.add('dragging');
      }
      el.style.setProperty('--dx', dx);
    }, { passive: true });
    el.addEventListener('touchend', e => {
      if (!start) return;
      const dx = e.changedTouches[0].clientX - start.x;
      const dy = e.changedTouches[0].clientY - start.y;
      const isSwipe = dragging && Math.abs(dx) >= SWIPE_MIN_PX && Math.abs(dx) > 2 * Math.abs(dy);
      settle();
      if (isSwipe) go(dx > 0 ? 1 : -1);
    });
    el.addEventListener('touchcancel', settle);
  }

  function done(box, subjectId, session) {
    const reviewed = session.reviewed;
    const today = App.today();
    const upcoming = App.scope(subjectId).cards.filter(c => (!subjectId || c.subjectId === subjectId) && !c.paused && c.due && c.due > today).map(c => c.due).sort()[0];
    box.replaceChildren(h('div', { class: 'empty' },
      h('p', { class: 'empty-mark', 'aria-hidden': 'true' }, '✓'),
      h('h2', null, reviewed ? `Listo: ${plural(reviewed, 'repaso', 'repasos')}.` : isHardMode ? 'No tienes tarjetas difíciles pendientes.' : 'Nada pendiente por ahora.'),
      isHardMode ? h('p', { class: 'muted' }, 'Aquí llegan las tarjetas que fallas o marcas «Difícil». Las que respondes bien hoy vuelven mañana.') : h('p', { class: 'muted' }, upcoming ? `Las próximas tarjetas vuelven el ${Ui.dayName(upcoming)} ${Ui.shortDate(upcoming)}.` : 'Agrega tarjetas en tu materia o conviértelas desde un examen.'),
      h('div', { class: 'row center wrap' }, h('a', { href: `#juegos${subjectId ? `/${subjectId}` : ''}`, class: 'btn ghost' }, 'Practicar con un juego'), h('a', { href: '#hoy', class: 'btn primary' }, 'Volver a Hoy')),
      undoButton(box, subjectId, session)));
  }

  /** Takes the card out of the queue for good (until resumed from its subject) and goes on with the next one. */
  function pause(box, subjectId, card, session) {
    App.commit(Store.togglePause(App.state, card.id), { render: false });
    Ui.toast('Tarjeta pausada. La reanudas desde su materia.');
    show(box, subjectId, session);
  }

  /** The question side; tapping it (outside the answer box) shows the answer. enter: the side the card slides in from. */
  function cardFace(card, subject, attempt, enter, reveal, picture) {
    return h('article', { class: `flash reel ${enter}`, style: { '--c': subject ? subject.color : 'var(--ink)' }, onclick: e => { if (!e.target.closest('textarea, button, a')) reveal(); } },
      h('div', { class: 'row between' }, Ui.subjectChip(subject), Srs.isNew(card) ? h('span', { class: 'tag tag-new' }, 'Nueva') : h('span', { class: 'muted small' }, `fallada ${plural(card.lapses, 'vez', 'veces')}`)),
      h('p', { class: 'front' }, Srs.face(card).front), picture, Speech.button(() => Srs.face(card).front, 'Escuchar pregunta'), attempt,
      h('p', { class: 'reel-hint muted small center', 'aria-hidden': 'true' }, 'Toca para ver la respuesta · desliza a la derecha para pasar, a la izquierda para volver'));
  }

  function show(box, subjectId, previous, enter = '') {
    const session = { ...previous, deck: syncedDeck(subjectId, previous.deck) };
    const card = App.state.cards.find(c => c.id === session.deck[0]);
    if (!card) { App.onKey = null; done(box, subjectId, session); return; }
    const today = App.today();
    const subject = App.subject(card.subjectId);
    let revealed = false;
    const attempt = h('textarea', { class: 'input', rows: 2, placeholder: 'Escribe tu respuesta antes de mirar (Enter para mostrar)', 'aria-label': 'Tu respuesta' });
    const answerBox = h('div', { class: 'answer-stack', hidden: true });
    const picture = card.occlusion ? Occlusion.figure(card.occlusion, card.back) : null;
    const actions = h('div', { class: 'grades' }, h('button', { class: 'btn primary wide', onclick: () => reveal() }, 'Mostrar respuesta'));

    const grade = g => {
      const wasNew = Srs.isNew(card);
      const wasFail = g === Srs.GRADE.AGAIN;
      const next = { ...card, ...Srs.review(card, g, today) };
      // Every LEECH_LAPSES-th fail (8, 16…) the card pauses itself, like Anki's leech: it needs rewriting, not more reps.
      const isLeechNow = wasFail && Srs.isLeech(next) && next.lapses % Srs.LEECH_LAPSES === 0;
      let state = Store.replaceIn(App.state, 'cards', isLeechNow ? { ...next, paused: true } : next);
      state = Store.logActivity(state, today, { reviews: 1, newCards: wasNew ? 1 : 0, fails: wasFail ? 1 : 0 });
      App.commit(state, { render: false });
      if (isLeechNow) Ui.toast(`Fallaste esta tarjeta ${next.lapses} veces, así que la pausé. Conviene reescribirla o dividirla en dos; la reanudas desde su materia.`);
      window.scrollTo(0, 0);
      show(box, subjectId, { reviewed: session.reviewed + 1, last: { card, day: today, wasNew, wasFail }, deck: Srs.requeue(session.deck, card.id) });
    };

    function reveal() {
      if (revealed) return;
      revealed = true;
      const mine = attempt.value.trim();
      answerBox.hidden = false;
      if (picture) picture.reveal();
      Ui.put(answerBox, Ui.answerCard(Srs.face(card).back), Speech.button(() => Srs.face(card).back, 'Escuchar respuesta'), mine ? h('section', { class: 'mine-card' }, h('p', { class: 'answer-label' }, 'Tú escribiste'), h('p', null, mine)) : null);
      actions.replaceChildren(...GRADES.map(([g, label, cls], i) => h('button', { class: `btn grade grade-${cls}`, onclick: () => grade(g) },
        h('span', { class: 'kbd' }, i + 1), label, h('small', null, intervalLabel(Srs.review(card, g, today).interval)))));
      actions.querySelector('.grade-good').focus({ preventScroll: true });
    }

    App.onKey = e => {
      if (!revealed && e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); reveal(); return; }
      if (revealed && /^[1-4]$/.test(e.key)) grade(Number(e.key) - 1);
      const typing = e.target.closest && e.target.closest('input, textarea, select');
      if (!typing && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) move(box, subjectId, session, e.key === 'ArrowRight' ? 1 : -1, flash);
    };

    const flash = cardFace(card, subject, attempt, enter, reveal, picture);
    onSwipe(flash, step => move(box, subjectId, session, step, flash));

    box.replaceChildren(
      h('div', { class: 'row between wrap' }, h('p', { class: 'muted small' }, `${plural(session.deck.length, 'tarjeta pendiente', 'tarjetas pendientes')} · ${plural(session.reviewed, 'repasada', 'repasadas')} en esta sesión`),
        undoButton(box, subjectId, session)),
      flash,
      answerBox,
      actions,
      h('button', { class: 'link small pause-link', type: 'button', onclick: () => pause(box, subjectId, card, session) }, 'Pausar esta tarjeta'),
      h('p', { class: 'muted small center' }, 'Califica con honestidad: «Otra vez» si no te acordabas. La tarjeta cuenta como aprendida tras 3 aciertos en días distintos.'));
    // On a phone the keyboard would cover the card; there you tap the box to write.
    if (!isTouch()) attempt.focus();
  }

  /** route: 'repasar' (due today) or 'dificiles' (the cards you fail most, any day). */
  const view = route => (main, [subjectId]) => {
    isHardMode = route === 'dificiles';
    const id = App.subject(subjectId) ? subjectId : null;
    const other = isHardMode ? 'repasar' : 'dificiles';
    const box = h('div', { class: 'review' });
    Ui.put(main,
      h('header', { class: 'page-head row between wrap' }, h('h1', null, isHardMode ? 'Repasar las difíciles' : 'Repasar'),
        h('div', { class: 'row wrap' },
          h('a', { class: 'btn small ghost', href: `#${other}${id ? `/${id}` : ''}` }, isHardMode ? 'Volver a las de hoy' : 'Solo las difíciles'),
          Ui.subjectSelect(App.scope().subjects, id, v => App.go(v ? `${route}/${v}` : route)))),
      box);
    show(box, id, { reviewed: 0, last: null, deck: [] });
  };
  App.views.repasar = view('repasar');
  App.views.dificiles = view('dificiles');
})();
