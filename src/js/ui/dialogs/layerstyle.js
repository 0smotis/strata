// Layer Style dialog.
import { el } from '../../util.js';
import { modal, sliderRow, selectEl, colorEl } from '../common.js';
import { BLEND_MODES } from '../../doc/blend.js';
import { DEFAULT_EFFECTS } from '../../doc/document.js';

// ---------- Layer Style ----------
const FX_NAMES = { blending: 'Blending Options', dropShadow: 'Drop Shadow', innerShadow: 'Inner Shadow', outerGlow: 'Outer Glow', stroke: 'Stroke', colorOverlay: 'Color Overlay', gradientOverlay: 'Gradient Overlay' };
export async function layerStyleDialog(doc, L, start = 'blending') {
  const orig = { effects: L.effects ? JSON.parse(JSON.stringify(L.effects)) : null, opacity: L.opacity, fillOpacity: L.fillOpacity, blend: L.blend };
  if (!L.effects) L.effects = DEFAULT_EFFECTS();
  const fx = L.effects;
  if (start !== 'blending' && fx[start] && !orig.effects?.[start]?.enabled) fx[start].enabled = true;
  let cur = start;
  const live = () => { L.touch(); doc.invalidate(); };
  const left = el('div', { style: { width: '180px', display: 'flex', flexDirection: 'column', gap: '2px', borderRight: '1px solid var(--line)', paddingRight: '10px' } });
  const right = el('div', { style: { flex: 1, display: 'flex', flexDirection: 'column', gap: '8px', minWidth: '360px' } });
  const drawLeft = () => {
    left.innerHTML = '';
    for (const k of Object.keys(FX_NAMES)) {
      const row = el('div', { style: { display: 'flex', alignItems: 'center', gap: '6px', padding: '5px 6px', borderRadius: '3px', background: k === cur ? 'var(--bg5)' : '' } });
      if (k !== 'blending') { const c = el('input', { type: 'checkbox', checked: fx[k].enabled }); c.onclick = (e) => { e.stopPropagation(); fx[k].enabled = c.checked; live(); }; row.append(c); }
      row.append(el('span', {}, FX_NAMES[k]));
      row.onclick = () => { cur = k; if (k !== 'blending' && !fx[k].enabled) { fx[k].enabled = true; live(); } drawLeft(); drawRight(); };
      left.append(row);
    }
  };
  const blendSel = (obj, k) => selectEl(BLEND_MODES.map(m => m || null), obj[k], (v) => { obj[k] = v; live(); });
  const S = (label, obj, k, min, max, unit = '') => sliderRow({ label, value: obj[k], min, max, unit, onInput: (v) => { obj[k] = v; live(); } });
  const C = (label, obj, k) => el('div', { class: 'row' }, el('label', {}, label), colorEl(obj[k], (v) => { obj[k] = v; live(); }, (v) => { obj[k] = v; live(); }));
  const drawRight = () => {
    right.innerHTML = '';
    right.append(el('div', { style: { fontWeight: 600 } }, FX_NAMES[cur]));
    if (cur === 'blending') {
      right.append(el('div', { class: 'row' }, el('label', {}, 'Blend Mode'), selectEl(BLEND_MODES.map(m => m || null), L.blend, (v) => { L.blend = v; live(); })),
        sliderRow({ label: 'Opacity', value: Math.round(L.opacity * 100), min: 0, max: 100, unit: '%', onInput: (v) => { L.opacity = v / 100; live(); } }),
        sliderRow({ label: 'Fill Opacity', value: Math.round(L.fillOpacity * 100), min: 0, max: 100, unit: '%', onInput: (v) => { L.fillOpacity = v / 100; live(); } }));
      return;
    }
    const o = fx[cur];
    if (cur === 'dropShadow' || cur === 'innerShadow') right.append(el('div', { class: 'row' }, el('label', {}, 'Blend Mode'), blendSel(o, 'blend')), C('Color', o, 'color'), S('Opacity', o, 'opacity', 0, 100, '%'), S('Angle', o, 'angle', -180, 180, '°'), S('Distance', o, 'distance', 0, 1000, 'px'), ...(cur === 'dropShadow' ? [S('Spread', o, 'spread', 0, 100, '%')] : []), S('Size', o, 'size', 0, 250, 'px'));
    if (cur === 'outerGlow') right.append(el('div', { class: 'row' }, el('label', {}, 'Blend Mode'), blendSel(o, 'blend')), C('Color', o, 'color'), S('Opacity', o, 'opacity', 0, 100, '%'), S('Spread', o, 'spread', 0, 100, '%'), S('Size', o, 'size', 0, 250, 'px'));
    if (cur === 'stroke') right.append(S('Size', o, 'size', 1, 250, 'px'), el('div', { class: 'row' }, el('label', {}, 'Position'), selectEl([['outside', 'Outside'], ['inside', 'Inside'], ['center', 'Center']], o.position, (v) => { o.position = v; live(); })), S('Opacity', o, 'opacity', 0, 100, '%'), C('Color', o, 'color'));
    if (cur === 'colorOverlay') right.append(el('div', { class: 'row' }, el('label', {}, 'Blend Mode'), blendSel(o, 'blend')), C('Color', o, 'color'), S('Opacity', o, 'opacity', 0, 100, '%'));
    if (cur === 'gradientOverlay') right.append(el('div', { class: 'row' }, el('label', {}, 'Blend Mode'), blendSel(o, 'blend')), S('Opacity', o, 'opacity', 0, 100, '%'), C('From', o.stops[0], 'color'), C('To', o.stops[o.stops.length - 1], 'color'), S('Angle', o, 'angle', -180, 180, '°'));
  };
  drawLeft(); drawRight(); live();
  const r = await modal({ title: 'Layer Style', body: el('div', { style: { display: 'flex', gap: '14px' } }, left, right), buttons: [{ label: 'Cancel', value: null }, { label: 'OK', value: true, primary: true }] });
  if (!r) { L.effects = orig.effects; L.opacity = orig.opacity; L.fillOpacity = orig.fillOpacity; L.blend = orig.blend; live(); return false; }
  if (!Object.values(L.effects).some(f => f.enabled)) L.effects = null;
  doc.commit('Layer Style', 'fx');
  return true;
}
