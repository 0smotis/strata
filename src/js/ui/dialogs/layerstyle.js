// Layer Style dialog: Styles, Blending Options and every layer effect,
// with live preview on the canvas. Also the Global Light and Contour Editor
// dialogs and the style preset store.
import { el } from '../../util.js';
import { app } from '../../state.js';
import { modal, sliderRow, selectEl, colorEl, checkEl, showMenu, promptBox, toast } from '../common.js';
import { BLEND_MODES } from '../../doc/blend.js';
import { GRADIENT_PRESETS, resolveStops } from '../../doc/gradient.js';
import { Document, Layer } from '../../doc/document.js';
import {
  FX_KINDS, FX_NAMES, MULTI_FX, defaultEffect, defaultEffects, normalizeEffects, effectList, hasEnabledEffects,
  normalizeBlendOpts, compactBlendOpts, contourLUT,
} from '../../engine/fx.js';
import { CONTOUR_PRESETS, PATTERN_PRESETS, STYLE_PRESETS, getPattern } from '../../engine/fxpresets.js';

const clone = (o) => JSON.parse(JSON.stringify(o));

// ---------------------------------------------------------------- stored presets and defaults
const STYLES_KEY = 'strata.styles', DEFAULTS_KEY = 'strata.fxDefaults';
const lsGet = (k, d) => { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch { return d; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* storage full or blocked */ } };
export const userStyles = () => { const v = lsGet(STYLES_KEY, []); return Array.isArray(v) ? v.filter((s) => s && s.name) : []; };
export const allStyles = () => [...STYLE_PRESETS, ...userStyles().map((s) => ({ ...s, user: true }))];
function effectDefault(kind) {
  const saved = lsGet(DEFAULTS_KEY, {})[kind];
  return saved ? { ...defaultEffect(kind), ...clone(saved), enabled: false } : defaultEffect(kind);
}
// A style preset applied to a layer: its effects replace the layer's, its blending options are applied.
export function applyStyle(L, style) {
  const fx = defaultEffects();
  if (style.effects) for (const k of FX_KINDS) {
    const v = style.effects[k];
    if (!v) continue;
    fx[k] = MULTI_FX.includes(k) ? (Array.isArray(v) ? v : [v]).map((e) => ({ ...effectDefault(k), ...clone(e) })) : { ...effectDefault(k), ...clone(v) };
  }
  L.effects = hasEnabledEffects(fx) ? fx : null;
  if (style.blending) {
    if (style.blending.fillOpacity != null) L.fillOpacity = style.blending.fillOpacity;
    if (style.blending.opacity != null) L.opacity = style.blending.opacity;
    if (style.blending.blend) L.blend = style.blending.blend;
    if (style.blending.blendOpts) L.blendOpts = compactBlendOpts(normalizeBlendOpts(style.blending.blendOpts));
  }
  L.touch();
}

// ---------------------------------------------------------------- preview swatch
// Renders a style on a rounded square with Strata's own compositor.
const swatchDoc = new Document(64, 64, { name: 'swatch' });
function renderSwatch(canvas, effects, blending = {}, size = 64) {
  const d = swatchDoc;
  const L = d.newPixelLayer('s');
  const g = L.canvas.getContext('2d');
  const m = Math.round(size * 0.2);
  g.fillStyle = '#9a9a9a';
  g.beginPath();
  g.roundRect(m, m, 64 - 2 * m, 64 - 2 * m, 8);
  g.fill();
  L.effects = effects ? normalizeEffects(effects) : null;
  L.fillOpacity = blending.fillOpacity ?? 1;
  d.layers = [L];
  const out = d.render(true);
  const cg = canvas.getContext('2d');
  cg.clearRect(0, 0, canvas.width, canvas.height);
  cg.fillStyle = '#ffffff';
  cg.fillRect(0, 0, canvas.width, canvas.height);
  cg.drawImage(out, 0, 0, canvas.width, canvas.height);
  d._fxCache.clear();
}

// ---------------------------------------------------------------- small widgets
const row = (label, ...kids) => el('div', { class: 'row' }, el('label', {}, label), ...kids);
const section = (title) => el('div', { class: 'fx-sec' }, title);
const blendSel = (value, set) => selectEl(BLEND_MODES.map((m) => m || null), value, set);

// Angle dial: a circle with a radius line; drag to set.
function angleDial(value, onInput) {
  const c = el('canvas', { width: 36, height: 36, class: 'fx-dial', title: 'Drag to set the angle' });
  const draw = (v) => {
    const g = c.getContext('2d'), a = v * Math.PI / 180;
    g.clearRect(0, 0, 36, 36);
    g.strokeStyle = '#888'; g.lineWidth = 1.5; g.beginPath(); g.arc(18, 18, 15, 0, Math.PI * 2); g.stroke();
    g.strokeStyle = '#ddd'; g.beginPath(); g.moveTo(18, 18); g.lineTo(18 + Math.cos(a) * 14, 18 - Math.sin(a) * 14); g.stroke();
    g.fillStyle = '#ddd'; g.beginPath(); g.arc(18, 18, 2, 0, Math.PI * 2); g.fill();
  };
  const pick = (e) => { const r = c.getBoundingClientRect(); const v = Math.round(Math.atan2(-(e.clientY - r.top - 18), e.clientX - r.left - 18) * 180 / Math.PI); draw(v); onInput(v); };
  c.addEventListener('pointerdown', (e) => { c.setPointerCapture(e.pointerId); pick(e); const mv = (ev) => pick(ev); c.addEventListener('pointermove', mv); c.addEventListener('pointerup', () => c.removeEventListener('pointermove', mv), { once: true }); });
  draw(value);
  c.set = draw;
  return c;
}
// Angle without global light (Satin, gradients).
function angleOnly(o, live) {
  const num = el('input', { type: 'number', value: o.angle, min: -180, max: 180, style: { width: '58px' } });
  const dial = angleDial(o.angle, (v) => { o.angle = v; num.value = v; live(); });
  num.addEventListener('input', () => { if (num.value === '') return; o.angle = Math.max(-180, Math.min(180, Math.round(Number(num.value)))); dial.set(o.angle); live(); });
  num.addEventListener('keydown', (ev) => ev.stopPropagation());
  return row('Angle', dial, num, el('span', { class: 'muted' }, '°'));
}
// Angle (and optionally altitude) with dial, number and Use Global Light.
function angleRows(doc, e, live, { altitude = false } = {}) {
  const get = () => (e.useGlobalLight ? doc.globalLight.angle : e.angle);
  const getAlt = () => (e.useGlobalLight ? doc.globalLight.altitude : e.altitude);
  const setA = (v) => { v = Math.max(-180, Math.min(180, Math.round(v))); if (e.useGlobalLight) doc.globalLight = { ...doc.globalLight, angle: v }; else e.angle = v; num.value = v; dial.set(v); live(); };
  const num = el('input', { type: 'number', value: get(), min: -180, max: 180, style: { width: '58px' } });
  num.addEventListener('input', () => { if (num.value !== '') setA(Number(num.value)); });
  num.addEventListener('keydown', (ev) => ev.stopPropagation());
  const dial = angleDial(get(), setA);
  const glob = checkEl('Use Global Light', e.useGlobalLight, (v) => { e.useGlobalLight = v; if (!v) { e.angle = doc.globalLight.angle; if (altitude) e.altitude = doc.globalLight.altitude; } live(); });
  const out = [row('Angle', dial, num, el('span', { class: 'muted' }, '°'), glob)];
  if (altitude) {
    const alt = el('input', { type: 'number', value: getAlt(), min: 0, max: 90, style: { width: '58px' } });
    alt.addEventListener('input', () => { if (alt.value === '') return; const v = Math.max(0, Math.min(90, Math.round(Number(alt.value)))); if (e.useGlobalLight) doc.globalLight = { ...doc.globalLight, altitude: v }; else e.altitude = v; live(); });
    alt.addEventListener('keydown', (ev) => ev.stopPropagation());
    out.push(row('Altitude', alt, el('span', { class: 'muted' }, '°')));
  }
  return out;
}

// Draw a contour curve into a canvas.
function drawContour(canvas, contour, aa = false) {
  const g = canvas.getContext('2d'), w = canvas.width, h = canvas.height, lut = contourLUT(contour, aa);
  g.fillStyle = '#f2f2f2'; g.fillRect(0, 0, w, h);
  g.fillStyle = '#3b3b3b';
  g.beginPath(); g.moveTo(0, h);
  for (let x = 0; x <= w; x++) g.lineTo(x, h - lut[Math.round(x / w * 255)] * h);
  g.lineTo(w, h); g.closePath(); g.fill();
}
// Contour thumbnail with a preset menu; clicking the thumbnail opens the editor.
function contourPicker(holder, key, live, aaKey) {
  const thumb = el('canvas', { width: 40, height: 40, class: 'fx-thumb', title: 'Click to edit the contour' });
  const refresh = () => drawContour(thumb, holder[key], aaKey ? holder[aaKey] : false);
  thumb.onclick = async () => { const r = await contourEditor(holder[key]); if (r) { holder[key] = r; refresh(); live(); } };
  const menuBtn = el('button', { class: 'btn fx-drop', title: 'Contour presets' }, '▾');
  menuBtn.onclick = (ev) => {
    const r = ev.currentTarget.getBoundingClientRect();
    showMenu(CONTOUR_PRESETS.map((c) => ({ label: c.name, check: holder[key]?.name === c.name, run: () => { holder[key] = clone(c); refresh(); live(); } })), r.left, r.bottom);
  };
  refresh();
  const kids = [thumb, menuBtn];
  if (aaKey) kids.push(checkEl('Anti-aliased', holder[aaKey], (v) => { holder[aaKey] = v; refresh(); live(); }));
  return el('span', { class: 'fx-inline' }, ...kids);
}

// Contour Editor: drag points, click to add, drag a point off the graph to delete.
export async function contourEditor(contour) {
  let pts = (contour?.points || [[0, 0], [255, 255]]).map((p, i) => ({ x: p[0], y: p[1], c: !!contour?.corners?.includes(i) }));
  let sel = 0, name = contour?.name || 'Custom';
  const S = 256;
  const cv = el('canvas', { width: S, height: S, class: 'fx-curve' });
  const inX = el('input', { type: 'number', min: 0, max: 255, style: { width: '58px' } });
  const inY = el('input', { type: 'number', min: 0, max: 255, style: { width: '58px' } });
  const corner = checkEl('Corner', false, (v) => { if (pts[sel]) { pts[sel].c = v; draw(); } });
  const toContour = () => { const s = [...pts].sort((a, b) => a.x - b.x); return { name, points: s.map((p) => [Math.round(p.x), Math.round(p.y)]), corners: s.map((p, i) => (p.c ? i : -1)).filter((i) => i >= 0) }; };
  const draw = () => {
    const g = cv.getContext('2d');
    g.fillStyle = '#1e1e1e'; g.fillRect(0, 0, S, S);
    g.strokeStyle = '#333'; g.lineWidth = 1;
    for (let i = 1; i < 4; i++) { g.beginPath(); g.moveTo(i * S / 4, 0); g.lineTo(i * S / 4, S); g.moveTo(0, i * S / 4); g.lineTo(S, i * S / 4); g.stroke(); }
    const lut = contourLUT(toContour());
    g.strokeStyle = '#ddd'; g.lineWidth = 1.5; g.beginPath();
    for (let x = 0; x < 256; x++) { const y = S - lut[x] * S; if (x) g.lineTo(x, y); else g.moveTo(x, y); }
    g.stroke();
    pts.forEach((p, i) => { g.fillStyle = i === sel ? '#4a8be0' : '#ddd'; if (p.c) g.fillRect(p.x - 3.5, S - p.y - 3.5, 7, 7); else { g.beginPath(); g.arc(p.x, S - p.y, 4, 0, Math.PI * 2); g.fill(); } });
    const p = pts[sel];
    if (p) { inX.value = Math.round(p.x); inY.value = Math.round(p.y); corner.input.checked = p.c; }
  };
  const at = (e) => { const r = cv.getBoundingClientRect(); return { x: (e.clientX - r.left) * S / r.width, y: S - (e.clientY - r.top) * S / r.height }; };
  cv.addEventListener('pointerdown', (e) => {
    const q = at(e);
    let k = pts.findIndex((p) => Math.hypot(p.x - q.x, p.y - q.y) < 8);
    if (k < 0) { pts.push({ x: q.x, y: contourLUT(toContour())[Math.round(Math.max(0, Math.min(255, q.x)))] * 255, c: false }); k = pts.length - 1; }
    sel = k; name = 'Custom'; draw();
    cv.setPointerCapture(e.pointerId);
    const mv = (ev) => {
      const m = at(ev), p = pts[sel];
      if (!p) return;
      const off = m.x < -20 || m.x > S + 20 || m.y < -20 || m.y > S + 20;
      if (off && pts.length > 2) { pts.splice(sel, 1); sel = Math.max(0, sel - 1); cv.removeEventListener('pointermove', mv); draw(); return; }
      p.x = Math.max(0, Math.min(255, m.x)); p.y = Math.max(0, Math.min(255, m.y)); draw();
    };
    cv.addEventListener('pointermove', mv);
    cv.addEventListener('pointerup', () => cv.removeEventListener('pointermove', mv), { once: true });
  });
  const setXY = () => { const p = pts[sel]; if (!p) return; p.x = Math.max(0, Math.min(255, Number(inX.value) || 0)); p.y = Math.max(0, Math.min(255, Number(inY.value) || 0)); name = 'Custom'; draw(); };
  inX.addEventListener('change', setXY); inY.addEventListener('change', setXY);
  for (const i of [inX, inY]) i.addEventListener('keydown', (ev) => ev.stopPropagation());
  const preset = selectEl([['', 'Preset…'], ...CONTOUR_PRESETS.map((c) => [c.name, c.name])], '', (v) => { const c = CONTOUR_PRESETS.find((q) => q.name === v); if (c) { pts = c.points.map((p, i) => ({ x: p[0], y: p[1], c: !!c.corners?.includes(i) })); name = c.name; sel = 0; draw(); } });
  draw();
  const body = el('div', { style: { display: 'flex', gap: '12px' } }, cv,
    el('div', { style: { display: 'flex', flexDirection: 'column', gap: '8px' } }, preset, el('div', { class: 'muted', style: { fontSize: '11px', maxWidth: '170px' } }, 'Click to add a point. Drag a point off the graph to delete it.'), row('Input:', inX), row('Output:', inY), corner));
  const r = await modal({ title: 'Contour Editor', body, buttons: [{ label: 'Cancel', value: null }, { label: 'OK', value: true, primary: true }] });
  return r ? toContour() : null;
}

// Pattern picker: swatch grid of the available patterns.
function patternSwatch(id, size = 32) {
  const c = el('canvas', { width: size, height: size });
  const p = getPattern(id) || getPattern('strata-missing');
  const g = c.getContext('2d'), img = new ImageData(new Uint8ClampedArray(p.data), p.width, p.height);
  const t = document.createElement('canvas'); t.width = p.width; t.height = p.height; t.getContext('2d').putImageData(img, 0, 0);
  g.fillStyle = g.createPattern(t, 'repeat'); g.fillRect(0, 0, size, size);
  return c;
}
function patternPicker(holder, key, live) {
  const cur = el('span', { class: 'fx-inline' });
  const refresh = () => { cur.innerHTML = ''; const s = patternSwatch(holder[key]?.id); s.className = 'fx-thumb'; cur.append(s, el('span', { class: 'muted' }, holder[key]?.name || '')); if (!getPattern(holder[key]?.id)) cur.append(el('span', { class: 'fx-warn' }, ' (not available)')); };
  cur.style.cursor = 'pointer';
  cur.title = 'Choose a pattern';
  cur.onclick = () => {
    const grid = el('div', { class: 'fx-patgrid' });
    for (const p of PATTERN_PRESETS) {
      const s = patternSwatch(p.id, 40);
      const cell = el('div', { class: 'fx-patcell' + (holder[key]?.id === p.id ? ' sel' : ''), title: p.name }, s);
      cell.onclick = () => { holder[key] = { id: p.id, name: p.name }; refresh(); live(); [...grid.children].forEach((c) => c.classList.toggle('sel', c === cell)); };
      grid.append(cell);
    }
    modal({ title: 'Pattern', body: grid, buttons: [{ label: 'OK', value: true, primary: true }] });
  };
  refresh();
  return cur;
}

// Gradient editor row: preset menu, stop colours, reverse.
function gradientRows(g, live, { withStyle = false } = {}) {
  const bar = el('div', { class: 'fx-gradbar' });
  const stopsBox = el('span', { class: 'fx-inline' });
  const refresh = () => {
    const s = resolveStops(g.stops, app.fg || '#000000', app.bg || '#ffffff');
    bar.style.background = 'linear-gradient(90deg,' + (g.reverse ? [...s].reverse().map((x) => ({ ...x, pos: 1 - x.pos })) : s).map((x) => `rgba(${x.r},${x.g},${x.b},${x.a}) ${x.pos * 100}%`).join(',') + ')';
    stopsBox.innerHTML = '';
    g.stops.forEach((st) => stopsBox.append(colorEl(st.color, (v) => { st.color = v; refresh(); live(); }, (v) => { st.color = v; refresh(); live(); })));
  };
  const presetBtn = el('button', { class: 'btn fx-drop', title: 'Gradient presets' }, '▾');
  presetBtn.onclick = (ev) => {
    const r = ev.currentTarget.getBoundingClientRect();
    showMenu(GRADIENT_PRESETS.map((p) => ({ label: p.name, run: () => { const s = resolveStops(p.stops, app.fg || '#000000', app.bg || '#ffffff'); g.stops = s.map((x) => ({ pos: x.pos, color: '#' + [x.r, x.g, x.b].map((v) => v.toString(16).padStart(2, '0')).join(''), ...(x.a < 1 ? { alpha: x.a } : {}) })); refresh(); live(); } })), r.left, r.bottom);
  };
  refresh();
  const out = [row('Gradient', bar, presetBtn, checkEl('Reverse', g.reverse, (v) => { g.reverse = v; refresh(); live(); })), row('', stopsBox)];
  if (withStyle) out.push(row('Style', selectEl([['linear', 'Linear'], ['radial', 'Radial'], ['angle', 'Angle'], ['reflected', 'Reflected'], ['diamond', 'Diamond']], g.type || 'linear', (v) => { g.type = v; live(); }), checkEl('Align with Layer', g.align !== false, (v) => { g.align = v; live(); })));
  return out;
}

// Blend If bar: a gradient strip with black and white handles. Alt-drag a handle to split it.
function blendIfBar(range, live, label) {
  const W = 256, c = el('canvas', { width: W + 12, height: 30, class: 'fx-blendif' });
  const vals = el('span', { class: 'muted fx-bivals' });
  const draw = () => {
    const g = c.getContext('2d');
    g.clearRect(0, 0, c.width, c.height);
    const gr = g.createLinearGradient(6, 0, W + 6, 0); gr.addColorStop(0, '#000'); gr.addColorStop(1, '#fff');
    g.fillStyle = gr; g.fillRect(6, 2, W, 12);
    const tri = (x, fill, half) => { g.fillStyle = fill; g.strokeStyle = '#777'; g.beginPath(); if (half === 'l') { g.moveTo(x + 6, 16); g.lineTo(x + 6, 28); g.lineTo(x, 28); } else if (half === 'r') { g.moveTo(x + 6, 16); g.lineTo(x + 12, 28); g.lineTo(x + 6, 28); } else { g.moveTo(x + 6, 16); g.lineTo(x + 12, 28); g.lineTo(x, 28); } g.closePath(); g.fill(); g.stroke(); };
    const [b0, b1, w0, w1] = range;
    if (b0 === b1) tri(b0, '#111'); else { tri(b0, '#111', 'l'); tri(b1, '#111', 'r'); }
    if (w0 === w1) tri(w0, '#fff'); else { tri(w0, '#fff', 'l'); tri(w1, '#fff', 'r'); }
    vals.textContent = (b0 === b1 ? b0 : b0 + '/' + b1) + '   ' + (w0 === w1 ? w0 : w0 + '/' + w1);
  };
  c.addEventListener('pointerdown', (e) => {
    const r = c.getBoundingClientRect(), x = (e.clientX - r.left) * c.width / r.width - 6;
    const d = range.map((v) => Math.abs(v - x));
    let k = d.indexOf(Math.min(...d));
    // pick the right half of a joined pair by drag direction later; alt splits
    const split = e.altKey;
    c.setPointerCapture(e.pointerId);
    const x0 = x;
    const mv = (ev) => {
      const nx = Math.round(Math.max(0, Math.min(255, (ev.clientX - r.left) * c.width / r.width - 6)));
      if (k <= 1) {
        if (!split && range[0] === range[1]) { range[0] = range[1] = Math.min(nx, range[2]); }
        else { if (range[0] === range[1] && split) k = nx < x0 ? 0 : 1; range[k] = k === 0 ? Math.min(nx, range[1]) : Math.max(range[0], Math.min(nx, range[2])); }
      } else {
        if (!split && range[2] === range[3]) { range[2] = range[3] = Math.max(nx, range[1]); }
        else { if (range[2] === range[3] && split) k = nx < x0 ? 2 : 3; range[k] = k === 2 ? Math.max(range[1], Math.min(nx, range[3])) : Math.max(nx, range[2]); }
      }
      draw(); live();
    };
    c.addEventListener('pointermove', mv);
    c.addEventListener('pointerup', () => c.removeEventListener('pointermove', mv), { once: true });
  });
  draw();
  return el('div', { class: 'fx-birow' }, el('div', { class: 'fx-bilabel' }, el('span', {}, label), vals), c);
}

// ---------------------------------------------------------------- the dialog
export async function layerStyleDialog(doc, L, start = 'blending') {
  const orig = { effects: L.effects ? clone(L.effects) : null, blendOpts: L.blendOpts ? clone(L.blendOpts) : null, opacity: L.opacity, fillOpacity: L.fillOpacity, blend: L.blend, globalLight: { ...doc.globalLight } };
  L.effects = normalizeEffects(L.effects) || defaultEffects();
  const fx = () => L.effects;
  const bo = normalizeBlendOpts(L.blendOpts);
  L.blendOpts = bo;
  // the effect being edited: { kind, index }
  let cur = { kind: start, index: 0 };
  if (FX_KINDS.includes(start)) {
    const e = effectList(fx(), start)[0];
    if (e && !e.enabled) e.enabled = true;
  }
  let previewOn = true;
  const working = () => ({ effects: clone(L.effects), blendOpts: clone(L.blendOpts), opacity: L.opacity, fillOpacity: L.fillOpacity, blend: L.blend });
  let held = null;
  const swatch = el('canvas', { width: 72, height: 72, class: 'fx-swatch' });
  const live = () => {
    if (!previewOn) return;
    L.touch(); doc.invalidate();
    renderSwatch(swatch, L.effects, { fillOpacity: L.fillOpacity });
    drawLeftChecks();
  };
  const left = el('div', { class: 'fx-left' });
  const right = el('div', { class: 'fx-right' });
  const effectAt = (c) => { const v = fx()[c.kind]; return Array.isArray(v) ? v[c.index] : v; };

  // ---- left list
  let checks = [];
  const drawLeftChecks = () => { for (const [c, get] of checks) c.checked = !!get(); };
  const drawLeft = () => {
    left.innerHTML = ''; checks = [];
    const item = (label, key, { check, onCheck, indent = false, plus = null } = {}) => {
      const selected = cur.kind === key.kind && (key.index ?? 0) === (cur.index ?? 0);
      const r = el('div', { class: 'fx-item' + (selected ? ' sel' : '') + (indent ? ' sub' : '') });
      if (check) { const c = el('input', { type: 'checkbox', checked: !!check() }); c.onclick = (ev) => { ev.stopPropagation(); onCheck(c.checked); live(); drawRight(); }; checks.push([c, check]); r.append(c); }
      r.append(el('span', { class: 'grow' }, label));
      if (plus) { const p = el('button', { class: 'fx-plus', title: 'Add another ' + label }, '+'); p.onclick = (ev) => { ev.stopPropagation(); plus(); }; r.append(p); }
      r.onclick = () => { cur = { ...key }; if (check && !check() && onCheck) { onCheck(true); live(); } drawLeft(); drawRight(); };
      r.dataset.fx = key.kind + (key.index != null ? ':' + key.index : '');
      left.append(r);
    };
    item('Styles', { kind: 'styles' });
    item('Blending Options', { kind: 'blending' });
    for (const k of FX_KINDS) {
      const list = effectList(fx(), k);
      list.forEach((e, i) => {
        const key = MULTI_FX.includes(k) ? { kind: k, index: i } : { kind: k, index: 0 };
        item(FX_NAMES[k], key, { check: () => e.enabled, onCheck: (v) => { e.enabled = v; }, plus: MULTI_FX.includes(k) ? () => { list.splice(i, 0, { ...effectDefault(k), enabled: true }); cur = { kind: k, index: i }; live(); drawLeft(); drawRight(); } : null });
        if (k === 'bevel') {
          item('Contour', { kind: 'bevelContour', index: 0 }, { indent: true, check: () => e.contourEnabled, onCheck: (v) => { e.contourEnabled = v; if (v) e.enabled = true; } });
          item('Texture', { kind: 'bevelTexture', index: 0 }, { indent: true, check: () => e.textureEnabled, onCheck: (v) => { e.textureEnabled = v; if (v) e.enabled = true; } });
        }
      });
    }
    // footer: fx menu, move up/down, delete
    const multi = MULTI_FX.includes(cur.kind);
    const list = multi ? fx()[cur.kind] : null;
    const fxBtn = el('button', { class: 'btn', title: 'Add a layer style' }, 'fx');
    fxBtn.onclick = (ev) => {
      const r = ev.currentTarget.getBoundingClientRect();
      showMenu([{ label: 'Blending Options…', run: () => { cur = { kind: 'blending' }; drawLeft(); drawRight(); } }, '-',
        ...FX_KINDS.map((k) => ({ label: FX_NAMES[k] + '…', run: () => { const e = effectList(fx(), k)[0]; e.enabled = true; cur = { kind: k, index: 0 }; live(); drawLeft(); drawRight(); } })), '-',
        { label: 'Reset to Default List', run: () => { for (const k of MULTI_FX) fx()[k] = fx()[k].filter((e) => e.enabled).concat(fx()[k].some((e) => e.enabled) ? [] : [effectDefault(k)]); drawLeft(); drawRight(); } }], r.left, r.top - 330);
    };
    const up = el('button', { class: 'btn', title: 'Move effect up', disabled: !multi || cur.index === 0 }, '▲');
    const down = el('button', { class: 'btn', title: 'Move effect down', disabled: !multi || cur.index >= list.length - 1 }, '▼');
    const del = el('button', { class: 'btn', title: 'Delete effect', disabled: !multi || list.length < 2 }, '🗑');
    const move = (d) => { const [e] = list.splice(cur.index, 1); list.splice(cur.index + d, 0, e); cur.index += d; live(); drawLeft(); drawRight(); };
    up.onclick = () => move(-1);
    down.onclick = () => move(1);
    del.onclick = () => { list.splice(cur.index, 1); cur.index = Math.max(0, cur.index - 1); live(); drawLeft(); drawRight(); };
    left.append(el('div', { class: 'fx-foot' }, fxBtn, el('span', { class: 'grow' }), up, down, del));
  };

  // ---- right side
  const S = (label, o, k, min, max, unit = '') => sliderRow({ label, value: o[k], min, max, unit, onInput: (v) => { o[k] = v; live(); } });
  const C = (label, o, k) => row(label, colorEl(o[k], (v) => { o[k] = v; live(); }, (v) => { o[k] = v; live(); }));
  const B = (o, k, label = 'Blend Mode') => row(label, blendSel(o[k], (v) => { o[k] = v; live(); }));
  const defaultButtons = (kind, e) => el('div', { class: 'fx-defs' },
    el('button', { class: 'btn', onclick: () => { const all = lsGet(DEFAULTS_KEY, {}); const { enabled, ...rest } = e; all[kind] = rest; lsSet(DEFAULTS_KEY, all); toast('Saved as the default for ' + FX_NAMES[kind] + '.'); } }, 'Make Default'),
    el('button', { class: 'btn', onclick: () => { const d = effectDefault(kind); for (const k of Object.keys(e)) if (k !== 'enabled') delete e[k]; Object.assign(e, d, { enabled: true }); live(); drawRight(); } }, 'Reset to Default'));
  const glowFill = (e) => [
    row('', el('label', { class: 'fx-inline' }, el('input', { type: 'radio', name: 'glowfill', checked: e.fill !== 'gradient', onchange: () => { e.fill = 'color'; live(); } }), colorEl(e.color, (v) => { e.color = v; e.fill = 'color'; live(); }, (v) => { e.color = v; live(); }))),
    row('', el('label', { class: 'fx-inline' }, el('input', { type: 'radio', name: 'glowfill', checked: e.fill === 'gradient', onchange: () => { e.fill = 'gradient'; live(); } }), 'Gradient')),
    ...(e.fill === 'gradient' ? gradientRows(e.gradient, live) : []),
  ];

  const drawRight = () => {
    right.innerHTML = '';
    const k = cur.kind;
    if (k === 'styles') return drawStyles();
    if (k === 'blending') return drawBlending();
    const isSub = k === 'bevelContour' || k === 'bevelTexture';
    const e = isSub ? fx().bevel : effectAt(cur);
    if (!e) { cur = { kind: 'blending' }; return drawBlending(); }
    const title = isSub ? (k === 'bevelContour' ? 'Contour' : 'Texture') : FX_NAMES[k];
    right.append(el('div', { class: 'fx-title' }, title));
    if (k === 'dropShadow' || k === 'innerShadow') {
      right.append(section('Structure'), B(e, 'blend'), C('Color', e, 'color'), S('Opacity', e, 'opacity', 0, 100, '%'), ...angleRows(doc, e, live),
        S('Distance', e, 'distance', 0, 30000, 'px'), k === 'dropShadow' ? S('Spread', e, 'spread', 0, 100, '%') : S('Choke', e, 'choke', 0, 100, '%'), S('Size', e, 'size', 0, 250, 'px'),
        section('Quality'), row('Contour', contourPicker(e, 'contour', live, 'antialias')), S('Noise', e, 'noise', 0, 100, '%'));
      if (k === 'dropShadow') right.append(row('', checkEl('Layer Knocks Out Drop Shadow', e.knocksOut !== false, (v) => { e.knocksOut = v; live(); })));
    } else if (k === 'outerGlow' || k === 'innerGlow') {
      right.append(section('Structure'), B(e, 'blend'), S('Opacity', e, 'opacity', 0, 100, '%'), S('Noise', e, 'noise', 0, 100, '%'), ...glowFill(e),
        section('Elements'), row('Technique', selectEl([['softer', 'Softer'], ['precise', 'Precise']], e.technique, (v) => { e.technique = v; live(); })));
      if (k === 'innerGlow') right.append(row('Source', el('label', { class: 'fx-inline' }, el('input', { type: 'radio', name: 'glowsrc', checked: e.source === 'center', onchange: () => { e.source = 'center'; live(); } }), 'Center'), el('label', { class: 'fx-inline' }, el('input', { type: 'radio', name: 'glowsrc', checked: e.source !== 'center', onchange: () => { e.source = 'edge'; live(); } }), 'Edge')));
      right.append(k === 'outerGlow' ? S('Spread', e, 'spread', 0, 100, '%') : S('Choke', e, 'choke', 0, 100, '%'), S('Size', e, 'size', 0, 250, 'px'),
        section('Quality'), row('Contour', contourPicker(e, 'contour', live, 'antialias')), S('Range', e, 'range', 1, 100, '%'), S('Jitter', e, 'jitter', 0, 100, '%'));
    } else if (k === 'bevel') {
      right.append(section('Structure'),
        row('Style', selectEl([['outerBevel', 'Outer Bevel'], ['innerBevel', 'Inner Bevel'], ['emboss', 'Emboss'], ['pillowEmboss', 'Pillow Emboss'], ['strokeEmboss', 'Stroke Emboss']], e.style, (v) => { e.style = v; live(); drawRight(); })),
        row('Technique', selectEl([['smooth', 'Smooth'], ['chiselHard', 'Chisel Hard'], ['chiselSoft', 'Chisel Soft']], e.technique, (v) => { e.technique = v; live(); })),
        S('Depth', e, 'depth', 1, 1000, '%'),
        row('Direction', el('label', { class: 'fx-inline' }, el('input', { type: 'radio', name: 'bvdir', checked: e.direction !== 'down', onchange: () => { e.direction = 'up'; live(); } }), 'Up'), el('label', { class: 'fx-inline' }, el('input', { type: 'radio', name: 'bvdir', checked: e.direction === 'down', onchange: () => { e.direction = 'down'; live(); } }), 'Down')),
        S('Size', e, 'size', 0, 250, 'px'), S('Soften', e, 'soften', 0, 16, 'px'),
        section('Shading'), ...angleRows(doc, e, live, { altitude: true }),
        row('Gloss Contour', contourPicker(e, 'gloss', live, 'glossAntialias')),
        B(e, 'highlightBlend', 'Highlight Mode'), C('Highlight Color', e, 'highlightColor'), S('Opacity', e, 'highlightOpacity', 0, 100, '%'),
        B(e, 'shadowBlend', 'Shadow Mode'), C('Shadow Color', e, 'shadowColor'), S('Opacity', e, 'shadowOpacity', 0, 100, '%'));
      if (e.style === 'strokeEmboss' && !effectList(fx(), 'stroke').some((s) => s.enabled)) right.append(el('div', { class: 'fx-warn' }, 'Stroke Emboss needs a Stroke effect on this layer.'));
    } else if (k === 'bevelContour') {
      right.append(section('Elements'), row('Contour', contourPicker(e, 'contour', live, 'contourAntialias')), S('Range', e, 'contourRange', 1, 100, '%'));
    } else if (k === 'bevelTexture') {
      right.append(section('Elements'), row('Pattern', patternPicker(e, 'texture', live), el('button', { class: 'btn', onclick: () => toast('The texture is aligned to the layer origin.') }, 'Snap to Origin')),
        S('Scale', e, 'textureScale', 1, 1000, '%'), S('Depth', e, 'textureDepth', -1000, 1000, '%'),
        row('', checkEl('Invert', e.textureInvert, (v) => { e.textureInvert = v; live(); }), checkEl('Link with Layer', e.textureLink, (v) => { e.textureLink = v; live(); })));
    } else if (k === 'satin') {
      right.append(section('Structure'), B(e, 'blend'), C('Color', e, 'color'), S('Opacity', e, 'opacity', 0, 100, '%'),
        angleOnly(e, live),
        S('Distance', e, 'distance', 1, 250, 'px'), S('Size', e, 'size', 0, 250, 'px'),
        row('Contour', contourPicker(e, 'contour', live, 'antialias'), checkEl('Invert', e.invert, (v) => { e.invert = v; live(); })));
    } else if (k === 'stroke') {
      right.append(section('Structure'), S('Size', e, 'size', 1, 250, 'px'),
        row('Position', selectEl([['outside', 'Outside'], ['inside', 'Inside'], ['center', 'Center']], e.position, (v) => { e.position = v; live(); })),
        B(e, 'blend'), S('Opacity', e, 'opacity', 0, 100, '%'), row('', checkEl('Overprint', e.overprint, (v) => { e.overprint = v; live(); })),
        row('Fill Type', selectEl([['color', 'Color'], ['gradient', 'Gradient'], ['pattern', 'Pattern']], e.fill || 'color', (v) => { e.fill = v; live(); drawRight(); })));
      if ((e.fill || 'color') === 'color') right.append(C('Color', e, 'color'));
      if (e.fill === 'gradient') right.append(...gradientRows(e.gradient, live, { withStyle: true }), angleOnly(e.gradient, live), S('Scale', e.gradient, 'scale', 10, 150, '%'));
      if (e.fill === 'pattern') right.append(row('Pattern', patternPicker(e, 'pattern', live)), S('Scale', e, 'patternScale', 1, 1000, '%'), row('', checkEl('Link with Layer', e.patternLink, (v) => { e.patternLink = v; live(); })));
    } else if (k === 'colorOverlay') {
      right.append(section('Color'), B(e, 'blend'), C('Color', e, 'color'), S('Opacity', e, 'opacity', 0, 100, '%'));
    } else if (k === 'gradientOverlay') {
      right.append(section('Gradient'), B(e, 'blend'), row('', checkEl('Dither', e.dither, (v) => { e.dither = v; live(); })), S('Opacity', e, 'opacity', 0, 100, '%'),
        ...gradientRows(e, live, { withStyle: true }),
        angleOnly(e, live), S('Scale', e, 'scale', 10, 150, '%'),
        el('div', { class: 'fx-defs' }, el('button', { class: 'btn', onclick: () => { e.offsetX = 0; e.offsetY = 0; live(); } }, 'Reset Alignment')));
    } else if (k === 'patternOverlay') {
      right.append(section('Pattern'), B(e, 'blend'), S('Opacity', e, 'opacity', 0, 100, '%'),
        row('Pattern', patternPicker(e, 'pattern', live), el('button', { class: 'btn', onclick: () => { e.phaseX = 0; e.phaseY = 0; live(); } }, 'Snap to Origin')),
        S('Scale', e, 'scale', 1, 1000, '%'), row('', checkEl('Link with Layer', e.link, (v) => { e.link = v; live(); })));
    }
    if (!isSub) right.append(defaultButtons(k, e));
  };

  const drawBlending = () => {
    right.append(el('div', { class: 'fx-title' }, 'Blending Options'),
      section('General Blending'),
      row('Blend Mode', selectEl([...(L.kind === 'group' ? [['passThrough', 'Pass Through']] : []), ...BLEND_MODES.map((m) => m || null)], L.blend, (v) => { L.blend = v; live(); })),
      sliderRow({ label: 'Opacity', value: Math.round(L.opacity * 100), min: 0, max: 100, unit: '%', onInput: (v) => { L.opacity = v / 100; live(); } }),
      section('Advanced Blending'),
      sliderRow({ label: 'Fill Opacity', value: Math.round(L.fillOpacity * 100), min: 0, max: 100, unit: '%', onInput: (v) => { L.fillOpacity = v / 100; live(); } }),
      row('Channels', checkEl('R', bo.channels.r, (v) => { bo.channels.r = v; live(); }), checkEl('G', bo.channels.g, (v) => { bo.channels.g = v; live(); }), checkEl('B', bo.channels.b, (v) => { bo.channels.b = v; live(); })),
      row('Knockout', selectEl([['none', 'None'], ['shallow', 'Shallow'], ['deep', 'Deep']], bo.knockout, (v) => { bo.knockout = v; live(); })),
      row('', checkEl('Blend Interior Effects as Group', bo.interiorAsGroup, (v) => { bo.interiorAsGroup = v; live(); })),
      row('', checkEl('Transparency Shapes Layer', bo.transparencyShapes, (v) => { bo.transparencyShapes = v; live(); })),
      row('', checkEl('Layer Mask Hides Effects', bo.maskHidesEffects, (v) => { bo.maskHidesEffects = v; live(); })),
      row('', checkEl('Vector Mask Hides Effects', bo.vmaskHidesEffects, (v) => { bo.vmaskHidesEffects = v; live(); })));
    let ch = 'gray';
    const bars = el('div', {});
    const drawBars = () => { bars.innerHTML = ''; bars.append(blendIfBar(bo.blendIf[ch].src, live, 'This Layer:'), blendIfBar(bo.blendIf[ch].dst, live, 'Underlying Layer:')); };
    right.append(row('Blend If', selectEl([['gray', 'Gray'], ['r', 'Red'], ['g', 'Green'], ['b', 'Blue']], ch, (v) => { ch = v; drawBars(); })), bars,
      el('div', { class: 'muted', style: { fontSize: '11px' } }, 'Alt-drag a slider to split it and soften the transition.'));
    drawBars();
  };

  const drawStyles = () => {
    right.append(el('div', { class: 'fx-title' }, 'Styles'));
    const grid = el('div', { class: 'fx-stylegrid' });
    for (const s of allStyles()) {
      const c = el('canvas', { width: 48, height: 48 });
      renderSwatch(c, s.effects, s.blending || {});
      const cell = el('div', { class: 'fx-stylecell', title: s.name, 'data-style': s.name }, c);
      cell.onclick = () => { applyStyle(L, s); L.effects = normalizeEffects(L.effects) || defaultEffects(); Object.assign(bo, normalizeBlendOpts(L.blendOpts)); L.blendOpts = bo; live(); drawLeft(); };
      if (s.user) cell.oncontextmenu = (ev) => { ev.preventDefault(); showMenu([{ label: 'Rename Style…', run: async () => { const n = await promptBox('Name:', s.name, 'Rename Style'); if (!n) return; lsSet(STYLES_KEY, userStyles().map((u) => (u.name === s.name ? { ...u, name: n } : u))); right.innerHTML = ''; drawStyles(); } }, { label: 'Delete Style', run: () => { lsSet(STYLES_KEY, userStyles().filter((u) => u.name !== s.name)); right.innerHTML = ''; drawStyles(); } }], ev.clientX, ev.clientY); };
      grid.append(cell);
    }
    right.append(grid, el('div', { class: 'muted', style: { fontSize: '11px' } }, 'Click a style to apply it. Right-click a style you saved to rename or delete it.'));
  };

  // New Style… : save the current effects (and blending options) as a preset.
  const newStyle = async () => {
    const name = el('input', { type: 'text', value: 'Style ' + (userStyles().length + 1), style: { width: '220px' } });
    name.addEventListener('keydown', (ev) => ev.stopPropagation());
    const incFx = checkEl('Include Layer Effects', true), incBl = checkEl('Include Layer Blending Options', false);
    const ok = await modal({ title: 'New Style', body: el('div', { style: { display: 'flex', flexDirection: 'column', gap: '8px' } }, row('Name:', name), incFx, incBl) });
    if (!ok || !name.value.trim()) return;
    const style = { name: name.value.trim() };
    if (incFx.input.checked) { const e = clone(L.effects); for (const k of FX_KINDS) { if (Array.isArray(e[k])) { e[k] = e[k].filter((x) => x.enabled); if (!e[k].length) delete e[k]; } else if (!e[k]?.enabled) delete e[k]; } style.effects = e; }
    if (incBl.input.checked) style.blending = { fillOpacity: L.fillOpacity, opacity: L.opacity, blend: L.blend, blendOpts: compactBlendOpts(bo) };
    lsSet(STYLES_KEY, [...userStyles().filter((s) => s.name !== style.name), style]);
    toast('Style "' + style.name + '" saved.');
    if (cur.kind === 'styles') { right.innerHTML = ''; drawStyles(); }
  };

  const previewBox = checkEl('Preview', true, (v) => {
    previewOn = v;
    if (!v) { held = working(); L.effects = orig.effects; L.blendOpts = orig.blendOpts; L.opacity = orig.opacity; L.fillOpacity = orig.fillOpacity; L.blend = orig.blend; L.touch(); doc.invalidate(); }
    else if (held) { Object.assign(L, held); L.blendOpts = held.blendOpts; held = null; live(); }
  });
  const side = el('div', { class: 'fx-side' }, el('button', { class: 'btn', onclick: newStyle }, 'New Style…'), previewBox, swatch);

  drawLeft(); drawRight(); live();
  const body = el('div', { class: 'fx-dialog' }, left, right, side);
  const r = await modal({ title: 'Layer Style', body, className: 'fx-modal', buttons: [{ label: 'Cancel', value: null }, { label: 'OK', value: true, primary: true }] });
  if (held) { Object.assign(L, held); L.blendOpts = held.blendOpts; }
  if (!r) {
    L.effects = orig.effects; L.blendOpts = orig.blendOpts; L.opacity = orig.opacity; L.fillOpacity = orig.fillOpacity; L.blend = orig.blend; doc.globalLight = orig.globalLight;
    L.touch(); doc.invalidate();
    return false;
  }
  if (!hasEnabledEffects(L.effects)) L.effects = null;
  L.blendOpts = compactBlendOpts(L.blendOpts);
  L.touch();
  const lightChanged = orig.globalLight.angle !== doc.globalLight.angle || orig.globalLight.altitude !== doc.globalLight.altitude;
  if (lightChanged) for (const l of doc.all()) l.touch();
  doc.commit('Layer Style', 'fx');
  return true;
}

// Layer > Layer Style > Global Light…
export async function globalLightDialog(doc) {
  const orig = { ...doc.globalLight };
  const g = { ...doc.globalLight };
  const apply = () => { doc.globalLight = { ...g }; for (const l of doc.all()) l.touch(); doc.invalidate(); };
  const num = el('input', { type: 'number', value: g.angle, min: -180, max: 180, style: { width: '58px' } });
  const dial = angleDial(g.angle, (v) => { g.angle = v; num.value = v; apply(); });
  num.addEventListener('input', () => { if (num.value === '') return; g.angle = Math.max(-180, Math.min(180, Math.round(Number(num.value)))); dial.set(g.angle); apply(); });
  const alt = el('input', { type: 'number', value: g.altitude, min: 0, max: 90, style: { width: '58px' } });
  alt.addEventListener('input', () => { if (alt.value === '') return; g.altitude = Math.max(0, Math.min(90, Math.round(Number(alt.value)))); apply(); });
  for (const i of [num, alt]) i.addEventListener('keydown', (ev) => ev.stopPropagation());
  const body = el('div', { style: { display: 'flex', flexDirection: 'column', gap: '8px' } }, row('Angle:', dial, num, el('span', { class: 'muted' }, '°')), row('Altitude:', alt, el('span', { class: 'muted' }, '°')));
  const r = await modal({ title: 'Global Light', body });
  if (!r) { doc.globalLight = orig; for (const l of doc.all()) l.touch(); doc.invalidate(); return false; }
  doc.commit('Global Light', 'fx');
  return true;
}
