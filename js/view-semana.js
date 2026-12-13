// "Semana": last 7 days chart, minutes per subject, card statistics and forecast, planner for the next 7 days and the Sunday mixed quiz.
(function () {
  const { h, toast, plural } = Ui;
  const QUIZ_SIZE = 15;

  function chart(state, today) {
    const days = Store.lastDays(today, 7);
    const values = days.map(d => (state.activity[d] && state.activity[d].minutes) || 0);
    const max = Math.max(60, ...values);
    return h('section', { class: 'panel' },
      h('h2', null, 'Últimos 7 días'),
      h('div', { class: 'chart', role: 'img', 'aria-label': days.map((d, i) => `${Ui.dayName(d)}: ${values[i]} min`).join(', ') },
        days.map((d, i) => h('div', { class: `col ${d === today ? 'today' : ''}` },
          h('span', { class: 'col-value mono' }, values[i] || ''),
          h('span', { class: 'col-bar', style: { '--p': String(values[i] / max) } }),
          h('span', { class: 'col-label' }, Ui.dayName(d).slice(0, 2))))),
      // An all-zero chart looks broken; say why it is empty and where the minutes come from.
      values.some(Boolean) ? null : h('p', { class: 'muted small' }, 'Aún no hay minutos esta semana. Se suman solos cuando estudias con el ',
        h('a', { href: '#crono', class: 'link' }, 'cronómetro'), '.'));
  }

  const HEAT_WEEKS = 18;

  /** Months of study at a glance, one square per day, darker the more you studied. */
  function heatmap(state, today) {
    const grid = Store.activityGrid(state.activity, today, HEAT_WEEKS);
    const active = grid.filter(d => d.level).length;
    const label = d => `${Ui.dayName(d.day)} ${Ui.shortDate(d.day)}: ${d.minutes} min, ${plural(d.reviews, 'repaso', 'repasos')}`;
    return h('section', { class: 'panel' },
      h('div', { class: 'row between wrap' }, h('h2', null, 'Tus últimos meses'), h('p', { class: 'muted small' }, `${plural(active, 'día', 'días')} con estudio`)),
      h('div', { class: 'heatmap', role: 'img', 'aria-label': `${plural(active, 'día', 'días')} con estudio en las últimas ${HEAT_WEEKS} semanas` },
        grid.map(d => h('span', { class: `heat heat-${d.level} ${d.day === today ? 'today' : ''}`, title: label(d) }))),
      h('p', { class: 'heat-legend muted small', 'aria-hidden': 'true' }, 'Menos', [0, 1, 2, 3, 4].map(n => h('span', { class: `heat heat-${n}` })), 'Más'));
  }

  function bySubject(state, today) {
    const totals = new Map();
    for (const d of Store.lastDays(today, 7)) {
      for (const [id, m] of Object.entries((state.activity[d] || {}).bySubject || {})) totals.set(id, (totals.get(id) || 0) + m);
    }
    const rows = [...totals].map(([id, m]) => [App.subject(id), m]).filter(([s]) => s).sort((a, b) => b[1] - a[1]);
    const max = Math.max(1, ...rows.map(r => r[1]));
    return h('section', { class: 'panel' }, h('h2', null, 'Minutos por materia'),
      rows.length ? h('ul', { class: 'hbars' }, rows.map(([s, m]) => h('li', { style: { '--c': s.color, '--p': String(m / max) } },
        h('span', null, s.name), h('span', { class: 'hbar' }), h('span', { class: 'mono' }, `${m}`))))
        : h('p', { class: 'muted' }, 'Los minutos del cronómetro con materia elegida aparecen aquí.'));
  }

  const RETENTION_DAYS = 30;
  const FORECAST_DAYS = 7;
  const LOW_RETENTION = 0.8;
  const percent = ratio => `${Math.round(ratio * 100)} %`;

  function retentionHint(rate) {
    if (rate === null) return 'Se calcula con tus repasos desde hoy.';
    if (rate < LOW_RETENTION) return 'Bajo el 80 %: estás olvidando más de la cuenta. Agrega menos tarjetas nuevas o divide las que fallas.';
    return 'Entre 80 y 90 % es lo sano: recuerdas casi todo sin repasar de más.';
  }

  /** Retention, the coming week's reviews and card maturity, as in Anki's statistics. */
  function cardStats(state, today) {
    const retention = Stats.retention(state.activity, today, RETENTION_DAYS);
    const due = Stats.forecast(state.cards, today, FORECAST_DAYS);
    const maturity = Stats.maturity(state.cards);
    const paused = state.cards.filter(c => c.paused).length;
    const dailyLoad = Math.round(due.reduce((a, b) => a + b, 0) / FORECAST_DAYS);
    const max = Math.max(1, ...due);
    const days = Array.from({ length: FORECAST_DAYS }, (_, i) => Srs.addDays(today, i));
    const hint = retentionHint(retention.rate);
    return h('section', { class: 'panel stack' },
      h('h2', null, 'Tus tarjetas'),
      h('div', { class: 'row wrap stats-row' },
        h('div', { class: 'stat' }, h('strong', { class: 'stat-n' }, retention.rate === null ? '—' : percent(retention.rate)), h('span', { class: 'muted small' }, `aciertos en repasos (${RETENTION_DAYS} días)`)),
        h('div', { class: 'stat' }, h('strong', { class: 'stat-n' }, maturity.mature), h('span', { class: 'muted small' }, 'maduras (vuelven en 21+ días)')),
        h('div', { class: 'stat' }, h('strong', { class: 'stat-n' }, maturity.learning), h('span', { class: 'muted small' }, 'en aprendizaje')),
        h('div', { class: 'stat' }, h('strong', { class: 'stat-n' }, maturity.fresh), h('span', { class: 'muted small' }, 'sin ver')),
        paused ? h('div', { class: 'stat' }, h('strong', { class: 'stat-n' }, paused), h('span', { class: 'muted small' }, 'pausadas')) : null),
      h('p', { class: 'muted small' }, hint),
      h('h3', null, 'Repasos de los próximos 7 días'),
      h('p', { class: 'muted small' }, `Mañana: ${plural(due[1], 'tarjeta', 'tarjetas')} · carga promedio: ${plural(dailyLoad, 'tarjeta', 'tarjetas')} al día.`),
      h('div', { class: 'chart', role: 'img', 'aria-label': days.map((d, i) => `${Ui.dayName(d)}: ${due[i]} tarjetas`).join(', ') },
        days.map((d, i) => h('div', { class: `col ${i === 0 ? 'today' : ''}` },
          h('span', { class: 'col-value mono' }, due[i] || ''),
          h('span', { class: 'col-bar', style: { '--p': String(due[i] / max) } }),
          h('span', { class: 'col-label' }, Ui.dayName(d).slice(0, 2))))),
      subjectTable(state));
  }

  /** Per subject: cards, how many are mature, total fails and leeches, worst first. */
  function subjectTable(state) {
    const rows = state.subjects.map(subject => {
      const cards = state.cards.filter(c => c.subjectId === subject.id);
      return { subject, total: cards.length, mature: Stats.maturity(cards).mature, fails: cards.reduce((n, c) => n + (c.lapses || 0), 0), leeches: cards.filter(Srs.isLeech).length };
    }).filter(row => row.total > 0 && row.fails + row.mature > 0).sort((a, b) => b.fails - a.fails);
    if (!rows.length) return null;
    return h('details', null, h('summary', null, 'Por materia'),
      h('table', { class: 'stats-table' },
        h('thead', null, h('tr', null, ['Materia', 'Tarjetas', 'Maduras', 'Fallos', 'Pausadas por fallar'].map(t => h('th', { scope: 'col' }, t)))),
        h('tbody', null, rows.map(row => h('tr', null,
          h('th', { scope: 'row' }, h('a', { href: `#materia/${row.subject.id}`, class: 'link' }, row.subject.name)),
          h('td', null, row.total), h('td', null, percent(row.mature / row.total)), h('td', null, row.fails), h('td', null, row.leeches || ''))))));
  }

  // What you typed for a day and did not add yet; ticking another day's task re-renders the planner.
  const drafts = new Map();

  function planner(state, today) {
    const days = Array.from({ length: 7 }, (_, i) => Srs.addDays(today, i));
    const setDay = (day, tasks) => App.commit({ ...App.state, plan: { ...App.state.plan, [day]: tasks } });
    return h('section', { class: 'stack' }, h('h2', null, 'Plan de los próximos 7 días'),
      h('div', { class: 'planner' }, days.map(day => {
        const tasks = App.state.plan[day] || [];
        const draft = drafts.get(day) || { text: '', subjectId: null };
        const keep = change => drafts.set(day, { ...(drafts.get(day) || draft), ...change });
        const add = e => {
          e.preventDefault();
          const { text, subjectId } = drafts.get(day) || draft;
          if (!text.trim()) return;
          drafts.delete(day);
          setDay(day, [...tasks, { id: Store.uid(), text: text.trim().slice(0, 500), subjectId, done: false }]);
        };
        return h('div', { class: `day ${day === today ? 'today' : ''}` },
          h('h3', null, Ui.dayName(day), h('span', { class: 'muted small' }, ` ${Ui.shortDate(day)}`)),
          h('ul', { class: 'checks' }, tasks.map(task => h('li', null,
            h('label', { class: task.done ? 'done' : '' }, h('input', { type: 'checkbox', checked: task.done, onchange: () => setDay(day, tasks.map(other => (other.id === task.id ? { ...other, done: !other.done } : other))) }), ' ', task.text),
            h('button', { class: 'icon-btn', 'aria-label': `Quitar ${task.text}`, onclick: () => setDay(day, tasks.filter(other => other.id !== task.id)) }, '×')))),
          h('form', { class: 'stack tight', onsubmit: add },
            h('input', { class: 'input', placeholder: 'Tema o tarea', maxlength: 500, value: draft.text, 'aria-label': `Tarea para el ${Ui.dayName(day)}`, oninput: e => keep({ text: e.target.value }) }),
            Ui.subjectSelect(state.subjects, draft.subjectId, v => keep({ subjectId: v }), 'Sin materia'),
            h('div', { class: 'row end' }, h('button', { class: 'btn small ghost', type: 'submit' }, 'Agregar'))));
      })));
  }

  function quiz(main) {
    const items = Pool.weeklyQuiz(App.scope(), App.today(), QUIZ_SIZE);
    const box = h('div', { class: 'review' });
    Ui.put(main, h('header', { class: 'page-head' }, h('a', { href: '#semana', class: 'link small back-link' }, '← Semana'), h('h1', null, 'Quiz mixto'),
      h('p', { class: 'lede' }, 'Mezcla materias a propósito: alternar temas cuesta más, y por eso se recuerda mejor.')), box);
    if (items.length < 3) { Ui.put(box, h('p', { class: 'muted' }, 'Necesitas al menos 3 tarjetas o preguntas de examen para armar el quiz.')); return; }
    let index = 0;
    let right = 0;
    const step = () => {
      if (index === items.length) {
        box.replaceChildren(h('div', { class: 'empty' }, h('p', { class: 'score-n' }, right, h('small', null, ` / ${items.length}`)),
          h('p', null, 'Lo que fallaste vale la pena convertirlo en tarjeta o repasarlo hoy.'), h('a', { href: '#semana', class: 'btn primary' }, 'Volver a la semana')));
        App.onKey = null;
        return;
      }
      const item = items[index];
      const attempt = h('textarea', { class: 'input', rows: 2, placeholder: 'Tu respuesta', 'aria-label': 'Tu respuesta' });
      const after = h('div', { class: 'grades' }, h('button', { class: 'btn primary wide', onclick: () => reveal() }, 'Mostrar'));
      const next = ok => { if (ok) right++; index++; step(); };
      const reveal = () => {
        after.replaceChildren(Ui.answerCard(item.answer),
          h('button', { class: 'btn grade grade-again', onclick: () => next(false) }, h('span', { class: 'kbd' }, '1'), 'No la sabía'),
          h('button', { class: 'btn grade grade-good', onclick: () => next(true) }, h('span', { class: 'kbd' }, '2'), 'La sabía'));
        App.onKey = e => { if (e.key === '1') next(false); if (e.key === '2') next(true); };
      };
      App.onKey = e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); reveal(); } };
      box.replaceChildren(h('p', { class: 'muted small' }, `${index + 1} de ${items.length} · ${plural(right, 'correcta', 'correctas')}`),
        h('article', { class: 'flash' }, Ui.subjectChip(App.subject(item.subjectId)), h('p', { class: 'front' }, item.prompt), attempt), after);
      // On a phone the keyboard would cover the question; there you tap the box to write.
      if (!window.matchMedia('(pointer: coarse)').matches) attempt.focus();
    };
    step();
  }

  const NOTES_PAGE = 10;

  /** The guided sessions ask you to write from memory; this is where you read it back, newest first. */
  function notesPanel(state) {
    if (!state.notes.length) return null;
    const box = h('div', { class: 'stack' });
    const fill = (limit = NOTES_PAGE) => {
      const notes = [...App.scope().notes].reverse();
      const remove = async note => {
        if (!(await Ui.confirmBox('¿Borrar el apunte del ' + Ui.shortDate(note.date) + '?', 'Borrar', true))) return;
        App.commit(Store.removeFrom(App.state, 'notes', note.id), { render: false });
        fill(limit);
      };
      const more = notes.length - limit;
      box.replaceChildren(
        h('p', { class: 'muted small' }, plural(notes.length, 'apunte', 'apuntes')),
        h('ul', { class: 'notes' }, notes.slice(0, limit).map(note => h('li', null,
          h('div', { class: 'row between wrap' },
            h('span', { class: 'muted small' }, `${Ui.shortDate(note.date)} · ${note.kind}`),
            Ui.subjectChip(App.subject(note.subjectId)),
            h('button', { class: 'icon-btn', 'aria-label': `Borrar el apunte del ${Ui.shortDate(note.date)}`, onclick: () => remove(note) }, '×')),
          h('p', null, note.text)))),
        more > 0 ? h('button', { class: 'btn ghost wide', type: 'button', onclick: () => fill(limit + NOTES_PAGE * 2) }, `Mostrar ${Math.min(more, NOTES_PAGE * 2)} más (quedan ${more})`) : null);
    };
    fill();
    return h('details', { class: 'panel' }, h('summary', null, 'Tus apuntes de las sesiones'), box);
  }

  App.views.semana = (main, [sub]) => {
    if (sub === 'quiz') { quiz(main); return; }
    const state = App.scope();
    const today = App.today();
    const minutes = Store.weekMinutes(state.activity, today);
    Ui.put(main, 
      h('header', { class: 'page-head row between wrap' },
        h('div', null, h('h1', null, 'Semana'), h('p', { class: 'lede' }, `${minutes} de ${state.settings.weeklyGoal} minutos de tu meta.`)),
        h('a', { href: '#semana/quiz', class: 'btn primary' }, 'Hacer el quiz mixto')),
      h('div', { class: 'grid-2' }, chart(state, today), bySubject(state, today)),
      cardStats(state, today),
      heatmap(state, today),
      App.lifeWeek(App.state, today),
      planner(state, today),
      notesPanel(state));
    if (!state.subjects.length) toast('Crea una materia para planificar por tema.');
  };
})();
