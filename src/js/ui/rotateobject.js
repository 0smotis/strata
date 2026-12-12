// Dialogs for Rotate Object (Edit menu) and New Camera Angles Layer (Layer menu), P4.9.
// Both resolve to the chosen values, or null on Cancel. The backend call is in ai/viewpoint.js.
import { app } from '../state.js';
import { el, createCanvas, ctx2d } from '../util.js';
import { modal, sliderRow, selectEl, toast } from './common.js';
import { ROTATE_LIMITS, CAMERA_PRESETS, wrapAngle } from '../engine/viewpoint.js';

// "Works with OpenAI or Google Gemini. Your image backend, X, can (or can't) do this." Filled in
// once the backend list arrives from the main process.
export function backendNote(op = 'edit') {
  const note = el('div', { class: 'note vp-backends', style: { fontSize: '11px', lineHeight: '1.45', marginTop: '8px' } }, 'Checking generative backends…');
  (async () => {
    try {
      const info = await app.ai.backendInfo({ refresh: true });
      const can = await app.ai.backendsThatCan(op);
      const names = can.map((id) => info.backends[id].label);
      const list = names.length > 1 ? names.slice(0, -1).join(', ') + ' or ' + names[names.length - 1] : names.join('');
      const cur = app.settings && app.settings.genProvider;
      const curB = cur && info.backends[cur];
      let line;
      if (!curB) line = 'No image backend is chosen. Choose ' + list + ' in Edit › Preferences › Generative AI.';
      else if (can.includes(cur)) line = 'Uses ' + curB.label + '.';
      else line = curB.label + " can't do this. Choose " + list + ' in Edit › Preferences › Generative AI.';
      note.textContent = 'Works with ' + list + '. ' + line + ' Quality varies by backend, and the result is a new interpretation, so details can change.';
      note.dataset.ok = curB && can.includes(cur) ? '1' : '0';
      if (note.dataset.ok === '0') note.style.color = 'var(--warn, #e0a040)';
    } catch (e) {
      note.textContent = 'Could not read the generative backends: ' + (e.message || e);
    }
  })();
  return note;
}

function thumb(src, size) {
  const s = Math.min(1, size / Math.max(src.width, src.height));
  const c = createCanvas(Math.max(1, Math.round(src.width * s)), Math.max(1, Math.round(src.height * s)));
  const g = ctx2d(c);
  g.imageSmoothingQuality = 'high';
  g.drawImage(src, 0, 0, c.width, c.height);
  return c;
}

const VIEWS = [
  ['Front', 0, 0],
  ['Left', -90, 0],
  ['Right', 90, 0],
  ['Back', 180, 0],
  ['Top', 0, 60],
  ['Bottom', 0, -60],
];

// Rotate Object. `source` is the object (on its key colour) as it will be sent.
// Resolves to { rotate, tumble, count } or null.
export function rotateObjectDialog({ source, rotate = 0, tumble = 0, editing = false } = {}) {
  const v = { rotate: wrapAngle(rotate), tumble, count: 1 };
  const t = thumb(source, 220);
  t.className = 'vp-card';
  Object.assign(t.style, { boxShadow: '0 6px 20px rgba(0,0,0,.45)', transition: 'transform 60ms linear', backfaceVisibility: 'visible' });
  const stage = el('div', {
    class: 'vp-stage',
    title: 'Drag to rotate (left and right) and tumble (up and down). Double-click to reset.',
    style: { width: '260px', height: '260px', display: 'flex', alignItems: 'center', justifyContent: 'center', perspective: '700px', background: 'var(--bg2, #1d1d1d)', borderRadius: '4px', cursor: 'grab', userSelect: 'none', touchAction: 'none' },
  }, t);
  const R = ROTATE_LIMITS;
  const rot = sliderRow({ label: 'Rotate', value: v.rotate, min: R.rotate.min, max: R.rotate.max, unit: '°', onInput: (x) => { v.rotate = x; show(); } });
  const tum = sliderRow({ label: 'Tumble', value: v.tumble, min: R.tumble.min, max: R.tumble.max, unit: '°', onInput: (x) => { v.tumble = x; show(); } });
  rot.classList.add('vp-rotate');
  tum.classList.add('vp-tumble');
  function show() {
    // Positive Rotate turns the front toward the viewer's right; positive Tumble tips the top toward the viewer.
    t.style.transform = 'rotateX(' + -v.tumble + 'deg) rotateY(' + v.rotate + 'deg)';
  }
  function set(r, tb) {
    v.rotate = Math.round(wrapAngle(r));
    v.tumble = Math.round(Math.max(R.tumble.min, Math.min(R.tumble.max, tb)));
    rot.set(v.rotate);
    tum.set(v.tumble);
    show();
  }
  let drag = null;
  stage.addEventListener('pointerdown', (e) => {
    drag = { x: e.clientX, y: e.clientY, r: v.rotate, t: v.tumble };
    stage.setPointerCapture(e.pointerId);
    stage.style.cursor = 'grabbing';
  });
  stage.addEventListener('pointermove', (e) => {
    if (!drag) return;
    set(drag.r + (e.clientX - drag.x) * 0.75, drag.t - (e.clientY - drag.y) * 0.5);
  });
  const end = () => {
    drag = null;
    stage.style.cursor = 'grab';
  };
  stage.addEventListener('pointerup', end);
  stage.addEventListener('pointercancel', end);
  stage.addEventListener('dblclick', () => set(0, 0));
  const views = el('div', { class: 'btnrow vp-views', style: { flexWrap: 'wrap', gap: '4px', marginTop: '6px' } },
    VIEWS.map(([label, r, tb]) => el('button', { class: 'btn', style: { padding: '2px 8px' }, onclick: () => set(r, tb) }, label)));
  const count = selectEl([[1, '1'], [2, '2'], [3, '3'], [4, '4']], 1, (x) => { v.count = Number(x); });
  count.classList.add('vp-count');
  const body = el('div', { style: { width: '380px' } },
    el('div', { style: { display: 'flex', justifyContent: 'center' } }, stage),
    el('div', { class: 'muted', style: { fontSize: '11px', margin: '4px 0 6px' } }, 'The preview turns a flat card to show the angle. The backend draws the object in 3D.'),
    rot, tum, views,
    el('div', { class: 'row', style: { marginTop: '6px' } }, el('label', {}, 'Variations'), count),
    backendNote('edit'));
  show();
  return modal({
    title: editing ? 'Rotate Object: Edit Rotation' : 'Rotate Object',
    body,
    className: 'vp-rotate-dialog',
    buttons: [{ label: 'Cancel', value: null }, { label: 'Generate', primary: true, value: () => ({ ...v }) }],
  });
}

// New Camera Angles Layer. `source` is the visible image. Resolves to { preset, count } or null.
export function cameraAnglesDialog({ source, preset = null } = {}) {
  const v = { preset, count: 1 };
  const t = thumb(source, 380);
  Object.assign(t.style, { maxWidth: '100%', borderRadius: '3px' });
  const tiles = [];
  const grid = el('div', { class: 'vp-presets', style: { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '6px', marginTop: '8px' } });
  for (const p of CAMERA_PRESETS) {
    const b = el('button', {
      class: 'vp-preset',
      'data-preset': p.id,
      title: p.hint,
      style: { textAlign: 'left', padding: '6px 8px', display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: '2px', minWidth: '0', whiteSpace: 'normal', border: '1px solid var(--line2)', borderRadius: '4px', background: 'transparent', color: 'var(--text)' },
      onclick: () => pick(p.id),
      ondblclick: () => { pick(p.id); api && api.close({ ...v }); },
    }, el('b', {}, p.label), el('span', { class: 'muted', style: { fontSize: '10px', lineHeight: '1.3' } }, p.hint));
    tiles.push(b);
    grid.append(b);
  }
  function pick(id) {
    v.preset = id;
    for (const b of tiles) {
      const on = b.dataset.preset === id;
      b.classList.toggle('on', on);
      b.style.borderColor = on ? 'var(--accent)' : 'var(--line2)';
      b.style.background = on ? 'var(--accentSoft)' : 'transparent';
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    }
  }
  if (preset) pick(preset);
  const count = selectEl([[1, '1'], [2, '2'], [3, '3'], [4, '4']], 1, (x) => { v.count = Number(x); });
  count.classList.add('vp-count');
  let api = null;
  const body = el('div', { style: { width: '380px' } },
    el('div', { style: { display: 'flex', justifyContent: 'center' } }, t),
    grid,
    el('div', { class: 'row', style: { marginTop: '8px' } }, el('label', {}, 'Variations'), count),
    el('div', { class: 'muted', style: { fontSize: '11px', marginTop: '4px' } }, 'Adds a new layer and leaves your layers as they are.'),
    backendNote('edit'));
  return modal({
    title: 'New Camera Angles Layer',
    body,
    className: 'vp-camera-dialog',
    onOpen: (a) => { api = a; },
    buttons: [{ label: 'Cancel', value: null }, {
      label: 'Generate',
      primary: true,
      validate: () => {
        if (!v.preset) toast('Choose a camera angle first.', 'err');
        return !!v.preset;
      },
      value: () => ({ ...v }),
    }],
  });
}
