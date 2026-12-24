// "Exámenes": list with status and retakes; take an exam (multiple choice auto-graded, short answers self-graded).
(function () {
  const { h, toast, confirmBox, plural } = Ui;

  function status(exam, today) {
    if (!exam.attempts.length) return ['Sin rendir', 'new'];
    // Each attempt carries the number of questions it had: refreshed material can change how many the exam has now.
    const best = exam.attempts.reduce((top, a) => (a.score > top.score ? a : top));
    const score = `${best.score}/${best.total || exam.questions.length}`;
    const pending = exam.retakes.find(r => !r.done);
    if (pending && pending.due <= today) return ['Toca repetirlo', 'due'];
    if (pending) return [`Repetir el ${Ui.shortDate(pending.due)}`, 'later'];
    return exam.attempts.some(a => a.passed) ? [`Aprobado · mejor ${score}`, 'learned'] : [`Mejor ${score}`, 'later'];
  }

  const EXAM_SIZE = 20;
  const MIN_QUESTIONS = 4;
  const KEY_COLORS = 8; // styles.css colors .key-chip.key-0 … .key-7: a red, b yellow, c blue, d orange, e green, then more
  const ALT_RE = /(alternativa [a-z]\))/i;

  /** In the breakdown, an option letter written like in the options (uppercase «C»), in its own color, one color per letter. */
  const keyChip = key => h('span', { class: `opt-key key-chip key-${(key.toLowerCase().charCodeAt(0) - 97) % KEY_COLORS}` }, key);

  /** Step text with every «alternativa x)» with the letter in its color. */
  const withKeys = text => text.split(ALT_RE).map(part => (ALT_RE.test(part) ? ['alternativa ', keyChip(part.slice(-2, -1))] : part));

  /** Builds an exam from the subjects' exams and cards, saves it and opens it. `label` names a mix of subjects. */
  function generate(subjectIds, label, size = EXAM_SIZE) {
    const questions = Pool.generateQuestions(App.state, subjectIds, App.today(), size);
    if (questions.length < MIN_QUESTIONS) {
      toast('Faltan preguntas: agrega un examen con alternativas o al menos 4 tarjetas a la materia.', 'error');
      return;
    }
    const count = id => questions.filter(q => q.subjectId === id).length;
    const main = subjectIds.reduce((best, id) => (count(id) > count(best) ? id : best));
    const title = ['Examen generado', label, Ui.shortDate(App.today())].filter(Boolean).join(' · ');
    const [state, exam] = Store.addGeneratedExam(App.state, main, title, questions);
    App.commit(state, { render: false });
    App.go(`examen/${exam.id}`);
  }
  App.generateExam = generate;

  /** Generated exams pile up (one per click); this clears them in one go. Their misses already became cards. */
  function clearGenerated(exams) {
    const remove = async () => {
      if (!(await confirmBox(`¿Borrar ${plural(exams.length, 'examen generado', 'exámenes generados')} y sus intentos? Las tarjetas de lo que fallaste se quedan.`, 'Borrar', true))) return;
      const ids = new Set(exams.map(e => e.id));
      App.commit({ ...App.state, exams: App.state.exams.filter(e => !ids.has(e.id)) });
      toast(`Borré ${plural(exams.length, 'examen generado', 'exámenes generados')}.`);
    };
    return h('button', { class: 'link small', type: 'button', onclick: remove }, exams.length === 1 ? 'Borrar el examen generado' : `Borrar los ${exams.length} exámenes generados`);
  }

  const SIZES = [10, 20, 40, 60];

  /** Like a question bank: pick any mix of subjects and how many questions; none ticked means all of them. */
  function generator(subjects, generated) {
    const chosen = new Set();
    let size = EXAM_SIZE;
    const make = () => {
      const ids = chosen.size ? [...chosen] : subjects.map(s => s.id);
      const label = chosen.size === 1 ? null : chosen.size ? `${chosen.size} materias` : 'Todas';
      generate(ids, label, size);
    };
    return h('div', { class: 'panel stack' }, generated.length ? h('div', { class: 'row end' }, clearGenerated(generated)) : null,
      h('p', { class: 'small' }, h('strong', null, 'Examen a medida. '), 'Preguntas de alternativas con tus exámenes y tarjetas: primero lo que fallaste, después lo que toca repasar. Al final ves tu resultado por materia.'),
      h('details', null, h('summary', null, 'Elegir materias (sin marcar ninguna, entran todas)'),
        h('div', { class: 'pick-subjects' }, subjects.map(s => h('label', { class: 'row' },
          h('input', { type: 'checkbox', onchange: e => { if (e.target.checked) chosen.add(s.id); else chosen.delete(s.id); } }), s.name)))),
      h('div', { class: 'row wrap' },
        h('label', { class: 'row' }, 'Preguntas',
          h('select', { class: 'input narrow', 'aria-label': 'Cantidad de preguntas', onchange: e => { size = Number(e.target.value); } },
            SIZES.map(n => h('option', { value: n, selected: n === EXAM_SIZE }, n)))),
        h('button', { class: 'btn primary', type: 'button', onclick: make }, 'Generar examen')));
  }

  function list(main) {
    const today = App.today();
    const scoped = App.scope();
    const groups = scoped.subjects.map(s => [s, scoped.exams.filter(e => e.subjectId === s.id)]).filter(([, exams]) => exams.length);
    Ui.put(main, 
      h('header', { class: 'page-head' }, h('h1', null, 'Exámenes'),
        h('p', { class: 'lede' }, 'Al aprobar un examen por primera vez, la app te lo vuelve a pedir en una semana y en un mes: lo que se repasa espaciado se olvida menos.')),
      scoped.subjects.length ? generator(scoped.subjects, scoped.exams.filter(e => e.generated)) : null,
      groups.length ? null : h('p', { class: 'muted' }, 'No hay exámenes. Agrégalos desde una materia (subiendo un .md o pegando el texto).'),
      groups.map(([subject, exams]) => h('section', { class: 'stack' },
        h('h2', { class: 'accent-line', style: { '--c': subject.color } }, subject.name),
        h('ul', { class: 'exam-grid' }, exams.map(e => {
          const [label, cls] = status(e, today);
          return h('li', null, h('a', { href: `#examen/${e.id}`, class: 'exam-tile' },
            h('strong', null, e.title), h('span', { class: 'muted small' }, `${plural(e.questions.length, 'pregunta', 'preguntas')}${e.minutes ? ` · ${e.minutes} min` : ''}`),
            h('span', { class: `tag tag-${cls}` }, label)),
            h('a', { href: `#examen/${e.id}/resuelto`, class: 'link small solved-link' }, 'Ver resuelto'));
        })))));
  }

  function passes(exam, score) {
    const total = exam.questions.length;
    if (!exam.passMark) return score / total >= 0.6;
    return score / total >= exam.passMark.need / exam.passMark.total;
  }

  /** Counts down until time runs out or `isDone()` turns true; then it freezes showing the time used. */
  function countdown(minutes, isDone) {
    const clock = h('strong', { class: 'mono' }, Timer.format(minutes * 60000));
    const start = Date.now();
    const end = start + minutes * 60000;
    const id = setInterval(() => {
      if (!clock.isConnected) { clearInterval(id); return; }
      if (isDone()) { clearInterval(id); clock.textContent = `${Timer.format(Date.now() - start)} usados`; return; }
      const left = end - Date.now();
      clock.textContent = left > 0 ? Timer.format(left) : 'Tiempo';
      if (left <= 0) { clearInterval(id); clock.classList.add('late'); if (App.state.settings.sound) Ui.beep(3); }
    }, 500);
    return h('span', { class: 'countdown' }, 'Tiempo: ', clock);
  }

  function questionBlock(q, answers) {
    const name = `q${q.n}`;
    const body = q.options
      ? h('div', { class: 'options', role: 'radiogroup', 'aria-label': `Pregunta ${q.n}` }, q.options.map(o => h('label', { class: 'option' },
        h('input', { type: 'radio', name, value: o.key, onchange: () => { answers.set(q.n, o.key); } }), h('span', { class: 'opt-key' }, o.key), h('span', null, o.text))))
      : h('textarea', { class: 'input', rows: 3, 'aria-label': `Respuesta ${q.n}`, oninput: e => answers.set(q.n, e.target.value) });
    return h('li', { class: 'question', 'data-n': q.n }, h('p', { class: 'q-text' }, h('span', { class: 'q-n' }, q.n), q.text), body, h('div', { class: 'feedback', hidden: true }));
  }

  /** Photomath-like breakdown: numbered steps from what is asked to the answer, each one saying what it does. */
  function stepsList(steps) {
    return h('section', { class: 'solve-path' }, h('p', { class: 'answer-label' }, 'Desglose paso a paso'),
      h('ol', null, steps.map((st, i) => h('li', { class: 'solve-path-step' },
        h('span', { class: 'solve-path-n', 'aria-hidden': 'true' }, i + 1),
        h('div', { class: 'solve-path-body' }, h('p', { class: 'solve-path-label' }, st.label), h('p', null, withKeys(st.text)))))));
  }

  /** Marks the right option and the one picked, then explains: what you marked, the right answer in full, and why. */
  function optionFeedback(q, li, fb, chosen) {
    const ok = chosen === q.answer;
    li.querySelectorAll('.option').forEach(label => {
      const key = label.querySelector('input').value;
      const tag = key === q.answer ? 'Correcta' : key === chosen ? 'Tu respuesta' : null;
      if (!tag) return;
      label.classList.add(key === q.answer ? 'opt-right' : 'opt-wrong');
      label.append(h('span', { class: 'opt-tag' }, tag));
    });
    const right = q.options.find(o => o.key === q.answer) || { text: '' };
    const verdict = ok ? '✓ Correcta.' : chosen ? `✗ Marcaste la ${chosen.toUpperCase()}).` : '✗ La dejaste sin responder.';
    // Native replaceChildren would print a null child as the text "null", so the optional block is filtered out.
    fb.replaceChildren(...[
      h('p', { class: ok ? 'fb-verdict good-text' : 'fb-verdict danger-text' }, verdict),
      ok ? null : h('p', { class: 'fb-answer' }, h('span', { class: 'muted small' }, 'Respuesta correcta '), h('span', { class: 'opt-key' }, `${q.answer})`), ' ', right.text),
      q.explanation
        ? h('div', { class: 'fb-why' }, h('strong', null, 'Por qué'), h('p', null, q.explanation))
        : h('p', { class: 'muted small' }, 'Esta pregunta no trae explicación en la pauta.'),
      q.steps ? stepsList(q.steps) : null,
    ].filter(Boolean));
  }

  /** Score summary: right, wrong and blank, with links to each question to review. */
  function breakdown(exam, results, answers) {
    const blank = exam.questions.filter(q => q.options && !answers.get(q.n));
    const wrong = exam.questions.filter(q => results.get(q.n) === false && !blank.includes(q));
    const right = exam.questions.filter(q => results.get(q.n) === true);
    const jump = q => h('a', { class: 'q-jump', href: `#examen/${exam.id}`, onclick: e => { e.preventDefault(); document.querySelector(`[data-n="${q.n}"]`).scrollIntoView({ behavior: 'smooth', block: 'center' }); } }, q.n);
    const row = (label, qs, cls) => h('div', { class: `breakdown-row ${cls}` }, h('span', null, `${label}: ${qs.length}`), h('span', { class: 'row wrap' }, qs.map(jump)));
    return h('div', { class: 'breakdown' }, row('Correctas', right, 'is-right'), row('Incorrectas', wrong, 'is-wrong'), blank.length ? row('Sin responder', blank, 'is-blank') : null);
  }

  /** A generated exam that mixes subjects shows how you did in each, weakest first, like a question bank's report. */
  function bySubject(exam, answers) {
    const rows = Pool.scoreBySubject(exam.questions.filter(q => q.options), answers)
      .map(r => ({ ...r, subject: App.subject(r.subjectId) })).filter(r => r.subject);
    if (rows.length < 2) return null;
    rows.sort((a, b) => a.right / a.total - b.right / b.total);
    return h('ul', { class: 'hbars subject-scores' }, rows.map(r => h('li', { style: { '--c': r.subject.color, '--p': String(r.right / r.total) } },
      h('span', null, r.subject.name), h('span', { class: 'hbar' }), h('span', { class: 'mono' }, `${r.right}/${r.total}`))));
  }

  function grade(exam, form, answers, onScore) {
    const results = new Map();
    for (const q of exam.questions) {
      const li = form.querySelector(`[data-n="${q.n}"]`);
      const fb = li.querySelector('.feedback');
      fb.hidden = false;
      li.querySelectorAll('input, textarea').forEach(el => { el.disabled = true; });
      if (q.options) {
        const ok = answers.get(q.n) === q.answer;
        results.set(q.n, ok);
        li.classList.add(ok ? 'right' : 'wrong');
        optionFeedback(q, li, fb, answers.get(q.n));
      } else {
        results.set(q.n, null);
        const judge = ok => { results.set(q.n, ok); li.classList.toggle('right', ok); li.classList.toggle('wrong', !ok); onScore(results); };
        fb.replaceChildren(h('p', null, h('span', { class: 'muted small' }, 'Pauta: '), q.explanation || '(sin pauta)'), ...(q.steps ? [stepsList(q.steps)] : []),
          h('div', { class: 'row' }, h('span', { class: 'small' }, '¿Tu respuesta tenía lo esencial?'),
            h('button', { class: 'btn small ghost', type: 'button', onclick: () => judge(true) }, 'Sí'),
            h('button', { class: 'btn small ghost', type: 'button', onclick: () => judge(false) }, 'No')));
      }
    }
    onScore(results);
  }

  /** A generated exam can mix subjects: each miss goes back to the cards of its own subject. */
  function markMisses(state, exam, misses) {
    const subjectOf = q => (q.subjectId && App.subject(q.subjectId) ? q.subjectId : exam.subjectId);
    return [...new Set(misses.map(subjectOf))].reduce((s, id) => Store.markMissed(s, id, misses.filter(q => subjectOf(q) === id), App.today()), state);
  }

  function take(main, exam) {
    const subject = App.subject(exam.subjectId);
    const answers = new Map();
    const scoreBox = h('div', { class: 'score', hidden: true });
    const form = h('form', { class: 'stack', onsubmit: e => e.preventDefault() }, h('ol', { class: 'questions' }, exam.questions.map(q => questionBlock(q, answers))));
    const submit = h('button', { class: 'btn primary wide', type: 'button' }, 'Corregir');
    const marked = new Set(); // open answers are judged one by one, so each miss is counted once
    let isSaved = false;
    App.leaveGuard = () => (answers.size && !isSaved ? (submit.hidden ? '¿Salir sin guardar el resultado? Este intento no quedará en tu historial.' : '¿Salir del examen? Perderás las respuestas que marcaste.') : null);

    const renderScore = results => {
      const pending = [...results.values()].filter(v => v === null).length;
      const score = [...results.values()].filter(v => v === true).length;
      const wrong = exam.questions.filter(q => results.get(q.n) === false);
      const passed = passes(exam, score);
      const newMisses = wrong.filter(q => !marked.has(q.n));
      newMisses.forEach(q => marked.add(q.n));
      if (newMisses.length) App.commit(markMisses(App.state, exam, newMisses), { render: false });
      const save = () => {
        App.commit(Store.recordAttempt(App.state, exam.id, { score, total: exam.questions.length, passed }, App.today()), { render: false });
        toast(passed ? `Aprobado con ${score}/${exam.questions.length}. Lo repites en una semana.` : `${score}/${exam.questions.length}. Repasa lo que fallaste y vuelve a intentarlo.`);
        saveBtn.disabled = true;
        isSaved = true;
        saveBtn.textContent = 'Resultado guardado';
      };
      const saveBtn = h('button', { class: 'btn primary', type: 'button', disabled: pending > 0, onclick: save }, pending ? `Califica ${plural(pending, 'respuesta abierta', 'respuestas abiertas')}` : 'Guardar resultado');
      scoreBox.hidden = false;
      scoreBox.replaceChildren(
        h('p', { class: 'score-n' }, score, h('small', null, ` / ${exam.questions.length}`)),
        h('p', null, pending ? 'Falta calificar las respuestas abiertas.' : passed ? 'Aprobado.' : `No alcanza${exam.passMark ? ` (se aprueba con ${exam.passMark.need} de ${exam.passMark.total})` : ''}.`),
        breakdown(exam, results, answers),
        bySubject(exam, answers),
        h('div', { class: 'row wrap' }, saveBtn,
          h('button', { class: 'btn ghost', type: 'button', onclick: () => { App.leaveGuard = null; App.render(); window.scrollTo(0, 0); } }, 'Intentar de nuevo'),
          wrong.length ? h('a', { class: 'btn ghost', href: '#repasar' }, wrong.length === 1 ? 'La que fallaste vuelve hoy en Repasar' : `Las ${wrong.length} que fallaste vuelven hoy en Repasar`) : null));
    };
    submit.addEventListener('click', () => { submit.hidden = true; grade(exam, form, answers, renderScore); scoreBox.scrollIntoView({ behavior: 'smooth', block: 'center' }); });

    const remove = async () => { if (await confirmBox(`¿Borrar el examen «${exam.title}» y su historial?`, 'Borrar', true)) { App.leaveGuard = null; App.commit(Store.removeFrom(App.state, 'exams', exam.id), { render: false }); App.go('examenes'); } };

    Ui.put(main, 
      h('header', { class: 'page-head', style: { '--c': subject.color } },
        h('a', { href: `#materia/${subject.id}`, class: 'link small back-link' }, `← ${subject.name}`),
        h('h1', { class: 'accent-line' }, exam.title),
        h('p', { class: 'muted' }, [plural(exam.questions.length, 'pregunta', 'preguntas'), exam.passMark ? `se aprueba con ${exam.passMark.need} de ${exam.passMark.total}` : null].filter(Boolean).join(' · ')),
        h('div', { class: 'row wrap' }, exam.minutes ? countdown(exam.minutes, () => submit.hidden) : null,
          h('a', { class: 'btn small ghost', href: `#examen/${exam.id}/resuelto` }, 'Ver resuelto'),
          h('button', { class: 'btn small ghost danger-text', onclick: remove }, 'Borrar examen'))),
      exam.attempts.length ? h('p', { class: 'muted small' }, 'Intentos: ', exam.attempts.map(a => `${Ui.shortDate(a.date)} ${a.score}/${a.total}${a.passed ? ' ✓' : ''}`).join(' · ')) : null,
      h('p', { class: 'muted small' }, 'Responde sin mirar tus apuntes. Equivocarte aquí también te hace aprender.'),
      form, submit, scoreBox);
  }

  /** One question already solved: the right option marked and the explanation (or the rubric of an open question). */
  function solvedQuestion(q) {
    const option = o => h('div', { class: o.key === q.answer ? 'option opt-right' : 'option' },
      h('span', { class: 'opt-key' }, o.key), h('span', null, o.text), o.key === q.answer ? h('span', { class: 'opt-tag' }, 'Correcta') : null);
    const unmarked = q.options && !q.options.some(o => o.key === q.answer);
    return h('li', { class: 'question' },
      h('p', { class: 'q-text' }, h('span', { class: 'q-n' }, q.n), q.text),
      q.options ? h('div', { class: 'options' }, q.options.map(option)) : null,
      unmarked ? h('p', { class: 'muted small' }, 'La pauta no marca cuál es la correcta.') : null,
      q.steps ? stepsList(q.steps) : null,
      q.steps && q.options ? null : q.explanation
        ? Ui.answerCard(q.explanation, { label: q.options ? 'Por qué' : 'Pauta', kind: 'neutral' })
        : h('p', { class: 'muted small' }, q.options ? 'Esta pregunta no trae explicación en la pauta.' : 'Esta pregunta no trae pauta.'));
  }

  /** The exam with its answers in view, to study how it is solved without taking it. Saves no attempt. */
  function solved(main, exam) {
    const subject = App.subject(exam.subjectId);
    Ui.put(main,
      h('header', { class: 'page-head', style: { '--c': subject.color } },
        h('a', { href: `#examen/${exam.id}`, class: 'link small back-link' }, '← Rendirlo'),
        h('h1', { class: 'accent-line' }, exam.title),
        h('p', { class: 'muted' }, `Resuelto · ${plural(exam.questions.length, 'pregunta', 'preguntas')}. Míralo para aprender cómo se responde; no cuenta como intento.`)),
      h('ol', { class: 'questions' }, exam.questions.map(solvedQuestion)),
      h('a', { class: 'btn primary wide', href: `#examen/${exam.id}` }, 'Ahora rendirlo'));
  }

  App.views.examenes = main => list(main);
  App.views.examen = (main, [id, mode]) => {
    const exam = App.state.exams.find(e => e.id === id);
    if (!exam) { Ui.put(main, h('p', null, 'Ese examen no existe. ', h('a', { href: '#examenes', class: 'link' }, 'Volver'))); return; }
    if (mode === 'resuelto') solved(main, exam); else take(main, exam);
  };
})();
