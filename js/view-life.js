// Quality of life on screen: the daily check-in and advice on Hoy, the sleep and study table on Semana.
(function () {
  const { h, toast, plural } = Ui;
  const SLEEP_MAX = 12;
  const SLEEP_STEP = 0.5;
  const SLEEP_DEFAULT = 7;
  const MOOD = ['Muy mal', 'Mal', 'Normal', 'Bien', 'Muy bien'];
  const STRESS = ['Nada', 'Poco', 'Algo', 'Bastante', 'Mucho'];

  const isOn = () => App.state.settings.life !== false;
  const hours = n => `${String(n).replace('.', ',')} h`;

  /** Five buttons that work as one choice; tapping the chosen one again clears it. */
  function scale(label, words, value, onPick) {
    let current = value;
    const buttons = words.map((word, i) => h('button', { type: 'button', class: 'life-pick', 'aria-pressed': String(current === i + 1), title: word, onclick: () => pick(i + 1) },
      h('b', null, i + 1), h('small', null, word)));
    function pick(n) {
      current = current === n ? undefined : n;
      buttons.forEach((b, i) => b.setAttribute('aria-pressed', String(current === i + 1)));
      onPick(current);
    }
    return h('fieldset', { class: 'life-field' }, h('legend', null, label), h('div', { class: 'life-scale' }, buttons));
  }

  function checkinForm(today, old) {
    const draft = { sleep: SLEEP_DEFAULT, ...old };
    const sleepOut = h('output', { class: 'mono' }, hours(draft.sleep));
    const save = e => {
      e.preventDefault();
      App.commit(Store.setLife(App.state, today, draft));
      toast('Guardé cómo estás hoy.');
    };
    const setExercise = e => { draft.exercise = e.target.value === '' ? undefined : Number(e.target.value); };
    return h('form', { class: 'stack', onsubmit: save },
      h('div', { class: 'life-field' },
        h('label', { for: 'life-sleep', class: 'row between' }, h('span', null, 'Horas de sueño anoche'), sleepOut),
        h('input', { id: 'life-sleep', class: 'life-range', type: 'range', min: 0, max: SLEEP_MAX, step: SLEEP_STEP, value: draft.sleep,
          oninput: e => { draft.sleep = Number(e.target.value); sleepOut.textContent = hours(draft.sleep); } })),
      scale('Ánimo', MOOD, draft.mood, v => { draft.mood = v; }),
      scale('Estrés', STRESS, draft.stress, v => { draft.stress = v; }),
      h('div', { class: 'row wrap' },
        h('label', { class: 'stack tight grow' }, h('span', { class: 'small' }, 'Ejercicio (min)'),
          h('input', { class: 'input', type: 'number', min: 0, max: 600, inputmode: 'numeric', value: draft.exercise ?? '', oninput: setExercise })),
        h('label', { class: 'stack tight grow' }, h('span', { class: 'small' }, 'Nota (opcional)'),
          h('input', { class: 'input', maxlength: Life.NOTE_MAX, placeholder: 'Ej.: día de turno', value: draft.note || '', oninput: e => { draft.note = e.target.value; } }))),
      h('div', { class: 'row end' }, h('button', { class: 'btn primary', type: 'submit' }, 'Guardar')));
  }

  function summary(entry) {
    return [
      Number.isFinite(entry.sleep) ? `Dormiste ${hours(entry.sleep)}` : null,
      entry.mood ? `ánimo: ${MOOD[entry.mood - 1].toLowerCase()}` : null,
      entry.stress ? `estrés: ${STRESS[entry.stress - 1].toLowerCase()}` : null,
      entry.exercise ? `${entry.exercise} min de ejercicio` : null,
    ].filter(Boolean).join(' · ');
  }

  /** Hoy: the form until today is filled in, then a one-line summary that can be reopened. */
  App.lifeCheckin = today => {
    if (!isOn()) return null;
    const entry = App.state.life[today];
    const box = h('section', { class: 'panel stack life' });
    const showForm = () => box.replaceChildren(h('h2', null, '¿Cómo estás hoy?'),
      h('p', { class: 'muted small' }, 'Quince segundos. Con esto la app ajusta el día y, en Semana, te muestra cómo te afecta el sueño.'),
      checkinForm(today, entry));
    if (!entry) { showForm(); return box; }
    // Ui.put drops the null note; replaceChildren would print it as the text "null".
    Ui.put(box, h('div', { class: 'row between wrap' }, h('h2', null, 'Cómo estás hoy'), h('button', { class: 'btn small ghost', type: 'button', onclick: showForm }, 'Editar')),
      h('p', null, summary(entry)), entry.note ? h('p', { class: 'muted small' }, entry.note) : null);
    return box;
  };

  /** Hoy and the timer: past 23:00, a nudge to stop, since sleep is when study sticks. */
  App.lifeLate = () => (isOn() && Life.isLate()
    ? h('div', { class: 'notice life-advice life-late' }, h('strong', null, 'Ya es tarde'),
      h('p', null, 'Dormir es cuando se fija lo que estudiaste. Si te falta algo, haz un repaso corto y a la cama: mañana rindes más.'))
    : null);

  const BREATH_STEPS = ['Inhala', 'Sostén', 'Exhala', 'Sostén'];
  const BREATH_SECONDS = 4;

  /** Box breathing for the timer's rests: a circle that grows and shrinks, 4 s per step. */
  App.breathing = () => {
    const label = h('span', { class: 'breath-label' }, BREATH_STEPS[0]);
    const box = h('div', { class: 'breath', role: 'img', 'aria-label': 'Respiración en caja: inhala 4 segundos, sostén 4, exhala 4, sostén 4.' },
      h('div', { class: 'breath-circle', 'aria-hidden': 'true' }, label));
    let step = 0;
    const id = setInterval(() => {
      if (!box.isConnected) { clearInterval(id); return; }
      step = (step + 1) % BREATH_STEPS.length;
      label.textContent = BREATH_STEPS[step];
    }, BREATH_SECONDS * 1000);
    return h('section', { class: 'panel stack center' }, h('h3', null, 'Respira un minuto'), box,
      h('p', { class: 'muted small' }, 'Cuatro vueltas bajan el pulso y despejan la cabeza para el siguiente bloque.'));
  };

  /** Hoy: a notice when the check-in says today should be lighter. */
  App.lifeAdvice = today => {
    const tip = isOn() && Life.advice(App.state.life, today);
    if (!tip) return null;
    return h('div', { class: `notice life-advice life-${tip.kind}` }, h('strong', null, tip.title), h('p', null, tip.text),
      h('a', { href: '#repasar', class: 'link' }, 'Ir a Repasar'));
  };

  function weekRow(state, d, today) {
    const entry = state.life[d] || {};
    const cell = v => h('td', { class: 'mono' }, v || '–');
    return h('tr', { class: d === today ? 'today' : '' }, h('th', { scope: 'row' }, Ui.dayName(d).slice(0, 3)),
      cell(Number.isFinite(entry.sleep) ? hours(entry.sleep) : null), cell(entry.mood ? `${entry.mood}/5` : null), cell(entry.stress ? `${entry.stress}/5` : null),
      cell(`${(state.activity[d] && state.activity[d].minutes) || 0} min`));
  }

  const WHO_EXERCISE_MIN = 150; // weekly minutes of moderate activity the WHO recommends for adults

  function weekNumbers(state, today) {
    const sum = Life.weekSummary(state.life, Store.lastDays(today, 7));
    if (!sum) return null;
    const stat = (value, label, isLow) => h('li', { class: isLow ? 'is-low' : '' }, h('b', null, value), h('span', null, label));
    return h('ul', { class: 'life-stats' },
      stat(sum.sleep != null ? hours(sum.sleep) : '–', 'sueño promedio', sum.sleep != null && sum.sleep < Life.GOOD_SLEEP),
      stat(sum.mood != null ? `${String(sum.mood).replace('.', ',')}/5` : '–', 'ánimo promedio', false),
      stat(`${sum.exercise}/${WHO_EXERCISE_MIN}`, 'min de ejercicio (OMS)', sum.exercise < WHO_EXERCISE_MIN));
  }

  /** Semana: sleep, mood and minutes per day, and what sleep seems to do to your study. */
  App.lifeWeek = (state, today) => {
    if (!isOn()) return null;
    const insight = Life.sleepInsight(state.life, state.activity);
    const filled = Object.keys(state.life).length;
    return h('section', { class: 'panel stack' }, h('h2', null, 'Sueño y estudio'),
      weekNumbers(state, today),
      h('div', { class: 'table-scroll' }, h('table', { class: 'life-table' },
        h('thead', null, h('tr', null, ['Día', 'Sueño', 'Ánimo', 'Estrés', 'Estudio'].map(t => h('th', { scope: 'col' }, t)))),
        h('tbody', null, Store.lastDays(today, 7).map(d => weekRow(state, d, today))))),
      insight
        ? h('p', null, `Los días que dormiste ${Life.GOOD_SLEEP} h o más estudiaste ${insight.good} min en promedio; los otros, ${insight.short}. (${plural(insight.days, 'registro', 'registros')})`)
        : h('p', { class: 'muted small' }, `Con 7 registros de sueño, entre noches buenas y cortas, te muestro cómo cambia tu estudio. Llevas ${plural(filled, 'registro', 'registros')}.`));
  };
})();
