// Image occlusion, as in Anki: hide parts of a picture (anatomy, histology, circuits); each hidden part becomes a card.
(function (root) {
  const { h, toast, plural } = Ui;
  const MIN_SIDE = 0.02; // boxes smaller than 2 % of the picture are stray taps, not zones
  const MAX_LABEL = 200;
  const FRONT = '¿Qué hay en la zona tapada?';
  const LABEL_EDGE = 0.8; // past 80 % of the width or height, the name pill would spill out of the picture

  const clamp01 = v => Math.min(1, Math.max(0, v));
  const boxStyle = b => ({ '--x': String(b.x), '--y': String(b.y), '--w': String(b.w), '--h': String(b.h) });

  /** Pointer position as fractions of the element, so boxes fit the picture at any size. */
  function fraction(el, e) {
    const r = el.getBoundingClientRect();
    return { x: clamp01((e.clientX - r.left) / r.width), y: clamp01((e.clientY - r.top) / r.height) };
  }

  /**
   * The picture with the card's zone covered. Its reveal() uncovers the zone in place and names it,
   * so the answer is read on the same picture instead of a second copy.
   * others: the image's other zones, covered plainly so they don't give the answer away (Anki's «hide all, guess one»).
   */
  function figure(occlusion, label, others = []) {
    // The name pill goes under the zone, or above / to one side where it would leave the picture.
    const place = [occlusion.y + occlusion.h > LABEL_EDGE ? 'label-above' : '', occlusion.x < 1 - LABEL_EDGE ? 'label-start' : occlusion.x + occlusion.w > LABEL_EDGE ? 'label-end' : ''].join(' ');
    const box = h('div', { class: `occ-box covered ${place}`, style: boxStyle(occlusion) },
      h('span', { class: 'occ-q', 'aria-hidden': 'true' }, '?'),
      h('span', { class: 'occ-label' }, label));
    const wrap = h('figure', { class: 'occ' }, h('p', { class: 'occ-note muted small' }, 'Cargando imagen…'));
    Images.url(occlusion.imageId).then(link => {
      if (!link) { wrap.replaceChildren(h('p', { class: 'occ-note muted small' }, 'La imagen de esta tarjeta está en otro dispositivo: las imágenes se guardan solo donde las subiste.')); return; }
      wrap.replaceChildren(h('img', { src: link, alt: 'Imagen con una zona tapada' }), ...others.map(o => h('div', { class: 'occ-box masked', style: boxStyle(o), 'aria-hidden': 'true' })), box);
    }).catch(err => wrap.replaceChildren(h('p', { class: 'occ-note muted small' }, `No pude abrir la imagen: ${err.message}`)));
    wrap.reveal = () => { box.classList.replace('covered', 'revealed'); };
    return wrap;
  }

  /** Lets you draw boxes on a picture with mouse or finger and name each one. */
  function editor(subject) {
    let file = null;
    let boxes = [];
    const stage = h('div', { class: 'occ occ-stage' });
    const list = h('ol', { class: 'occ-list' });
    const create = h('button', { class: 'btn primary', type: 'button', disabled: true, onclick: () => save() }, 'Crear tarjetas');
    const hideAll = h('input', { type: 'checkbox', checked: true });

    const redraw = () => {
      stage.querySelectorAll('.occ-box').forEach(el => el.remove());
      boxes.forEach((b, i) => stage.append(h('div', { class: 'occ-box editing', style: boxStyle(b) }, h('span', { class: 'occ-n' }, i + 1))));
      list.replaceChildren(...boxes.map((b, i) => h('li', { class: 'row' },
        h('input', { class: 'input', maxlength: MAX_LABEL, value: b.label, placeholder: `Qué hay en la zona ${i + 1}`, 'aria-label': `Nombre de la zona ${i + 1}`, oninput: e => { boxes[i] = { ...boxes[i], label: e.target.value }; updateButton(); } }),
        h('button', { class: 'icon-btn', type: 'button', 'aria-label': `Quitar la zona ${i + 1}`, onclick: () => { boxes = boxes.filter((_, j) => j !== i); redraw(); } }, '×'))));
      updateButton();
    };
    const updateButton = () => {
      const named = boxes.filter(b => b.label.trim()).length;
      create.disabled = !named;
      create.textContent = named ? `Crear ${plural(named, 'tarjeta', 'tarjetas')}` : 'Crear tarjetas';
    };

    let start = null;
    let draft = null;
    stage.addEventListener('pointerdown', e => {
      if (!file || e.button > 0) return;
      stage.setPointerCapture(e.pointerId);
      start = fraction(stage, e);
      draft = h('div', { class: 'occ-box editing', style: boxStyle({ ...start, w: 0, h: 0 }) });
      stage.append(draft);
    });
    stage.addEventListener('pointermove', e => {
      if (!start) return;
      const p = fraction(stage, e);
      Object.entries(boxStyle({ x: Math.min(start.x, p.x), y: Math.min(start.y, p.y), w: Math.abs(p.x - start.x), h: Math.abs(p.y - start.y) })).forEach(([k, v]) => draft.style.setProperty(k, v));
    });
    const finish = e => {
      if (!start) return;
      const p = fraction(stage, e);
      const b = { x: Math.min(start.x, p.x), y: Math.min(start.y, p.y), w: Math.abs(p.x - start.x), h: Math.abs(p.y - start.y), label: '' };
      start = null;
      draft.remove();
      if (b.w < MIN_SIDE || b.h < MIN_SIDE) return;
      boxes = [...boxes, b];
      redraw();
      list.lastElementChild.querySelector('input').focus();
    };
    stage.addEventListener('pointerup', finish);
    stage.addEventListener('pointercancel', () => { start = null; if (draft) draft.remove(); });

    const pick = e => {
      const chosen = e.target.files[0];
      if (!chosen) return;
      file = chosen;
      boxes = [];
      stage.replaceChildren(h('img', { src: URL.createObjectURL(chosen), alt: 'Imagen para tapar zonas', draggable: 'false' }));
      redraw();
    };

    async function save() {
      const named = boxes.filter(b => b.label.trim());
      try {
        const imageId = await Images.add(file);
        const cards = named.map(b => ({ front: FRONT, back: b.label.trim(), occlusion: { imageId, x: b.x, y: b.y, w: b.w, h: b.h, ...(hideAll.checked ? { hideAll: true } : {}) } }));
        App.commit(Store.addCards(App.state, subject.id, cards));
        toast(`Agregué ${plural(cards.length, 'tarjeta', 'tarjetas')} con la imagen.`);
      } catch (err) {
        toast(`No pude guardar la imagen: ${err.message}`, 'error');
      }
    }

    return h('details', { class: 'panel' }, h('summary', null, 'Imagen con zonas tapadas'),
      h('div', { class: 'stack' },
        h('p', { class: 'muted small' }, 'Sube una imagen (un corte anatómico, una placa, un circuito) y arrastra para tapar cada parte que quieras aprender. Cada zona con nombre es una tarjeta. La imagen queda guardada solo en este dispositivo.'),
        h('label', { class: 'btn ghost file-btn' }, 'Elegir imagen', h('input', { type: 'file', accept: 'image/png,image/jpeg,image/gif,image/webp', class: 'sr-only', onchange: pick })),
        stage, list,
        h('label', { class: 'row small' }, hideAll, 'Tapar también las otras zonas al repasar (así no te soplan la respuesta)'),
        h('div', { class: 'row end' }, create)));
  }

  root.Occlusion = { figure, editor };
})(window);
