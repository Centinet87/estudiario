// "Materias": list and create subjects; subject detail with cards (bulk add, edit, delete) and exams (import .md).
(function () {
  const { h, toast, confirmBox, plural } = Ui;

  const EXAM_TEMPLATE = `# Examen 1: Título del tema

Tiempo sugerido: 20 minutos. Aprobado: 3 de 4.

## Parte A. Selección múltiple

1. ¿Pregunta de alternativas?
   a) opción  b) opción  c) opción  d) opción

2. ¿Otra pregunta?
   a) opción  b) opción  c) opción  d) opción

## Parte B. Respuesta corta

3. Explica algo con tus palabras.

4. Otra pregunta abierta.

---

## Pauta

1. **b**. Por qué es la b.
2. **d**.
3. Respuesta modelo.
4. Respuesta modelo.
`;

  function subjectStats(state, subject, today) {
    const cards = state.cards.filter(c => c.subjectId === subject.id);
    const learned = cards.filter(Srs.isLearned).length;
    const due = cards.filter(c => !c.paused && !Srs.isNew(c) && c.due <= today).length;
    const exams = state.exams.filter(e => e.subjectId === subject.id);
    const passed = exams.filter(e => e.attempts.some(a => a.passed)).length;
    return { cards: cards.length, learned, due, exams: exams.length, passed };
  }

  /** The subject's object drawn big over its color, with a faint oversized copy behind. */
  function subjectArt(s) {
    const key = Art.guessObject(s, App.kindFor(s.id));
    return [Art.draw(key, { size: 150, stroke: 0.9, cls: 'card-art-bg' }), Art.draw(key, { size: 60, stroke: 1.4, cls: 'card-art' })];
  }

  function iconPicker(subject) {
    const current = Art.OBJECTS[subject.icon] ? subject.icon : null;
    const set = icon => {
      const { icon: _old, ...rest } = subject;
      App.commit(Store.replaceIn(App.state, 'subjects', icon ? { ...rest, icon } : rest));
    };
    return h('div', { class: 'stack tight' }, h('span', { class: 'small muted' }, 'Dibujo de la materia'),
      h('div', { class: 'icon-picker', role: 'group', 'aria-label': 'Dibujo de la materia' },
        h('button', { type: 'button', class: 'icon-pick auto', 'aria-pressed': String(!current), title: 'Elegir según el nombre', onclick: () => set(null) }, 'Auto'),
        Object.entries(Art.OBJECTS).map(([key, o]) => h('button', { type: 'button', class: 'icon-pick', 'aria-pressed': String(key === current), title: o.label, 'aria-label': o.label, onclick: () => set(key) }, Art.draw(key, { size: 26, stroke: 1.6 })))));
  }

  function subjectCard(state, s, today) {
    const stats = subjectStats(state, s, today);
    const progress = stats.cards ? stats.learned / stats.cards : 0;
    return h('li', null, h('a', { href: `#materia/${s.id}`, class: 'subject-card', style: { '--c': s.color } },
      h('div', { class: 'card-hero' }, subjectArt(s), stats.due ? h('span', { class: 'badge', title: 'Tarjetas para hoy' }, stats.due) : null),
      h('div', { class: 'card-body' },
        h('h3', null, s.name),
        s.canvasId ? h('span', { class: 'tag tag-canvas' }, 'Canvas') : null,
        h('div', { class: 'meta' },
          h('span', null, h('b', null, stats.cards), stats.cards === 1 ? 'tarjeta' : 'tarjetas'),
          h('span', null, h('b', null, `${stats.passed}/${stats.exams}`), 'exámenes')),
        h('div', { class: 'progress' },
          h('div', { class: 'progress-track', role: 'img', 'aria-label': `${Math.round(progress * 100)} % aprendido` }, h('span', { style: { '--p': String(progress) } })),
          h('span', null, stats.cards ? `${Math.round(progress * 100)} % aprendido` : 'Sin tarjetas todavía')))));
  }

  function grid(state, subjects, today) {
    if (!subjects.length) return h('p', { class: 'muted small' }, 'Sin materias todavía.');
    return h('ul', { class: 'subject-grid' }, subjects.map(s => subjectCard(state, s, today)));
  }

  /** Calls onName with the trimmed name unless it is empty or repeats one in `taken` (names at the same level). */
  function withFreshName(raw, taken, onName) {
    const name = raw.trim().slice(0, 200);
    if (!name) return;
    const twin = taken.find(t => Pool.normalize(t) === Pool.normalize(name));
    if (twin) { toast(`Ya tienes «${twin}». Usa otro nombre.`); return; }
    onName(name);
  }

  /** One-field inline form, used for new careers, semesters and subjects. */
  function addForm(placeholder, label, onAdd, taken = []) {
    let value = '';
    const submit = e => { e.preventDefault(); withFreshName(value, taken, onAdd); };
    return h('form', { class: 'add-inline', onsubmit: submit },
      h('input', { class: 'input', placeholder, maxlength: 200, 'aria-label': placeholder, oninput: e => { value = e.target.value; } }),
      h('button', { class: 'btn small', type: 'submit' }, label));
  }

  /** Rename and delete, folded away until needed. */
  function editBox(name, onRename, onRemove, taken = []) {
    let value = name;
    const others = taken.filter(t => t !== name);
    return h('details', { class: 'edit-box' }, h('summary', null, 'Editar'),
      h('div', { class: 'row wrap' },
        h('input', { class: 'input', value: name, maxlength: 200, 'aria-label': 'Nombre', oninput: e => { value = e.target.value; } }),
        h('button', { class: 'btn small', type: 'button', onclick: () => withFreshName(value, others, onRename) }, 'Renombrar'),
        h('button', { class: 'btn small danger-text', type: 'button', onclick: onRemove }, 'Borrar')));
  }

  function semesterBlock(state, sem, today) {
    const subjects = state.subjects.filter(s => s.semesterId === sem.id);
    const rename = name => App.commit(Store.replaceIn(App.state, 'semesters', { ...sem, name }));
    const remove = async () => {
      if (await confirmBox(`¿Borrar «${sem.name}»? Sus materias no se borran: quedan en «Sin semestre».`, 'Borrar semestre', true)) App.commit(Store.removeSemester(App.state, sem.id));
    };
    return h('section', { class: 'semester' },
      h('div', { class: 'row between wrap' }, h('h3', null, sem.name, h('span', { class: 'muted count' }, plural(subjects.length, 'materia', 'materias'))), editBox(sem.name, rename, remove, state.semesters.filter(s => s.careerId === sem.careerId).map(s => s.name))),
      grid(state, subjects, today),
      addForm('Nueva materia', 'Agregar materia', name => App.commit(Store.addSubject(App.state, name, null, sem.id)[0]), subjects.map(s => s.name)));
  }

  function careerBlock(state, career, today) {
    const semesters = state.semesters.filter(s => s.careerId === career.id);
    const count = state.subjects.filter(s => semesters.some(sem => sem.id === s.semesterId)).length;
    const rename = name => App.commit(Store.replaceIn(App.state, 'careers', { ...career, name }));
    const remove = async () => {
      if (await confirmBox(`¿Borrar la carrera «${career.name}» y sus semestres? Las materias no se borran: quedan en «Sin semestre».`, 'Borrar carrera', true)) App.commit(Store.removeCareer(App.state, career.id));
    };
    return h('section', { class: 'career' },
      h('header', { class: 'career-head' },
        h('div', { class: 'stack tight' }, h('h2', null, h('a', { href: `#carrera/${career.id}`, class: 'career-link' }, career.name)),
          h('p', { class: 'muted small' }, `${plural(semesters.length, 'semestre', 'semestres')} · ${plural(count, 'materia', 'materias')}${career.source === 'canvas' ? ' · se actualiza desde Canvas' : ''}`)),
        editBox(career.name, rename, remove, state.careers.map(c => c.name))),
      semesters.map(sem => semesterBlock(state, sem, today)),
      addForm('Nuevo semestre, ej. Semestre 3', 'Agregar semestre', name => App.commit(Store.addSemester(App.state, career.id, name)[0]), semesters.map(s => s.name)));
  }

  function looseBlock(state, loose, today) {
    return h('section', { class: 'career' },
      h('header', { class: 'career-head' }, h('div', { class: 'stack tight' }, h('h2', null, 'Sin semestre'),
        h('p', { class: 'muted small' }, 'Materias sueltas. Muévelas a un semestre desde «Editar materia».'))),
      grid(state, loose, today),
      addForm('Nueva materia', 'Agregar materia', name => App.commit(Store.addSubject(App.state, name)[0]), loose.map(s => s.name)));
  }

  /** One button per official study plan not added yet; tapping it builds the whole career. */
  function planBar(state, careerActive) {
    // With one career chosen, only the download link: adding a whole plan belongs to the "Todas" view.
    const missing = careerActive ? [] : (window.PLANES || []).filter(p => !Store.planCareer(state, p));
    const download = h('a', { href: '#descargar', class: 'btn small ghost' }, 'Descargar carreras →');
    if (!missing.length) return h('div', { class: 'row wrap plan-bar' }, download);
    const add = plan => {
      App.commit(Store.addPlan(App.state, plan), { render: false });
      App.loadContent(); // the plan's subjects that have study material get it right away
      App.render();
      toast(`Agregué «${plan.name}»: ${plural(plan.semesters.length, 'semestre', 'semestres')} y ${plural(plan.semesters.flat().length, 'materia', 'materias')}.`);
    };
    return h('div', { class: 'row wrap plan-bar' }, h('span', { class: 'muted small' }, 'Mallas listas:'),
      missing.map(plan => h('button', { class: 'btn small ghost', type: 'button', onclick: () => add(plan) }, `+ ${plan.name}`)), download);
  }

  const SEARCH_LIMIT = 20;
  const SEARCH_MIN_CHARS = 2;

  /** One box to find a card in any subject of the active career; each hit opens its subject. */
  function cardSearch() {
    const results = h('div', { 'aria-live': 'polite' });
    const run = e => {
      if (Pool.normalize(e.target.value).length < SEARCH_MIN_CHARS) { results.replaceChildren(); return; }
      const hits = Pool.searchCards(App.scope().cards, e.target.value);
      if (!hits.length) { results.replaceChildren(h('p', { class: 'muted small' }, 'Ninguna tarjeta coincide.')); return; }
      results.replaceChildren(h('ul', { class: 'card-list search-hits' }, hits.slice(0, SEARCH_LIMIT).map(c => h('li', null,
        h('a', { href: `#materia/${c.subjectId}`, class: 'card-row search-hit' }, Ui.subjectChip(App.subject(c.subjectId)),
          h('div', { class: 'card-text' }, h('strong', null, c.front), h('span', null, c.back)))))),
      hits.length > SEARCH_LIMIT ? h('p', { class: 'muted small' }, `Y ${plural(hits.length - SEARCH_LIMIT, 'tarjeta más', 'tarjetas más')}: escribe algo más específico.`) : null);
    };
    return h('section', { class: 'stack tight' },
      h('input', { class: 'input', type: 'search', placeholder: 'Buscar en todas tus tarjetas…', 'aria-label': 'Buscar en todas tus tarjetas', oninput: run }), results);
  }

  function list(main) {
    const state = App.state;
    const today = App.today();
    const active = App.activeCareer();
    const careers = active ? [active] : state.careers;
    const loose = active ? [] : state.subjects.filter(s => !s.semesterId);
    Ui.put(main,
      h('header', { class: 'page-head row between wrap' },
        h('div', { class: 'stack tight' }, h('h1', null, 'Materias'),
          h('p', { class: 'lede' }, `${plural(state.careers.length, 'carrera', 'carreras')} y ${plural(state.subjects.length, 'materia', 'materias')}. Cada carrera se divide en semestres, y cada semestre en materias.`)),
        // Folded: a new career is rare, and open it pushed the subjects below the fold on a phone.
        h('details', { class: 'edit-box', open: !state.careers.length }, h('summary', null, '+ Nueva carrera'),
          addForm('Nombre de la carrera', 'Crear carrera', name => App.commit(Store.addCareer(App.state, name)[0]), state.careers.map(c => c.name)))),
      planBar(state, !!active),
      state.cards.length ? cardSearch() : null,
      careers.map(c => careerBlock(state, c, today)),
      !active && (loose.length || !state.careers.length) ? looseBlock(state, loose, today) : null);
  }

  function cardForm(subject) {
    let text = '';
    const add = e => {
      e.preventDefault();
      const { cards, skipped } = Parser.parseCardLines(text);
      if (!cards.length) { toast('Escribe al menos una línea con «pregunta | respuesta».', 'error'); return; }
      App.commit(Store.addCards(App.state, subject.id, cards));
      toast(`Agregué ${plural(cards.length, 'tarjeta', 'tarjetas')}${skipped ? `; salté ${plural(skipped, 'línea', 'líneas')} sin «|»` : ''}.`);
    };
    return h('form', { class: 'panel stack', onsubmit: add },
      h('h3', null, 'Agregar tarjetas'),
      h('p', { class: 'muted small' }, 'Una por línea: pregunta | respuesta. Para completar, encierra lo que se oculta entre llaves: «La {{insulina}} baja la glucosa». También puedes pegar dos columnas desde una planilla.'),
      h('label', { class: 'sr-only', for: 'bulk' }, 'Tarjetas'),
      h('textarea', { id: 'bulk', class: 'input', rows: 5, placeholder: '¿Qué órgano produce la insulina? | El páncreas (células beta)\n¿Año de la independencia de Chile? | 1818', oninput: e => { text = e.target.value; } }),
      h('div', { class: 'row end' }, h('button', { class: 'btn primary', type: 'submit' }, 'Agregar')));
  }

  /** The card text form, shared with the review screen: `done` runs after saving and on cancel. */
  App.cardEditor = (card, done) => {
    let front = card.front;
    let back = card.back;
    const saveCard = e => {
      e.preventDefault();
      const next = Store.editCard(App.state, card, front, back);
      if (!next) { toast('La tarjeta necesita pregunta y respuesta (o llaves {{…}} en la pregunta).', 'error'); return; }
      App.commit(next, { render: false });
      done();
    };
    return h('form', { class: 'stack', onsubmit: saveCard },
      h('textarea', { class: 'input', rows: 2, value: front, 'aria-label': 'Pregunta', oninput: e => { front = e.target.value; } }),
      h('textarea', { class: 'input', rows: 2, value: back, 'aria-label': 'Respuesta', oninput: e => { back = e.target.value; } }),
      h('div', { class: 'row end' }, h('button', { class: 'btn ghost', type: 'button', onclick: done }, 'Cancelar'), h('button', { class: 'btn primary', type: 'submit' }, 'Guardar')));
  };

  const CARD_PAGE = 20;

  function cardList(subject, filter, limit = CARD_PAGE) {
    const today = App.today();
    const term = Pool.normalize(filter);
    const cards = App.state.cards.filter(c => c.subjectId === subject.id && (!term || Pool.normalize(`${c.front} ${c.back}`).includes(term)));
    // Only the list is redrawn, so the search, the page shown and the scroll stay where they were.
    const redraw = () => wrap.replaceWith(cardList(subject, filter, limit));
    const save = next => { App.commit(next, { render: false }); redraw(); };
    const remove = async card => {
      if (await confirmBox(`¿Borrar la tarjeta «${card.front.slice(0, 80)}»?`, 'Borrar', true)) save(Store.removeFrom(App.state, 'cards', card.id));
    };
    if (!cards.length) return h('p', { class: 'muted card-list-wrap' }, term ? 'Ninguna tarjeta coincide.' : 'Esta materia aún no tiene tarjetas.');
    const more = cards.length - limit;
    const showMore = () => wrap.replaceWith(cardList(subject, filter, limit + CARD_PAGE * 5));
    const wrap = h('div', { class: 'stack card-list-wrap' }, h('ul', { class: 'card-list' }, cards.slice(0, limit).map(card => {
      const status = card.paused ? ['paused', Srs.isLeech(card) ? `Pausada · fallada ${card.lapses} veces` : 'Pausada'] : Srs.isLeech(card) ? ['paused', `Sanguijuela · fallada ${card.lapses} veces`] : Srs.isLearned(card) ? ['learned', 'Aprendida'] : Srs.isNew(card) ? ['new', 'Nueva'] : card.due <= today ? ['due', 'Para hoy'] : ['later', `Vuelve el ${Ui.shortDate(card.due)}`];
      const row = h('li', { class: 'card-row' },
        h('div', { class: 'card-text' }, h('strong', null, card.front), h('span', null, card.back)),
        h('span', { class: `tag tag-${status[0]}` }, status[1]),
        h('div', { class: 'row' },
          h('button', { class: 'btn small ghost', onclick: () => row.replaceChildren(App.cardEditor(card, redraw)) }, 'Editar'),
          h('button', { class: 'btn small ghost', 'aria-pressed': String(!!card.paused), onclick: () => save(Store.togglePause(App.state, card.id)) }, card.paused ? 'Reanudar' : 'Pausar'),
          h('button', { class: 'btn small ghost danger-text', onclick: () => remove(card) }, 'Borrar')));
      return row;
    })), more > 0 ? h('button', { class: 'btn ghost wide', type: 'button', onclick: showMore }, `Mostrar ${Math.min(more, CARD_PAGE * 5)} más (quedan ${more})`) : null);
    return wrap;
  }

  function examImport(subject) {
    let text = '';
    const area = h('textarea', { class: 'input mono', rows: 10, placeholder: EXAM_TEMPLATE, 'aria-label': 'Texto del examen', oninput: e => { text = e.target.value; } });
    const addExam = source => {
      try {
        const parsed = Parser.parseExam(source);
        App.commit(Store.addExam(App.state, subject.id, parsed)[0]);
        toast(`Agregué «${parsed.title}» con ${plural(parsed.questions.length, 'pregunta', 'preguntas')}; cada una ya es una tarjeta.`);
      } catch (err) {
        toast(err.message, 'error');
      }
    };
    const fromFile = async e => {
      for (const file of e.target.files) {
        try { addExam(await Ui.readFile(file, 2 * 1024 * 1024)); } catch (err) { toast(err.message, 'error'); }
      }
    };
    return h('details', { class: 'panel' },
      h('summary', null, 'Agregar un examen'),
      h('div', { class: 'stack' },
        h('p', { class: 'muted small' }, 'Sube un archivo .md o pega el texto con este formato. La pauta va al final, después de «## Pauta».'),
        h('label', { class: 'btn ghost file-btn' }, 'Subir archivo .md', h('input', { type: 'file', accept: '.md,.txt,text/markdown,text/plain', multiple: true, class: 'sr-only', onchange: fromFile })),
        area,
        h('div', { class: 'row end' },
          h('button', { class: 'btn ghost', type: 'button', onclick: () => { area.value = EXAM_TEMPLATE; text = EXAM_TEMPLATE; area.focus(); } }, 'Usar la plantilla'),
          h('button', { class: 'btn primary', type: 'button', onclick: () => (text.trim() ? addExam(text) : toast('Pega el texto del examen primero.', 'error')) }, 'Agregar examen'))));
  }

  function placeLabel(subject) {
    const sem = App.state.semesters.find(s => s.id === subject.semesterId);
    const career = sem && App.state.careers.find(c => c.id === sem.careerId);
    return career ? `${career.name} · ${sem.name}` : 'Materias';
  }

  function semesterSelect(subject) {
    const { careers, semesters } = App.state;
    return h('select', { class: 'input', 'aria-label': 'Semestre', onchange: e => App.commit(Store.moveSubject(App.state, subject.id, e.target.value || null)) },
      h('option', { value: '' }, 'Sin semestre'),
      careers.map(c => h('optgroup', { label: c.name },
        semesters.filter(s => s.careerId === c.id).map(s => h('option', { value: s.id, selected: s.id === subject.semesterId }, s.name)))));
  }

  function detail(main, id) {
    const subject = App.subject(id);
    if (!subject) { Ui.put(main, h('p', null, 'Esa materia no existe. ', h('a', { href: '#materias', class: 'link' }, 'Volver'))); return; }
    const exams = App.state.exams.filter(e => e.subjectId === subject.id);
    let filter = '';
    const listBox = h('div', null, cardList(subject, filter));
    const rename = async () => {
      const input = document.getElementById('rename');
      const siblings = App.state.subjects.filter(s => s.id !== subject.id && s.semesterId === subject.semesterId).map(s => s.name);
      withFreshName(input.value, siblings, name => App.commit(Store.replaceIn(App.state, 'subjects', { ...subject, name })));
    };
    const removeSubject = async () => {
      const stats = subjectStats(App.state, subject, App.today());
      if (await confirmBox(`¿Borrar «${subject.name}» con ${plural(stats.cards, 'tarjeta', 'tarjetas')} y ${plural(stats.exams, 'examen', 'exámenes')}? No se puede deshacer si no tienes copia.`, 'Borrar materia', true)) {
        App.commit(Store.removeSubject(App.state, subject.id), { render: false });
        App.go('materias');
      }
    };
    Ui.put(main, 
      h('header', { class: 'page-head', style: { '--c': subject.color } },
        h('a', { href: '#materias', class: 'link small back-link' }, `← ${placeLabel(subject)}`),
        h('div', { class: 'subject-title' }, h('span', { class: 'subject-badge' }, Art.draw(Art.guessObject(subject, App.kindFor(subject.id)), { size: 34, stroke: 1.5 })), h('h1', null, subject.name)),
        h('div', { class: 'row wrap' },
          h('a', { href: `#repasar/${subject.id}`, class: 'btn primary' }, 'Repasar'),
          h('a', { href: `#juegos/${subject.id}`, class: 'btn ghost' }, 'Jugar'),
          h('a', { href: `#crono/guiada/${subject.id}`, class: 'btn ghost' }, 'Sesión guiada'))),
      App.canvasMaterial(subject),
      App.libraryPdfs(subject),
      App.careerPdfs(subject),
      App.localPdfs(subject),
      h('div', { class: 'grid-2' },
        h('section', { class: 'stack' }, h('div', { class: 'row between wrap' }, h('h2', null, 'Exámenes'),
          h('button', { class: 'btn small primary', type: 'button', onclick: () => App.generateExam([subject.id], null) }, 'Generar examen')),
          exams.length ? h('ul', { class: 'exam-list' }, exams.map(e => h('li', null, h('a', { href: `#examen/${e.id}`, class: 'link' }, e.title), ' ',
            h('span', { class: 'muted small' }, e.attempts.length ? `mejor: ${Math.max(...e.attempts.map(a => a.score))}/${e.questions.length}` : 'sin rendir')))) : h('p', { class: 'muted' }, 'Sin exámenes.'),
          examImport(subject)),
        h('div', { class: 'stack' }, cardForm(subject), Occlusion.editor(subject))),
      h('section', { class: 'stack' },
        h('div', { class: 'row between wrap' }, h('h2', null, 'Tarjetas'),
          h('input', { class: 'input', type: 'search', placeholder: 'Buscar…', 'aria-label': 'Buscar tarjetas', oninput: e => { filter = e.target.value; listBox.replaceChildren(cardList(subject, filter)); } })),
        listBox),
      h('details', { class: 'panel' }, h('summary', null, 'Editar materia'),
        h('div', { class: 'row wrap' },
          h('input', { id: 'rename', class: 'input grow', value: subject.name, maxlength: 200, 'aria-label': 'Nombre' }),
          h('input', { type: 'color', value: subject.color, 'aria-label': 'Color', onchange: e => App.commit(Store.replaceIn(App.state, 'subjects', { ...subject, color: e.target.value })) }),
          h('button', { class: 'btn ghost', onclick: rename }, 'Renombrar'),
          semesterSelect(subject),
          h('button', { class: 'btn danger', onclick: removeSubject }, 'Borrar materia')),
        iconPicker(subject)));
  }

  App.parts = { semesterBlock, editBox, addForm, subjectStats };
  App.views.materias = main => list(main);
  App.views.materia = (main, [id]) => detail(main, id);
})();
