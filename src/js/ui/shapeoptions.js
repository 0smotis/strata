// Options bar for the shape tools, the pen tools and the path selection tools, plus the Stroke Options menu and
// dialog shared with the Properties panel. optionsbar.js calls installShapeOptions with its builder table and
// helpers, so this module does not import optionsbar.js (no import cycle).
import { app, cmd } from '../state.js';
import { el, debounce } from '../util.js';
import { ICONS } from '../icons.js';
import { showMenu, modal, numField, checkEl, colorEl, selectEl } from './common.js';
import { STROKE_PRESETS } from '../engine/vector.js';
import { customShapeList } from '../tools/shape.js';
import { shapeThumb } from './panels/shapes.js';

export const PATH_OP_ITEMS = [
  ['new', 'New Layer', 'opNew'], ['combine', 'Combine Shapes', 'opCombine'], ['subtract', 'Subtract Front Shape', 'opSubtract'],
  ['intersect', 'Intersect Shape Areas', 'opIntersect'], ['exclude', 'Exclude Overlapping Shapes', 'opExclude'],
];
const ALIGN_ITEMS = [['left', 'Align Left Edges', 'alignLeft'], ['hcenter', 'Align Horizontal Centers', 'alignCenterH'], ['right', 'Align Right Edges', 'alignRight'], ['top', 'Align Top Edges', 'alignTop'], ['vcenter', 'Align Vertical Centers', 'alignMiddleV'], ['bottom', 'Align Bottom Edges', 'alignBottom']];
const DIST_ITEMS = [['top', 'Distribute Top Edges', 'distTop'], ['vcenter', 'Distribute Vertical Centers', 'distVCenter'], ['bottom', 'Distribute Bottom Edges', 'distBottom'], ['left', 'Distribute Left Edges', 'distLeft'], ['hcenter', 'Distribute Horizontal Centers', 'distHCenter'], ['right', 'Distribute Right Edges', 'distRight'], ['hspace', 'Distribute Horizontally', 'distHSpace'], ['vspace', 'Distribute Vertically', 'distVSpace']];
export { ALIGN_ITEMS, DIST_ITEMS };

// ---------- stroke options ----------
const sameDash = (a, b) => JSON.stringify(a || null) === JSON.stringify(b || null);
export function strokePresetName(st) { const p = STROKE_PRESETS.find(p => sameDash(p.dashes, st.dashes)); return p ? p.name : 'Custom'; }

// Menu items for the Stroke Options popup. get() returns { strokeAlign, lineCap, lineJoin, dashes }, set(k, v) changes one.
export function strokeOptionsItems(get, set) {
  const s = get();
  const ck = (k, v, label) => ({ label, check: (s[k] || (k === 'strokeAlign' ? 'center' : k === 'lineCap' ? 'butt' : 'round')) === v, run: () => set(k, v) });
  return [
    ...STROKE_PRESETS.map(p => ({ label: p.name, check: sameDash(p.dashes, s.dashes), run: () => { set('dashes', p.dashes ? p.dashes.slice() : null); set('lineCap', p.lineCap); } })),
    '-', { label: 'Align', sub: [ck('strokeAlign', 'inside', 'Inside'), ck('strokeAlign', 'center', 'Center'), ck('strokeAlign', 'outside', 'Outside')] },
    { label: 'Caps', sub: [ck('lineCap', 'butt', 'Butt'), ck('lineCap', 'round', 'Round'), ck('lineCap', 'square', 'Square')] },
    { label: 'Corners', sub: [ck('lineJoin', 'miter', 'Miter'), ck('lineJoin', 'round', 'Round'), ck('lineJoin', 'bevel', 'Bevel')] },
    '-', { label: 'More Options…', run: async () => { const r = await strokeOptionsDialog(get()); if (r) for (const k of Object.keys(r)) set(k, r[k]); } },
  ];
}

// Photoshop's Stroke "More Options" dialog: preset, align, caps, corners, dashed line with three dash/gap pairs.
export async function strokeOptionsDialog(s) {
  const v = { strokeAlign: s.strokeAlign || 'center', lineCap: s.lineCap || 'butt', lineJoin: s.lineJoin || 'round', dashes: s.dashes ? s.dashes.slice() : null };
  const pairs = [0, 1, 2].map(k => [v.dashes?.[k * 2] ?? (k === 0 ? 4 : null), v.dashes?.[k * 2 + 1] ?? (k === 0 ? 2 : null)]);
  let dashed = !!v.dashes;
  const fields = el('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(6, auto)', gap: '4px 6px', alignItems: 'center', opacity: dashed ? 1 : 0.5 } });
  pairs.forEach((p, k) => {
    fields.append(el('span', {}, 'dash'), numField({ value: p[0] ?? '', min: 0, max: 1000, step: 0.5, width: 46, onInput: (x) => { pairs[k][0] = x; } }));
    fields.append(el('span', {}, 'gap'), numField({ value: p[1] ?? '', min: 0, max: 1000, step: 0.5, width: 46, onInput: (x) => { pairs[k][1] = x; } }));
    fields.append(el('span', {}), el('span', {}));
  });
  const row = (label, node) => el('div', { class: 'row', style: { display: 'flex', alignItems: 'center', gap: '8px', margin: '6px 0' } }, el('label', { style: { width: '70px' } }, label), node);
  const body = el('div', {},
    row('Align:', selectEl([['inside', 'Inside'], ['center', 'Center'], ['outside', 'Outside']], v.strokeAlign, (x) => { v.strokeAlign = x; })),
    row('Caps:', selectEl([['butt', 'Butt'], ['round', 'Round'], ['square', 'Square']], v.lineCap, (x) => { v.lineCap = x; })),
    row('Corners:', selectEl([['miter', 'Miter'], ['round', 'Round'], ['bevel', 'Bevel']], v.lineJoin, (x) => { v.lineJoin = x; })),
    checkEl('Dashed Line', dashed, (x) => { dashed = x; fields.style.opacity = x ? 1 : 0.5; }),
    fields,
  );
  const ok = await modal({ title: 'Stroke', body, width: 380 });
  if (!ok) return null;
  const dashes = [];
  for (const [a, b] of pairs) { if (a == null || a === '' || b == null || b === '') break; dashes.push(Number(a), Number(b)); }
  v.dashes = dashed && dashes.length ? dashes : null;
  return v;
}

// ---------- custom shape picker ----------
function shapePicker(id, h) {
  const cur = h.o(id).shapeId;
  const b = el('button', { class: 'btn quiet', title: 'Custom shape', style: { padding: '0 4px', display: 'flex', alignItems: 'center', gap: '2px' } }, shapeThumb(cur, 20), el('span', { class: 'ico', style: { width: '10px' }, html: ICONS.chevronDown }));
  b.onclick = () => {
    const r = b.getBoundingClientRect();
    const pop = el('div', { class: 'shape-picker', style: { position: 'fixed', left: r.left + 'px', top: r.bottom + 2 + 'px', zIndex: 1000, background: 'var(--panel, #2b2b2b)', border: '1px solid #555', padding: '6px', display: 'grid', gridTemplateColumns: 'repeat(8, 40px)', gap: '4px', maxHeight: '320px', overflow: 'auto', boxShadow: '0 4px 16px rgba(0,0,0,.5)' } });
    for (const s of customShapeList()) {
      pop.append(el('div', { title: s.name, 'data-shape': s.id, style: { width: '40px', height: '40px', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', outline: s.id === cur ? '1px solid #2b7bff' : 'none' }, onclick: () => { h.set(id, 'shapeId', s.id); close(); h.render(); } }, shapeThumb(s.id)));
    }
    const close = () => { pop.remove(); removeEventListener('pointerdown', outside, true); };
    const outside = (e) => { if (!pop.contains(e.target)) close(); };
    document.body.append(pop);
    setTimeout(() => addEventListener('pointerdown', outside, true), 0);
  };
  return b;
}

export function installShapeOptions(builders, h) {
  const { o, set, num, sep, lbl, render } = h;
  const commitLayer = debounce(() => app.doc && app.doc.commit('Shape Properties', 'rect'), 350);
  const activeShape = () => { const L = app.doc?.active; return L && L.kind === 'shape' ? L : null; };
  // style changes also apply to the selected shape layer, as in Photoshop
  const setStyle = (id, k, v) => {
    set(id, k, v);
    const L = activeShape();
    if (!L || (o(id).mode && o(id).mode !== 'shape')) return;
    if (k === 'noFill') L.data.fill = v ? null : (o(id).fill || app.fg);
    else if (k === 'fill') { if (!o(id).noFill) L.data.fill = v; }
    else L.data[k] = v;
    L.touch(); app.doc.invalidate(); commitLayer();
  };

  const modePick = (id, withPixels) => h.sel(id, 'mode', withPixels ? [['shape', 'Shape'], ['path', 'Path'], ['pixels', 'Pixels']] : [['shape', 'Shape'], ['path', 'Path']]);

  const fillStroke = (id) => {
    const t = o(id);
    const fill = el('div', { style: { display: 'flex', alignItems: 'center', gap: '4px' } }, lbl('Fill:'), colorEl(t.fill || app.fg, (v) => setStyle(id, 'fill', v)), checkEl('None', t.noFill, (v) => setStyle(id, 'noFill', v)));
    const stroke = el('div', { style: { display: 'flex', alignItems: 'center', gap: '4px' } }, lbl('Stroke:'), colorEl(t.stroke || '#000000', (v) => setStyle(id, 'stroke', v)), checkEl('', !!t.stroke, (v) => setStyle(id, 'stroke', v ? (t.stroke || '#000000') : null)));
    const width = h.numField({ value: t.strokeWidth, min: 0, max: 1000, step: 0.5, unit: 'px', width: 44, onInput: (v) => setStyle(id, 'strokeWidth', v) });
    const so = el('button', { class: 'btn quiet', title: 'Set shape stroke type', 'data-role': 'stroke-options' }, strokePresetName(t), el('span', { class: 'ico', style: { width: '10px' }, html: ICONS.chevronDown }));
    so.onclick = () => { const r = so.getBoundingClientRect(); showMenu(strokeOptionsItems(() => o(id), (k, v) => { setStyle(id, k, v); render(); }), r.left, r.bottom + 2); };
    return [fill, stroke, width, so];
  };

  const pathOpButton = (id, { components = false } = {}) => {
    const cur = components ? null : (o(id).pathOp || 'new');
    const item = PATH_OP_ITEMS.find(x => x[0] === cur) || PATH_OP_ITEMS[1];
    const b = el('button', { class: 'ibtn', title: 'Path operations', 'data-role': 'path-ops', html: ICONS[item[2]] });
    b.onclick = () => {
      const r = b.getBoundingClientRect();
      const items = PATH_OP_ITEMS.filter(x => !(components && x[0] === 'new') && !(o(id)?.mode === 'path' && x[0] === 'new')).map(([v, label, icon]) => ({
        label, icon, check: !components && cur === v,
        run: () => { if (components) cmd('setComponentOp', v); else { set(id, 'pathOp', v); render(); } },
      }));
      items.push('-', { label: 'Merge Shape Components', icon: 'opMerge', run: () => cmd('mergeShapeComponents') });
      showMenu(items, r.left, r.bottom + 2);
    };
    return b;
  };

  const pathAlignButton = () => {
    const b = el('button', { class: 'ibtn', title: 'Path alignment', 'data-role': 'path-align', html: ICONS.alignLeft });
    let toCanvas = false;
    b.onclick = () => {
      const r = b.getBoundingClientRect();
      showMenu([
        ...ALIGN_ITEMS.map(([m, label, icon]) => ({ label, icon, run: () => cmd('alignComponents', m, toCanvas) })), '-',
        ...DIST_ITEMS.map(([m, label, icon]) => ({ label, icon, run: () => cmd('distributeComponents', m) })), '-',
        { label: 'Align To Selection', check: !toCanvas, run: () => { toCanvas = false; } }, { label: 'Align To Canvas', check: toCanvas, run: () => { toCanvas = true; } },
      ], r.left, r.bottom + 2);
    };
    return b;
  };

  const makeButtons = () => [el('span', { style: { color: 'var(--text2)' } }, 'Make:'), el('button', { class: 'btn', onclick: () => cmd('pathToSelectionDialog') }, 'Selection…'), el('button', { class: 'btn', onclick: () => cmd('addVectorMask', 'path') }, 'Mask'), el('button', { class: 'btn', onclick: () => cmd('fillPath') }, 'Fill'), el('button', { class: 'btn', onclick: () => cmd('strokePathDialog') }, 'Stroke…')];

  const shapeBar = (id) => {
    const t = o(id), mode = t.mode || 'shape';
    const style = mode === 'shape' ? (id === 'lineShape' ? [el('div', { style: { display: 'flex', alignItems: 'center', gap: '4px' } }, lbl('Stroke:'), colorEl(t.fill || app.fg, (v) => set(id, 'fill', v)))] : fillStroke(id)) : mode === 'path' ? makeButtons() : [];
    const extra = {
      rectShape: () => [num(id, 'radius', 'Radius:', 0, 5000, 'px')],
      polygonShape: () => [num(id, 'sides', 'Sides:', 3, 100, ''), num(id, 'starRatio', 'Star Ratio:', 1, 100, '%'), num(id, 'cornerRadius', 'Corner:', 0, 5000, 'px')],
      triangleShape: () => [num(id, 'cornerRadius', 'Corner:', 0, 5000, 'px')],
      starShape: () => [num(id, 'sides', 'Points:', 3, 100, ''), num(id, 'inner', 'Indent:', 1, 99, '%'), num(id, 'cornerRadius', 'Corner:', 0, 5000, 'px')],
      lineShape: () => [num(id, 'lineWeight', 'Weight:', 1, 1000, 'px')],
      customShape: () => [lbl('Shape:'), shapePicker(id, h)],
    }[id];
    return [modePick(id, true), sep(), ...style, sep(), pathOpButton(id), sep(), ...(extra ? extra() : [])];
  };
  for (const id of ['rectShape', 'ellipseShape', 'triangleShape', 'polygonShape', 'starShape', 'lineShape', 'customShape']) builders[id] = shapeBar;

  builders.pen = (id) => [modePick(id), sep(), ...(o(id).mode === 'shape' ? fillStroke(id) : makeButtons()), sep(), pathOpButton(id), sep(), h.chk(id, 'rubberBand', 'Rubber Band'), h.chk(id, 'autoAddDelete', 'Auto Add/Delete')];
  builders.freeformPen = (id) => [modePick(id), sep(), num(id, 'fit', 'Curve Fit:', 0.5, 10, 'px', 44, 0.5), sep(), pathOpButton(id), sep(), ...makeButtons()];
  builders.curvaturePen = (id) => [modePick(id), sep(), pathOpButton(id), sep(), ...makeButtons(), sep(), el('span', { style: { color: 'var(--text2)' } }, 'Click to add points, double-click for a corner, drag to move a point.')];
  builders.pathSelect = () => [pathOpButton('pathSelect', { components: true }), pathAlignButton(), sep(), ...makeButtons(), sep(), el('span', { style: { color: 'var(--text2)' } }, 'Alt-drag duplicates a path. Delete removes it.')];
  builders.directSelect = () => [pathOpButton('directSelect', { components: true }), pathAlignButton(), sep(), ...makeButtons(), sep(), el('span', { style: { color: 'var(--text2)' } }, 'Drag anchors/handles. Alt-drag a handle breaks the curve.')];

  app.on('colors', () => { if (builders[app.tool] === shapeBar || app.tool === 'pen') render(); });
  app.on('opts', (id, k) => { if (k === 'shapeId' && id === app.tool) render(); });
}
