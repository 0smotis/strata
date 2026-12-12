// Properties panel: document, transform, pixel, Smart Object, mask, type, shape, fill and generative layer properties.
import { ADJ_ICON } from './adjustments.js';
import { app, cmd } from '../../state.js';
import { el, createCanvas, ctx2d, debounce } from '../../util.js';
import { ICONS } from '../../icons.js';
import { selectEl, checkEl, sliderRow, numField, colorEl } from '../common.js';
import { GRADIENT_PRESETS } from '../../doc/gradient.js';
import { renderAdjustmentUI } from '../adjui.js';
import { editLayerProps, isEditLayer } from '../promptedit.js';

// ---------- Properties ----------
export function propertiesPanel(body) {
  const wrap = el('div', { class: 'props' });
  body.append(wrap);
  let lastKey = '';
  const render = (force) => {
    const d = app.doc, L = d?.active;
    const key = (d?.id || '') + ':' + (L?.id || '') + ':' + (L?.kind || '') + ':' + app.maskEdit + ':' + (L?.data?.type || '') + ':' + (L?.generative ? L.generative.variants.length + ':' + L.generative.index + ':' + (L.generative.dynamic ? L.generative.dynamic.amount : '') : '') + (L?.mask ? 'm' : '');
    if (!force && key === lastKey) return;
    lastKey = key;
    wrap.innerHTML = '';
    if (!d) { wrap.append(el('div', { class: 'muted' }, 'No properties')); return; }
    if (!L) return docProps(wrap, d);
    if (app.maskEdit && L.mask) return maskProps(wrap, d, L);
    if (L.kind === 'adjustment') return renderAdjustmentUI(wrap, d, L, ADJ_ICON);
    if (L.kind === 'text') return textProps(wrap, d, L);
    if (L.kind === 'shape') return shapeProps(wrap, d, L);
    if (L.kind === 'fill') return fillProps(wrap, d, L);
    if (L.kind === 'smart') return smartProps(wrap, d, L);
    if (isEditLayer(L)) editLayerProps(wrap, d, L, h4);
    else if (L.generative) genProps(wrap, d, L);
    return pixelProps(wrap, d, L);
  };
  render(true);
  const offs = [app.on('doc', () => render(true)), app.on('maskedit', () => render(true)), app.on('layers-sel', () => render())];
  let docOff;
  const bind = () => { docOff && docOff(); const d = app.doc; if (!d) return; const a = d.on('layers', () => render()), b = d.on('history', () => render(true)), c = d.on('resize', () => render(true)); docOff = () => { a(); b(); c(); }; };
  bind(); offs.push(app.on('doc', bind));
  body._cleanup = () => { offs.forEach(f => f()); docOff && docOff(); };
}
export const h4 = (icon, t) => el('h4', {}, icon ? el('span', { class: 'ico', html: icon, style: { width: '16px', height: '16px' } }) : null, t);
function docProps(w, d) {
  w.append(h4(ICONS.newFile, 'Document'));
  w.append(el('div', { class: 'grid2' }, el('label', {}, 'W', el('input', { type: 'text', value: d.width + ' px', disabled: true })), el('label', {}, 'H', el('input', { type: 'text', value: d.height + ' px', disabled: true }))));
  w.append(el('div', { class: 'row' }, el('label', {}, 'Resolution'), el('span', {}, d.resolution + ' pixels/inch')));
  w.append(el('div', { class: 'btnrow' }, el('button', { class: 'btn', onclick: () => cmd('imageSize') }, 'Image Size'), el('button', { class: 'btn', onclick: () => cmd('canvasSize') }, 'Canvas Size'), el('button', { class: 'btn', onclick: () => cmd('setTool', 'crop') }, 'Crop')));
}
function transformRows(w, d, L) {
  const b = L.bounds() || { x: 0, y: 0, w: 0, h: 0 };
  w.append(h4(ICONS.transform, 'Transform'));
  const move = (dx, dy) => { cmd('translateActive', dx, dy); };
  w.append(el('div', { class: 'grid2' },
    el('label', {}, 'W', el('input', { type: 'text', value: b.w + ' px', disabled: true })), el('label', {}, 'H', el('input', { type: 'text', value: b.h + ' px', disabled: true })),
    numField({ label: 'X', value: b.x, width: 70, unit: 'px', onChange: (v) => move(v - b.x, 0) }), numField({ label: 'Y', value: b.y, width: 70, unit: 'px', onChange: (v) => move(0, v - b.y) })));
  w.append(el('div', { class: 'btnrow' },
    el('button', { class: 'ibtn', title: 'Flip Horizontal', html: ICONS.flipH, onclick: () => cmd('transformOp', 'flipH') }),
    el('button', { class: 'ibtn', title: 'Flip Vertical', html: ICONS.flipV, onclick: () => cmd('transformOp', 'flipV') }),
    el('button', { class: 'ibtn', title: 'Rotate 90° Clockwise', html: ICONS.rotate, onclick: () => cmd('transformOp', 'rot90') }),
    el('button', { class: 'btn', onclick: () => cmd('freeTransform') }, 'Free Transform')));
}
function pixelProps(w, d, L) {
  w.append(h4(ICONS.layers, L.kind === 'group' ? 'Group' : 'Pixel Layer'));
  if (L.kind !== 'group') transformRows(w, d, L);
  w.append(h4(ICONS.sparkle, 'Quick Actions'));
  w.append(el('div', { class: 'btnrow' }, el('button', { class: 'btn', onclick: () => cmd('removeBackground') }, 'Remove Background'), el('button', { class: 'btn', onclick: () => cmd('selectSubject') }, 'Select Subject')));
}
function smartProps(w, d, L) {
  w.append(h4(ICONS.smart, 'Embedded Smart Object'));
  w.append(el('div', { class: 'muted' }, `${L.smart.name || L.name} — ${L.smart.cache.width} × ${L.smart.cache.height} px`));
  w.append(el('div', { class: 'btnrow' }, el('button', { class: 'btn primary', onclick: () => cmd('editContents') }, 'Edit Contents'), el('button', { class: 'btn', onclick: () => cmd('replaceContents') }, 'Replace…'), el('button', { class: 'btn', onclick: () => cmd('resetTransform') }, 'Reset Transform')));
  const sx = Math.hypot(L.tx[0], L.tx[1]), sy = Math.hypot(L.tx[2], L.tx[3]), ang = Math.atan2(L.tx[1], L.tx[0]) * 180 / Math.PI;
  w.append(el('div', { class: 'muted' }, `Scale ${(sx * 100).toFixed(1)}% × ${(sy * 100).toFixed(1)}%, angle ${ang.toFixed(1)}°`));
  transformRows(w, d, L);
  if (L.smartFilters?.length) w.append(h4(ICONS.liquify, 'Smart Filters'), el('div', { class: 'muted' }, L.smartFilters.length + ' filter(s) — double-click a filter in the Layers panel to edit it.'));
  w.append(el('div', { class: 'btnrow' }, el('button', { class: 'btn', onclick: () => cmd('rasterizeSmart') }, 'Convert to Layers / Rasterize')));
}
function maskProps(w, d, L) {
  w.append(h4(ICONS.mask, 'Layer Mask'));
  w.append(el('div', { class: 'btnrow' },
    el('button', { class: 'btn', onclick: () => cmd('invertMask') }, 'Invert'),
    el('button', { class: 'btn', onclick: () => cmd('maskFeather') }, 'Feather…'),
    el('button', { class: 'btn', onclick: () => cmd('maskFromSelection') }, 'Selection → Mask'),
    el('button', { class: 'btn', onclick: () => cmd('loadMaskSelection') }, 'Mask → Selection')));
  w.append(el('div', { class: 'btnrow' },
    el('button', { class: 'btn', onclick: () => cmd('applyMask') }, 'Apply'),
    el('button', { class: 'btn', onclick: () => cmd('toggleMask') }, L.mask.enabled === false ? 'Enable' : 'Disable'),
    el('button', { class: 'btn', onclick: () => cmd('deleteMask') }, 'Delete')));
  w.append(el('div', { class: 'muted' }, 'Paint with black to hide, white to reveal. Click the layer thumbnail to go back to editing pixels.'));
}
function textProps(w, d, L) {
  const t = L.data;
  const commit = debounce(() => { L.touch(); d.commit('Character Change', 'type'); }, 350);
  const ch = (k, v) => { t[k] = v; L.touch(); d.invalidate(); commit(); };
  w.append(h4(ICONS.type, 'Character'));
  const fontSel = selectEl(app.fonts.map(f => [f, f]), t.font, (v) => ch('font', v)); fontSel.style.width = '100%';
  w.append(fontSel);
  w.append(el('div', { class: 'grid2' },
    numField({ label: 'Size', value: t.size, min: 1, max: 5000, unit: 'px', width: 60, onInput: (v) => ch('size', v) }),
    numField({ label: 'Leading', value: t.leading || 0, min: 0, max: 5000, unit: 'px', width: 60, onInput: (v) => ch('leading', v) }),
    numField({ label: 'Tracking', value: t.tracking || 0, min: -1000, max: 10000, width: 60, onInput: (v) => ch('tracking', v) }),
    el('label', {}, 'Color', colorEl(t.color, (v) => ch('color', v), (v) => { t.color = v; L.touch(); d.invalidate(); }))));
  const tb = (k, label, title) => el('button', { class: 'btn' + (t[k] ? ' primary' : ''), title, onclick: () => { ch(k, !t[k]); app.emit('layers-sel'); w.parentNode && propsRefresh(); } }, label);
  w.append(el('div', { class: 'btnrow' }, tb('bold', 'B', 'Faux Bold'), tb('italic', 'I', 'Faux Italic'), tb('underline', 'U', 'Underline'), tb('strike', 'S', 'Strikethrough'),
    ...['left', 'center', 'right'].map(a => el('button', { class: 'ibtn' + ((t.align || 'left') === a ? ' on' : ''), html: ICONS['text' + a[0].toUpperCase() + a.slice(1)], onclick: () => { ch('align', a); propsRefresh(); } }))));
  const ta = el('textarea', { rows: 3, style: { width: '100%', resize: 'vertical' } }); ta.value = t.text;
  ta.oninput = () => { t.text = ta.value; if (!L.userNamed) L.name = (ta.value.split('\n')[0] || 'Layer').slice(0, 40); L.touch(); d.invalidate(); commit(); d.emit('layers'); };
  ta.onkeydown = (e) => e.stopPropagation();
  w.append(h4(null, 'Text'), ta);
  transformRows(w, d, L);
  w.append(el('div', { class: 'btnrow' }, el('button', { class: 'btn', onclick: () => cmd('rasterize') }, 'Rasterize Type Layer')));
}
let propsRefresh = () => {};
function shapeProps(w, d, L) {
  const s = L.data;
  const commit = debounce(() => d.commit('Shape Properties', 'rect'), 350);
  const ch = (k, v) => { s[k] = v; L.touch(); d.invalidate(); commit(); };
  w.append(h4(ICONS.rect, 'Shape Properties'));
  if (s.shape !== 'path') w.append(el('div', { class: 'grid2' }, numField({ label: 'W', value: Math.round(Math.abs(s.w)), min: 1, max: 30000, unit: 'px', width: 64, onChange: (v) => ch('w', v * Math.sign(s.w || 1)) }), numField({ label: 'H', value: Math.round(Math.abs(s.h)), min: 1, max: 30000, unit: 'px', width: 64, onChange: (v) => ch('h', v * Math.sign(s.h || 1)) })));
  w.append(el('div', { class: 'row' }, el('label', {}, 'Fill'), colorEl(s.fill || '#000000', (v) => ch('fill', v), (v) => { s.fill = v; L.touch(); d.invalidate(); }), checkEl('None', !s.fill, (v) => ch('fill', v ? null : app.fg))));
  w.append(el('div', { class: 'row' }, el('label', {}, 'Stroke'), colorEl(s.stroke || '#000000', (v) => ch('stroke', v), (v) => { s.stroke = v; L.touch(); d.invalidate(); }), checkEl('None', !s.stroke, (v) => ch('stroke', v ? null : '#000000'))));
  w.append(sliderRow({ label: 'Stroke width', value: s.strokeWidth || 0, min: 0, max: 200, onInput: (v) => { s.strokeWidth = v; L.touch(); d.invalidate(); }, onChange: (v) => ch('strokeWidth', v) }));
  if (s.shape === 'rect') w.append(sliderRow({ label: 'Corner radius', value: s.radius || 0, min: 0, max: 1000, onInput: (v) => { s.radius = v; L.touch(); d.invalidate(); }, onChange: (v) => ch('radius', v) }));
  if (s.shape === 'polygon' || s.shape === 'star') w.append(sliderRow({ label: s.shape === 'star' ? 'Points' : 'Sides', value: s.sides || 5, min: 3, max: 64, onInput: (v) => { s.sides = v; L.touch(); d.invalidate(); }, onChange: (v) => ch('sides', v) }));
  if (s.shape === 'star') w.append(sliderRow({ label: 'Indent', value: Math.round((s.inner ?? .5) * 100), min: 1, max: 99, unit: '%', onInput: (v) => { s.inner = v / 100; L.touch(); d.invalidate(); }, onChange: (v) => ch('inner', v / 100) }));
  transformRows(w, d, L);
}
function fillProps(w, d, L) {
  const f = L.data;
  const commit = debounce(() => d.commit('Fill Layer', 'adjust'), 350);
  const ch = (k, v) => { f[k] = v; L.touch(); d.invalidate(); commit(); };
  w.append(h4(null, f.fillType === 'gradient' ? 'Gradient Fill' : 'Solid Color Fill'));
  if (f.fillType === 'gradient') {
    w.append(el('div', { class: 'row' }, el('label', {}, 'Gradient'), selectEl(GRADIENT_PRESETS.map((g, k) => [k, g.name]), f.preset ?? 2, (v) => { f.preset = Number(v); const p = GRADIENT_PRESETS[v]; ch('stops', p.stops === 'fgbg' ? [{ pos: 0, color: app.fg }, { pos: 1, color: app.bg }] : p.stops === 'fgtrans' ? [{ pos: 0, color: app.fg }, { pos: 1, color: app.fg, alpha: 0 }] : p.stops); })));
    w.append(el('div', { class: 'row' }, el('label', {}, 'Style'), selectEl([['linear', 'Linear'], ['radial', 'Radial'], ['angle', 'Angle'], ['reflected', 'Reflected'], ['diamond', 'Diamond']], f.type || 'linear', (v) => ch('type', v))));
    w.append(sliderRow({ label: 'Angle', value: f.angle ?? 90, min: -180, max: 180, unit: '°', onInput: (v) => { f.angle = v; L.touch(); d.invalidate(); }, onChange: (v) => ch('angle', v) }));
    w.append(sliderRow({ label: 'Scale', value: f.scale ?? 100, min: 10, max: 150, unit: '%', onInput: (v) => { f.scale = v; L.touch(); d.invalidate(); }, onChange: (v) => ch('scale', v) }));
    w.append(checkEl('Reverse', f.reverse, (v) => ch('reverse', v)));
  } else w.append(el('div', { class: 'row' }, el('label', {}, 'Color'), colorEl(f.color, (v) => ch('color', v), (v) => { f.color = v; L.touch(); d.invalidate(); })));
}
function genProps(w, d, L) {
  const G = L.generative;
  w.append(h4(ICONS.sparkle, 'Generative Layer'));
  const ta = el('textarea', { rows: 2, style: { width: '100%' }, placeholder: 'Describe what to generate (optional)' }); ta.value = G.prompt || '';
  ta.onkeydown = (e) => e.stopPropagation();
  w.append(ta);
  w.append(el('div', { class: 'btnrow' }, el('button', { class: 'btn primary', onclick: () => cmd('generateMore', L.id, ta.value) }, 'Generate')));
  const v = el('div', { class: 'variants' });
  G.variants.forEach((c, k) => { const t = createCanvas(90, 90), g = ctx2d(t); const s = Math.max(90 / c.width, 90 / c.height); g.drawImage(c, (90 - c.width * s) / 2, (90 - c.height * s) / 2, c.width * s, c.height * s); t.className = k === G.index ? 'on' : ''; t.title = 'Variation ' + (k + 1); t.onclick = () => cmd('pickVariant', L.id, k); v.append(t); });
  w.append(el('div', { class: 'muted' }, `Variations (${G.variants.length})`), v);
}

export function setPropsRefresh(fn) { propsRefresh = fn; }
