// "Descargar carreras": the careers published in the carreras/ folder on GitHub, each with its version, to add or update.
(function () {
  const { h, plural, toast } = Ui;

  const LABELS = { nueva: 'Bajar', actualizar: 'Actualizar', 'al-dia': 'Instalada' };

  function statusTag(st, entry) {
    if (st.kind === 'al-dia') return h('span', { class: 'tag tag-learned' }, `Instalada · v${entry.version}`);
    if (st.kind === 'actualizar') return h('span', { class: 'tag tag-due' }, st.installed ? `Tienes v${st.installed} · hay v${entry.version}` : `Ya está la malla · bajar material v${entry.version}`);
    return h('span', { class: 'tag tag-new' }, `Nueva · v${entry.version}`);
  }

  /** Downloads and installs one career; returns the cards added, or null if it failed (the error is shown). */
  async function installOne(entry) {
    try {
      const career = await Remotas.downloadCareer(entry);
      const [next, { cards, subjects }] = Remotas.install(App.state, career);
      App.commit(next, { render: false });
      return { cards, subjects };
    } catch (err) {
      toast(`No pude bajar «${entry.nombre}»: ${err.message}`, 'error');
      return null;
    }
  }

  function row(entry, busy, run) {
    const st = Remotas.status(App.state, entry);
    const where = [entry.institucion, plural(entry.semestres, 'semestre', 'semestres'), plural(entry.modulos, 'ramo', 'ramos'),
      plural(entry.tarjetas, 'tarjeta', 'tarjetas'), plural(entry.examenes, 'examen', 'exámenes'), entry.pdfs ? plural(entry.pdfs, 'PDF', 'PDF') : null].filter(Boolean).join(' · ');
    return h('li', { class: 'panel stack tight catalog-item' },
      h('div', { class: 'row between wrap' },
        h('div', { class: 'stack tight' }, h('h2', null, entry.nombre), h('p', { class: 'muted small' }, where)),
        statusTag(st, entry)),
      h('div', { class: 'row wrap' },
        h('button', { class: st.kind === 'al-dia' ? 'btn ghost small' : 'btn primary small', type: 'button', disabled: busy || st.kind === 'al-dia', onclick: () => run([entry]) },
          busy ? 'Bajando…' : LABELS[st.kind]),
        st.career ? h('a', { href: `#carrera/${st.career.id}`, class: 'link small' }, 'Ver la carrera →') : null));
  }

  function page(main, catalog, busy) {
    const pending = catalog.careers.filter(e => Remotas.status(App.state, e).kind !== 'al-dia');
    const run = async entries => {
      page(main, catalog, true);
      let cards = 0;
      let done = 0;
      for (const entry of entries) {
        const result = await installOne(entry);
        if (result) { cards += result.cards; done++; }
      }
      App.loadContent(); // bundled material that matches the new subjects by name
      if (App.route().name === 'descargar') page(main, catalog, false);
      if (done) toast(`Listo: ${plural(done, 'carrera', 'carreras')} y ${plural(cards, 'tarjeta nueva', 'tarjetas nuevas')}.`);
    };
    const when = new Date(catalog.at).toLocaleString('es-CL', { dateStyle: 'medium', timeStyle: 'short' });
    main.replaceChildren();
    Ui.put(main,
      h('a', { href: '#materias', class: 'link small back-link' }, '← Materias'),
      h('header', { class: 'page-head row between wrap' },
        h('div', { class: 'stack tight' }, h('h1', null, 'Descargar carreras'),
          h('p', { class: 'lede' }, 'Carreras con su malla, tarjetas y exámenes, publicadas en GitHub. Al actualizar, tu avance en cada tarjeta se mantiene. Los PDF se bajan desde cada materia, cuando los abres.')),
        pending.length > 1 ? h('button', { class: 'btn primary', type: 'button', disabled: busy, onclick: () => run(pending) }, `Bajar todas (${pending.length})`) : null),
      catalog.offline ? h('p', { class: 'muted small', role: 'status' }, `Sin conexión: muestro el catálogo que leí el ${when}.`) : null,
      catalog.careers.length
        ? h('ul', { class: 'stack catalog-list' }, catalog.careers.map(e => row(e, busy, run)))
        : h('p', { class: 'muted' }, 'Todavía no hay carreras publicadas.'));
  }

  const heading = () => [h('a', { href: '#materias', class: 'link small back-link' }, '← Materias'), h('h1', null, 'Descargar carreras')];

  App.views.descargar = main => {
    Ui.put(main, heading(), h('p', { class: 'muted', role: 'status' }, 'Leyendo el catálogo…'));
    // The answer may come after the user left the page; then it is dropped.
    const stillHere = () => App.route().name === 'descargar';
    Remotas.loadCatalog()
      .then(catalog => { if (stillHere()) page(main, catalog, false); })
      .catch(err => {
        if (!stillHere()) return;
        main.replaceChildren();
        Ui.put(main, heading(), h('p', { class: 'danger-text' }, err.message));
      });
  };
})();
