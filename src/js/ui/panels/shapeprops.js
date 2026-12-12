// Properties panel section for shape layers: live shape properties (size, corner radii, sides, star ratio),
// appearance (fill, stroke, stroke options) and path operations. properties.js passes in its shared helpers.
import { app, cmd } from '../../state.js';
import { el, debounce } from '../../util.js';
import { ICONS } from '../../icons.js';
import { checkEl, sliderRow, numField, colorEl, selectEl } from '../common.js';
import { editableLive, setLive, strokeStyle } from '../../doc/shapes.js';
import { components, shapeDataSubpaths, STROKE_PRESETS } from '../../engine/vector.js';
import { strokeOptionsDialog, strokePresetName } from '../shapeoptions.js';

const LIVE_TITLES = { rect: 'Rectangle', ellipse: 'Ellipse', polygon: 'Polygon', star: 'Star', triangle: 'Triangle', line: 'Line' };

export function shapeProps(w, d, L, { h4, transformRows }) {
  const s = L.data;
  const commit = debounce(() => d.commit('Shape Properties', 'rect'), 350);
  const live = (v, k) => { s[k] = v; L.touch(); d.invalidate(); };
  const ch = (k, v) => { live(v, k); commit(); };

  // ---------- live shape ----------
  // with several live components, edit the one selected with the Path Selection or Direct Selection tool
  const selTool = (app.tool === 'pathSelect' || app.tool === 'directSelect') ? app.tools[app.tool] : null;
  const picked = selTool && selTool.sel && selTool.sel.size ? Number([...selTool.sel][0].split(':')[0]) : null;
  const ed = editableLive(s, picked);
  w.append(h4(ICONS.rect, ed ? 'Live Shape Properties' : 'Shape Properties'));
  if (ed && ed.live.shape !== 'line') {
    const lv = { ...ed.live };
    const apply = (final) => { setLive(s, ed.index, lv); L.touch(); d.invalidate(); if (final) commit(); };
    w.append(el('div', { class: 'muted', style: { margin: '2px 0 6px' } }, LIVE_TITLES[lv.shape === 'polygon' && lv.sides === 3 && (lv.inner ?? 1) >= 1 ? 'triangle' : lv.shape] || 'Shape'));
    const sign = (v) => Math.sign(v || 1);
    const sizeRow = [
      numField({ label: 'W', value: Math.round(Math.abs(lv.w) * 100) / 100, min: 1, max: 30000, unit: 'px', width: 64, onChange: (v) => { lv.w = v * sign(lv.w); apply(true); } }),
      numField({ label: 'H', value: Math.round(Math.abs(lv.h) * 100) / 100, min: 1, max: 30000, unit: 'px', width: 64, onChange: (v) => { lv.h = v * sign(lv.h); apply(true); } }),
    ];
    if (ed.index >= 0) {
      // components of a path layer also show their position inside the layer
      sizeRow.push(numField({ label: 'X', value: Math.round(Math.min(lv.x, lv.x + lv.w) * 100) / 100, width: 64, unit: 'px', onChange: (v) => { lv.x += v - Math.min(lv.x, lv.x + lv.w); apply(true); } }));
      sizeRow.push(numField({ label: 'Y', value: Math.round(Math.min(lv.y, lv.y + lv.h) * 100) / 100, width: 64, unit: 'px', onChange: (v) => { lv.y += v - Math.min(lv.y, lv.y + lv.h); apply(true); } }));
    }
    w.append(el('div', { class: 'grid2' }, ...sizeRow));
    if (lv.shape === 'rect') {
      lv.radii = (lv.radii || [0, 0, 0, 0]).slice();
      let linked = lv.radii.every(r => r === lv.radii[0]);
      const names = ['Top left', 'Top right', 'Bottom right', 'Bottom left'];
      const fields = lv.radii.map((r, k) => numField({ label: names[k].split(' ').map(x => x[0].toUpperCase()).join(''), value: Math.round(r * 100) / 100, min: 0, max: 30000, unit: 'px', width: 56, onChange: (v) => { if (linked) lv.radii = [v, v, v, v]; else lv.radii[k] = v; apply(true); if (linked) fields.forEach(f => { const inp = f.querySelector ? f.querySelector('input') : null; if (inp) inp.value = v; }); } }));
      fields.forEach((f, k) => { f.title = names[k] + ' corner radius'; f.dataset.corner = String(k); });
      w.append(el('div', { class: 'row' }, el('label', {}, 'Corner radii'), checkEl('Link', linked, (v) => { linked = v; })));
      w.append(el('div', { class: 'grid2', 'data-role': 'corner-radii' }, ...fields));
    }
    if (lv.shape === 'polygon' || lv.shape === 'star') {
      const isStar = lv.shape === 'star';
      w.append(sliderRow({ label: isStar ? 'Points' : 'Number of sides', value: lv.sides || 5, min: 3, max: 100, onInput: (v) => { lv.sides = v; apply(false); }, onChange: (v) => { lv.sides = v; apply(true); } }));
      w.append(sliderRow({ label: isStar ? 'Indent' : 'Star ratio', value: Math.round((lv.inner ?? (isStar ? 0.5 : 1)) * 100), min: 1, max: isStar ? 99 : 100, unit: '%', onInput: (v) => { lv.inner = v / 100; apply(false); }, onChange: (v) => { lv.inner = v / 100; apply(true); } }));
      w.append(sliderRow({ label: 'Corner radius', value: lv.cornerRadius || 0, min: 0, max: 1000, unit: 'px', onInput: (v) => { lv.cornerRadius = v; apply(false); }, onChange: (v) => { lv.cornerRadius = v; apply(true); } }));
    }
  }

  // ---------- appearance ----------
  w.append(h4(null, 'Appearance'));
  w.append(el('div', { class: 'row' }, el('label', {}, 'Fill'), colorEl(s.fill || '#000000', (v) => ch('fill', v), (v) => live(v, 'fill')), checkEl('None', !s.fill, (v) => ch('fill', v ? null : app.fg))));
  w.append(el('div', { class: 'row' }, el('label', {}, 'Stroke'), colorEl(s.stroke || '#000000', (v) => ch('stroke', v), (v) => live(v, 'stroke')), checkEl('None', !s.stroke, (v) => ch('stroke', v ? null : '#000000'))));
  w.append(sliderRow({ label: 'Stroke width', value: s.strokeWidth || 0, min: 0, max: 200, step: 0.5, unit: 'px', onInput: (v) => live(v, 'strokeWidth'), onChange: (v) => ch('strokeWidth', v) }));
  const st = strokeStyle(s);
  const presetSel = selectEl([...STROKE_PRESETS.map(p => [p.name, p.name]), ['Custom', 'Custom']], strokePresetName(st), (v) => {
    const p = STROKE_PRESETS.find(x => x.name === v); if (!p) return;
    s.lineCap = p.lineCap; ch('dashes', p.dashes ? p.dashes.slice() : null);
  });
  w.append(el('div', { class: 'row' }, el('label', {}, 'Stroke type'), presetSel));
  w.append(el('div', { class: 'row' }, el('label', {}, 'Align'), selectEl([['inside', 'Inside'], ['center', 'Center'], ['outside', 'Outside']], st.align, (v) => ch('strokeAlign', v))));
  w.append(el('div', { class: 'row' }, el('label', {}, 'Caps'), selectEl([['butt', 'Butt'], ['round', 'Round'], ['square', 'Square']], st.cap, (v) => ch('lineCap', v))));
  w.append(el('div', { class: 'row' }, el('label', {}, 'Corners'), selectEl([['miter', 'Miter'], ['round', 'Round'], ['bevel', 'Bevel']], st.join, (v) => ch('lineJoin', v))));
  w.append(el('div', { class: 'btnrow' }, el('button', { class: 'btn', onclick: async () => {
    const r = await strokeOptionsDialog({ strokeAlign: st.align, lineCap: st.cap, lineJoin: st.join, dashes: st.dashes });
    if (!r) return;
    s.strokeAlign = r.strokeAlign; s.lineCap = r.lineCap; s.lineJoin = r.lineJoin; s.dashes = r.dashes; delete s.dash;
    L.touch(); d.invalidate(); d.commit('Shape Properties', 'rect');
  } }, 'More Options…')));

  // ---------- path operations ----------
  const n = components(shapeDataSubpaths(s)).length;
  if (n > 1) {
    w.append(h4(null, 'Path Operations'));
    w.append(el('div', { class: 'muted' }, n + ' shape components'));
    w.append(el('div', { class: 'btnrow' }, el('button', { class: 'btn', onclick: () => cmd('mergeShapeComponents') }, el('span', { class: 'ico', html: ICONS.opMerge }), 'Merge Shape Components')));
  }
  transformRows(w, d, L);
}
