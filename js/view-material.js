// Course material from Canvas (PDFs, slides, pages, links) shown as links that open in Canvas.
(function () {
  const { h } = Ui;
  const TYPE_LABELS = { pdf: 'PDF', slides: 'PPT', doc: 'DOC', sheet: 'XLS', video: 'Video', file: 'Archivo', page: 'Página', link: 'Enlace', task: 'Tarea' };
  const NEW_LIMIT = 5;

  const link = (m, extra) => h('a', { href: m.url, class: 'material-link', target: '_blank', rel: 'noopener noreferrer' },
    h('span', { class: `material-type type-${m.type}` }, TYPE_LABELS[m.type]),
    h('span', { class: 'grow' }, m.title, extra || null),
    m.isNew ? h('span', { class: 'tag tag-new' }, 'Nuevo') : null);

  /** The subject's Canvas material by module; null when the subject is not from Canvas or the course has none. */
  App.canvasMaterial = subject => {
    if (!App.canvas || !subject.canvasId) return null;
    const groups = Canvas.materialByModule(App.canvas.materials, subject.canvasId);
    if (!groups.length) return null;
    const total = groups.reduce((n, g) => n + g.items.length, 0);
    return h('section', { class: 'panel stack material' },
      h('div', { class: 'row between wrap' }, h('h2', null, 'Material de Canvas'),
        h('span', { class: 'muted small' }, `${Ui.plural(total, 'archivo o enlace', 'archivos y enlaces')} · se abren en Canvas`)),
      groups.map((g, i) => h('details', { class: 'material-module', open: i === 0 || g.items.some(m => m.isNew) },
        h('summary', null, g.module, h('span', { class: 'muted small' }, ` · ${g.items.length}`)),
        h('ul', { class: 'material-list' }, g.items.map(m => h('li', null, link(m)))))));
  };

  const URL_LIFETIME_MS = 60000;
  const MB = 1048576;
  const sizeLabel = bytes => (bytes >= MB ? `${(bytes / MB).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`);

  /** Opens (or saves) a stored PDF through a short-lived blob link; the link is freed once the tab has it. */
  function openBlob(record, save) {
    const url = URL.createObjectURL(record.blob);
    const a = h('a', save ? { href: url, download: record.name } : { href: url, target: '_blank', rel: 'noopener' });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), URL_LIFETIME_MS);
  }

  function pdfRow(record, refresh) {
    const remove = async () => {
      if (!await Ui.confirmBox(`¿Quitar «${record.name}» de la app? El archivo de tu computador no se toca.`, 'Quitar PDF', true)) return;
      try { await Pdfs.remove(record.id); refresh(); } catch (err) { Ui.toast(`No se pudo quitar el PDF: ${err.message}`, 'error'); }
    };
    return h('li', { class: 'material-link' },
      h('span', { class: 'material-type type-pdf' }, 'PDF'),
      h('button', { class: 'link grow pdf-open', type: 'button', onclick: () => openBlob(record, false) }, record.name),
      h('span', { class: 'muted small' }, sizeLabel(record.size)),
      h('button', { class: 'btn ghost small', type: 'button', onclick: () => openBlob(record, true) }, 'Guardar'),
      h('button', { class: 'btn ghost small', type: 'button', 'aria-label': `Quitar ${record.name}`, onclick: remove }, 'Quitar'));
  }

  /** "Mis PDF": PDFs from the computer for this subject, stored in the browser. Fills itself once IndexedDB answers. */
  App.localPdfs = subject => {
    const listBox = h('ul', { class: 'material-list' }, h('li', { class: 'muted small' }, 'Cargando…'));
    const refresh = () => Pdfs.list(subject.id)
      .then(rows => listBox.replaceChildren(...(rows.length ? rows.map(r => pdfRow(r, refresh)) : [h('li', { class: 'muted small' }, 'Todavía no cargas PDF en esta materia.')])))
      .catch(err => listBox.replaceChildren(h('li', { class: 'danger-text small' }, `No se pudieron leer tus PDF: ${err.message}`)));
    const upload = async e => {
      const files = [...e.target.files];
      e.target.value = '';
      for (const file of files) {
        try { await Pdfs.add(subject.id, file); } catch (err) { Ui.toast(err.message, 'error'); }
      }
      refresh();
    };
    refresh();
    return h('section', { class: 'panel stack material' },
      h('div', { class: 'row between wrap' }, h('h2', null, 'Mis PDF'),
        h('label', { class: 'btn ghost file-pick' }, 'Cargar PDF', h('input', { type: 'file', accept: 'application/pdf,.pdf', multiple: true, class: 'sr-only', onchange: upload }))),
      h('p', { class: 'muted small' }, 'Se guardan en este navegador y se abren en una pestaña nueva. La copia de seguridad (Exportar) no los incluye.'),
      listBox);
  };

  /** Opens a bundled PDF: in the APK through the phone's PDF reader (Android's WebView shows no PDFs), elsewhere in a new tab. */
  async function openBundled(entry) {
    if (!Library.isSafeFile(entry.file)) return;
    const cap = window.Capacitor;
    const opener = cap && cap.isNativePlatform && cap.isNativePlatform() && cap.Plugins && cap.Plugins.PdfOpener;
    if (!opener) { window.open(entry.file, '_blank', 'noopener'); return; }
    try { await opener.open({ path: entry.file, name: entry.name }); } catch (err) { Ui.toast(`No pude abrir el PDF: ${err.message}`, 'error'); }
  }

  /** «Biblioteca»: the PDFs that came inside the app for this subject; null when there are none (always on the web). */
  App.libraryPdfs = subject => {
    const entries = Library.forSubject(window.BIBLIOTECA || [], subject.name);
    if (!entries.length) return null;
    return h('section', { class: 'panel stack material' },
      h('div', { class: 'row between wrap' }, h('h2', null, 'Biblioteca'),
        h('span', { class: 'muted small' }, Ui.plural(entries.length, 'PDF incluido en la app', 'PDF incluidos en la app'))),
      h('ul', { class: 'material-list' }, entries.map(e => h('li', { class: 'material-link' },
        h('span', { class: 'material-type type-pdf' }, 'PDF'),
        h('button', { class: 'link grow pdf-open', type: 'button', onclick: () => openBundled(e) }, e.name),
        h('span', { class: 'muted small' }, sizeLabel(e.size))))));
  };

  /**
   * PDFs that a downloaded career lists for this subject. A page link opens in the browser; a file of the content repo
   * is downloaded only when asked, into "Mis PDF", and opens from there.
   */
  App.careerPdfs = subject => {
    const pdfs = subject.pdfs || [];
    const career = Store.careerOf(App.state, subject.id);
    if (!pdfs.length || !career || !career.plan) return null;
    const fetchPdf = async (pdf, button) => {
      button.disabled = true;
      button.textContent = 'Bajando…';
      try {
        const name = Pdfs.cleanName(`${pdf.titulo}.pdf`);
        if ((await Pdfs.list(subject.id)).some(r => r.name === name)) { Ui.toast(`«${pdf.titulo}» ya está en Mis PDF.`); App.render(); return; }
        await Pdfs.add(subject.id, await Remotas.downloadPdf(career.plan, pdf));
        Ui.toast(`Bajé «${pdf.titulo}»: está en Mis PDF.`);
        App.render();
      } catch (err) {
        Ui.toast(`No pude bajar «${pdf.titulo}»: ${err.message}`, 'error');
        button.disabled = false;
        button.textContent = 'Bajar';
      }
    };
    const item = pdf => h('li', { class: 'material-link' },
      h('span', { class: 'material-type type-pdf' }, 'PDF'),
      pdf.url
        ? h('a', { href: pdf.url, class: 'grow', target: '_blank', rel: 'noopener noreferrer' }, pdf.titulo)
        : h('span', { class: 'grow' }, pdf.titulo),
      h('span', { class: 'muted small' }, `${pdf.fuente} · ${pdf.licencia}`),
      pdf.archivo ? h('button', { class: 'btn ghost small', type: 'button', onclick: e => fetchPdf(pdf, e.currentTarget) }, 'Bajar') : null);
    return h('section', { class: 'panel stack material' },
      h('div', { class: 'row between wrap' }, h('h2', null, 'PDF de la carrera'), h('span', { class: 'muted small' }, 'Acceso abierto, con su fuente y licencia')),
      h('ul', { class: 'material-list' }, pdfs.map(item)));
  };

  /** Material that appeared since the last sync, for the "Por hacer" list. */
  App.newMaterialItems = () => {
    if (!App.canvas) return [];
    return App.canvas.materials.filter(m => m.isNew).slice(0, NEW_LIMIT).map(m => {
      const subject = App.state.subjects.find(s => s.canvasId === m.courseId);
      return h('li', null, link(m, subject ? h('span', { class: 'muted small block' }, subject.name) : null));
    });
  };
})();
