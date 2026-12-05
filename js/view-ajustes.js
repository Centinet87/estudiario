// "Ajustes": durations, daily limits, sound, backup export/import, example data and full reset.
(function () {
  const { h, toast, confirmBox, plural } = Ui;

  function numberField(label, value, min, max, onchange, help) {
    const id = `f-${Math.random().toString(36).slice(2, 8)}`;
    let saved = value; // the page is not re-rendered on save, so a bad entry goes back to the last saved value
    return h('div', { class: 'field' },
      h('label', { for: id }, label),
      h('input', { id, class: 'input narrow', type: 'number', min, max, value, onchange: e => {
        const v = Number(e.target.value);
        if (e.target.value === '' || !Number.isInteger(v) || v < min || v > max) { toast(`${label}: usa un número entero entre ${min} y ${max}.`, 'error'); e.target.value = saved; return; }
        saved = v;
        onchange(v);
      } }),
      help ? h('span', { class: 'muted small' }, help) : null);
  }

  function settingsForm(state) {
    const s = state.settings;
    const set = patch => App.commit({ ...App.state, settings: { ...App.state.settings, ...patch } }, { render: false });
    const group = (key, field) => v => set({ [key]: { ...App.state.settings[key], [field]: v } });
    return h('section', { class: 'panel stack' }, h('h2', null, 'Rutina'),
      h('div', { class: 'fields' },
        numberField('Tarjetas nuevas por día', s.newPerDay, 0, 200, v => set({ newPerDay: v }), 'Más de 10 al día suele terminar en montañas de repasos.'),
        numberField('Meta semanal (min)', s.weeklyGoal, 0, 10000, v => set({ weeklyGoal: v }))),
      h('h3', null, 'Sesión guiada (min)'),
      h('div', { class: 'fields' },
        numberField('Tarjetas', s.session.cards, 1, 180, group('session', 'cards')), numberField('Calentamiento', s.session.warmup, 1, 180, group('session', 'warmup')),
        numberField('Tema nuevo', s.session.learn, 1, 180, group('session', 'learn')), numberField('Cierre', s.session.close, 1, 180, group('session', 'close'))),
      h('h3', null, 'Domingo (min)'),
      h('div', { class: 'fields' },
        numberField('Quiz mixto', s.sunday.quiz, 1, 180, group('sunday', 'quiz')), numberField('Aplicación', s.sunday.apply, 1, 180, group('sunday', 'apply')), numberField('Planificar', s.sunday.plan, 1, 180, group('sunday', 'plan'))),
      h('h3', null, 'Pomodoro (min)'),
      h('div', { class: 'fields' },
        numberField('Trabajo', s.pomodoro.work, 1, 180, group('pomodoro', 'work')), numberField('Pausa', s.pomodoro.rest, 1, 180, group('pomodoro', 'rest')),
        numberField('Pausa larga', s.pomodoro.longRest, 1, 180, group('pomodoro', 'longRest')), numberField('Bloques antes de la larga', s.pomodoro.every, 1, 12, group('pomodoro', 'every'))),
      h('h3', null, 'Sesión sin fin (min)'),
      h('div', { class: 'fields' },
        numberField('Bloque de estudio', s.endless.work, 5, 180, group('endless', 'work')), numberField('Descanso', s.endless.rest, 1, 60, group('endless', 'rest')),
        numberField('Descanso largo', s.endless.longRest, 5, 180, group('endless', 'longRest')), numberField('Bloques antes del largo', s.endless.every, 1, 12, group('endless', 'every'))),
      h('label', { class: 'row' }, h('input', { type: 'checkbox', checked: s.sound, onchange: e => set({ sound: e.target.checked }) }), 'Sonido al terminar cada fase'));
  }

  /** Daily reminder: saved everywhere, scheduled only where the device can (the APK). */
  function reminderPanel(state) {
    const r = state.settings.reminder;
    const canSchedule = Reminder.isAvailable();
    const save = async patch => {
      const next = { ...App.state.settings.reminder, ...patch };
      try {
        await Reminder.apply(next);
      } catch (err) {
        toast(`No pude programar el recordatorio: ${err.message}.`, 'error');
        App.render(); // back to the saved values
        return;
      }
      App.commit({ ...App.state, settings: { ...App.state.settings, reminder: next } }, { render: false });
      toast(next.on ? `Te avisaré todos los días a las ${next.time}.` : 'Recordatorio apagado.');
    };
    return h('section', { class: 'panel stack' }, h('h2', null, 'Recordatorio diario'),
      h('label', { class: 'row' }, h('input', { type: 'checkbox', checked: r.on, disabled: !canSchedule, onchange: e => save({ on: e.target.checked }) }), 'Avisarme para repasar'),
      h('div', { class: 'field' }, h('label', { for: 'reminder-time' }, 'Hora'),
        h('input', { id: 'reminder-time', class: 'input narrow', type: 'time', value: r.time, disabled: !canSchedule, onchange: e => { if (e.target.value) save({ time: e.target.value }); } })),
      canSchedule ? null : h('p', { class: 'muted small' }, 'Funciona en la app de Android. En el navegador y en el computador la página no puede avisarte estando cerrada.'));
  }

  /** Anki's leech action: after 8 fails, pause the card or only mark it. */
  function leechPanel(state) {
    const save = value => {
      App.commit({ ...App.state, settings: { ...App.state.settings, leechAction: value } }, { render: false });
      toast(value === 'pause' ? 'Las sanguijuelas se pausarán solas.' : 'Las sanguijuelas solo quedarán marcadas.');
    };
    return h('section', { class: 'panel stack' }, h('h2', null, 'Tarjetas sanguijuela'),
      h('p', { class: 'muted small' }, `Una tarjeta que fallas ${Srs.LEECH_LAPSES} veces te quita tiempo sin que la aprendas. Conviene reescribirla o dividirla.`),
      h('div', { class: 'field' }, h('label', { for: 'leech-action' }, 'Cuando una tarjeta llega a eso'),
        h('select', { id: 'leech-action', class: 'input narrow', onchange: e => save(e.target.value) },
          h('option', { value: 'pause', selected: state.settings.leechAction === 'pause' }, 'Pausarla'),
          h('option', { value: 'mark', selected: state.settings.leechAction === 'mark' }, 'Solo marcarla'))));
  }

  function backup(state) {
    const exportData = () => {
      const next = { ...App.state, lastBackup: App.today() };
      Ui.download(`estudio-copia-${App.today()}.json`, JSON.stringify(next, null, 1));
      App.commit(next);
      toast('Copia descargada. Guárdala en tu nube o en un pendrive.');
    };
    const importData = async e => {
      const file = e.target.files[0];
      if (!file) return;
      try {
        const clean = Store.validate(JSON.parse(await Ui.readFile(file)));
        const ok = await confirmBox(`La copia trae ${plural(clean.subjects.length, 'materia', 'materias')} y ${plural(clean.cards.length, 'tarjeta', 'tarjetas')}. Reemplazará TODO lo que tienes ahora. ¿Seguir?`, 'Reemplazar', true);
        if (ok) { App.commit(clean); toast('Copia cargada.'); }
      } catch (err) {
        toast(err instanceof SyntaxError ? 'Ese archivo no es JSON válido.' : err.message, 'error');
      }
      e.target.value = '';
    };
    return h('section', { class: 'panel stack' }, h('h2', null, 'Copia de seguridad'),
      h('p', { class: 'muted' }, Cloud.user
        ? 'Tu cuenta guarda la versión más reciente. Una copia exportada te sirve además para volver a un punto anterior.'
        : 'Sin iniciar sesión, todo se guarda solo en este navegador. Si borras los datos de navegación o cambias de computador, lo pierdes. Exporta una copia cada semana.',
        state.lastBackup ? ` Última copia: ${Ui.shortDate(state.lastBackup)}.` : ' Aún no has hecho ninguna.'),
      h('div', { class: 'row wrap' },
        h('button', { class: 'btn primary', onclick: exportData }, 'Exportar copia (.json)'),
        h('label', { class: 'btn ghost file-btn' }, 'Importar copia', h('input', { type: 'file', accept: '.json,application/json', class: 'sr-only', onchange: importData }))));
  }

  function lifePanel(state) {
    const days = Object.keys(state.life).length;
    const toggle = e => App.commit({ ...App.state, settings: { ...App.state.settings, life: e.target.checked } }, { render: false });
    const wipe = async () => {
      if (!(await confirmBox(`¿Borrar tus ${days} registros de bienestar? No se puede deshacer.`, 'Borrar registros', true))) return;
      App.commit(Store.clearLife(App.state));
    };
    return h('section', { class: 'panel stack' }, h('h2', null, 'Bienestar'),
      h('p', { class: 'muted small' }, 'Sueño, ánimo, estrés y ejercicio de cada día. Se guardan con el resto de tus datos y solo tú los ves.'),
      h('label', { class: 'row' }, h('input', { type: 'checkbox', checked: state.settings.life !== false, onchange: toggle }), 'Preguntar cómo estoy en Hoy'),
      days ? h('div', { class: 'row' }, h('button', { class: 'btn small ghost danger-text', type: 'button', onclick: wipe }, `Borrar ${days === 1 ? 'el registro' : `los ${days} registros`}`)) : null);
  }

  function danger() {
    const reset = async () => {
      if (!(await confirmBox('¿Borrar todas las materias, tarjetas, exámenes y estadísticas de este navegador? Sin una copia exportada no se puede recuperar.', 'Borrar todo', true))) return;
      App.setTimer(null);
      App.commit(Store.emptyState(), { render: false });
      App.go('hoy');
    };
    return h('section', { class: 'panel stack' }, h('h2', null, 'Datos'),
      h('div', { class: 'row wrap' },
        window.SEMILLA ? h('button', { class: 'btn ghost', onclick: () => App.loadSeed() }, `Agregar el ejemplo: ${window.SEMILLA.name}`) : null,
        h('button', { class: 'btn danger', onclick: reset }, 'Borrar todo')));
  }

  function canvasPanel() {
    const c = App.canvas;
    const when = c ? new Date(c.syncedAt).toLocaleString('es-CL', { dateStyle: 'medium', timeStyle: 'short' }) : null;
    return h('section', { class: 'panel stack' }, h('h2', null, 'Canvas'),
      h('p', null, c
        ? `Última sincronización: ${when.replace(/\.$/, '')}. ${Ui.plural(c.courses.length, 'curso', 'cursos')} y ${Ui.plural(c.tasks.filter(t => !t.done).length, 'tarea pendiente', 'tareas pendientes')}.`
        : 'Todavía no sincronizas con Canvas.'),
      h('p', { class: 'muted small' }, 'Para traer tus cursos y tareas, abre una terminal en la carpeta app-estudio, corre este comando y recarga la app. Usa el token guardado en .mcp-universidades.env; la app nunca lo ve.'),
      h('code', { class: 'input mono' }, 'node tools/sync-canvas.js'));
  }

  const STATUS = { off: '', syncing: 'Sincronizando…', saving: 'Guardando en tu cuenta…', ok: 'Al día', error: 'Error' };

  /** Runs a sign-in/out action and shows its error, if any. */
  const attempt = action => async () => {
    try { await action(); } catch (err) { toast(err.message, 'error'); }
  };

  /** Google account: same progress on the web and the Android app. */
  App.cloudPanel = () => h('section', { class: 'panel stack', id: 'cloud-panel' }, h('h2', null, 'Cuenta y sincronización'), ...cloudBody());

  function cloudBody() {
    if (!Cloud.available) return [h('p', { class: 'muted' }, 'La sincronización no está disponible en esta copia de la app.')];
    if (!Cloud.user) {
      return [h('p', null, 'Inicia sesión con Google para tener tus materias, tarjetas y juegos iguales en el celular y en el computador.'),
        h('div', { class: 'row wrap' }, h('button', { class: 'btn primary', onclick: attempt(Cloud.signIn) }, 'Iniciar sesión con Google'))];
    }
    const when = Cloud.lastSyncedAt ? new Date(Cloud.lastSyncedAt).toLocaleString('es-CL', { dateStyle: 'medium', timeStyle: 'short' }) : 'todavía no';
    return [h('p', null, `Conectado como ${Cloud.user.email || Cloud.user.displayName || 'tu cuenta de Google'}.`),
      h('p', { class: Cloud.status === 'error' ? 'danger-text' : 'muted small', role: 'status' },
        Cloud.status === 'error' ? Cloud.error : `${STATUS[Cloud.status]} · Última sincronización: ${when}.`),
      h('div', { class: 'row wrap' },
        h('button', { class: 'btn ghost', onclick: attempt(Cloud.syncNow) }, 'Sincronizar ahora'),
        h('button', { class: 'btn ghost', onclick: attempt(Cloud.signOut) }, 'Cerrar sesión')),
      h('p', { class: 'muted small' }, 'Los PDF que cargas desde tu equipo se quedan en cada dispositivo.')];
  }

  App.views.ajustes = main => {
    Ui.put(main, h('header', { class: 'page-head' }, h('h1', null, 'Ajustes')), App.cloudPanel(), backup(App.state), canvasPanel(), reminderPanel(App.state), leechPanel(App.state), settingsForm(App.state), lifePanel(App.state), danger(),
      h('p', { class: 'muted small' }, 'La rutina se basa en práctica de recuperación y repaso espaciado (Dunlosky et al., 2013; Karpicke y Roediger, 2008; Cepeda et al., 2006).'));
  };
})();
