// Select menu commands: Color Range, Select and Mask, Modify, Grow and Similar, Subject and Sky.
import { D, hasDoc, hasSel, cloneLayer, maskForSelection, aiProgressRunner, numPrompt } from './shared.js';
import { app, cmd, defineCommands } from '../state.js';
import { el, createCanvas, ctx2d, cloneCanvas, clamp } from '../util.js';
import { modal, confirmBox, sliderRow, selectEl, checkEl } from '../ui/common.js';
import { allSel, invertSel, featherCanvas, growSel, borderSel, smoothSel, selFromMask, selToMask, colorRange, magicWand } from '../doc/selection.js';
import { requestDraw } from '../view/viewport.js';

defineCommands({
  // Select
  selectAll: { enabled: hasDoc, run: () => { const d = D(); d.setSelection(allSel(d)); d.commit('Select All', 'marqueeRect'); } },
  deselect: { enabled: hasSel, run: () => { const d = D(); d.setSelection(null); d.commit('Deselect', 'marqueeRect'); } },
  reselect: { enabled: () => !!D()?.lastSelection, run: () => { const d = D(); d.setSelection(cloneCanvas(d.lastSelection)); d.commit('Reselect', 'marqueeRect'); } },
  inverse: { enabled: hasSel, run: () => { const d = D(); d.setSelection(invertSel(d)); d.commit('Inverse', 'marqueeRect'); } },
  selectSubject: { enabled: hasDoc, run: async () => { const d = D(); await aiProgressRunner('Selecting subject…', async (prog) => { const m = await app.ai.selectSubject(d, { sampleAll: true, onProgress: prog }); if (!m) return; d.setSelection(selFromMask(d, m)); d.commit('Select Subject', 'subject'); }); } },
  selectSky: { enabled: hasDoc, run: async () => { const d = D(); await aiProgressRunner('Selecting sky…', async (prog) => { const m = await app.ai.selectSky(d, prog); if (!m) return; d.setSelection(selFromMask(d, m)); d.commit('Select Sky', 'sky'); }); } },
  colorRange: { enabled: hasDoc, run: () => colorRangeDialog() },
  modifySel: { enabled: hasSel, run: async (kind) => {
    const d = D();
    const spec = { border: ['Border', 'Width:', 10, 1, 200], smooth: ['Smooth Selection', 'Sample Radius:', 5, 1, 500], expand: ['Expand Selection', 'Expand By:', 5, 1, 500], contract: ['Contract Selection', 'Contract By:', 5, 1, 500], feather: ['Feather Selection', 'Feather Radius:', 5, 0.1, 1000] }[kind];
    const v = await numPrompt(spec[1], spec[2], spec[3], spec[4], 'pixels', spec[0]); if (v == null) return;
    const s = kind === 'border' ? borderSel(d, v) : kind === 'smooth' ? smoothSel(d, v) : kind === 'expand' ? growSel(d, v) : kind === 'contract' ? growSel(d, -v) : featherCanvas(d.selection, v);
    d.setSelection(s); d.commit(spec[0], 'marqueeRect');
  } },
  grow: { enabled: hasSel, run: () => growSimilar(true) },
  similar: { enabled: hasSel, run: () => growSimilar(false) },
  selectAndMask: { enabled: hasDoc, run: () => selectAndMaskDialog() },
  quickMask: { enabled: hasDoc, run: () => { const d = D(); d.quickMask = !d.quickMask; if (!d.quickMask && d.selection) d.setSelection(d.selection); d.invalidate(); app.emit('quickmask'); requestDraw(); } },

});

async function growSimilar(contiguous) {
  const d = D(); const comp = d.render(); const id = ctx2d(comp).getImageData(0, 0, d.width, d.height);
  const m = selToMask(d.selection); const acc = new Uint8Array(m.length);
  // sample a few seed points from the selection and union their wands
  const seeds = []; for (let i = 0; i < m.length && seeds.length < 400; i += Math.max(1, Math.floor(m.length / 4000))) if (m[i] > 127) seeds.push(i);
  const tol = app.opts.magicWand?.tolerance ?? 32;
  for (const s of seeds) { if (acc[s] && contiguous) continue; const w = magicWand(id, d.width, d.height, s % d.width, Math.floor(s / d.width), { tolerance: tol, contiguous, antiAlias: true }); for (let k = 0; k < w.length; k++) if (w[k] > acc[k]) acc[k] = w[k]; if (!contiguous) break; }
  for (let k = 0; k < m.length; k++) acc[k] = Math.max(acc[k], m[k]);
  d.setSelection(selFromMask(d, acc)); d.commit(contiguous ? 'Grow' : 'Similar', 'magicWand');
}
async function colorRangeDialog() {
  const d = D(); const comp = d.render(true); const s = Math.min(1, 240 / Math.max(d.width, d.height));
  const small = createCanvas(Math.max(1, Math.round(d.width * s)), Math.max(1, Math.round(d.height * s))); ctx2d(small).drawImage(comp, 0, 0, small.width, small.height);
  let color = app.fg, fuzz = 40, inv = false, mode = 'sampled';
  const pv = el('canvas', { width: small.width, height: small.height, style: { background: '#000', cursor: 'crosshair', border: '1px solid #111' } });
  const draw = () => {
    const id = ctx2d(small).getImageData(0, 0, small.width, small.height);
    const m = mode === 'sampled' ? colorRange(id, small.width, small.height, color, fuzz, inv) : toneRange(id, mode, inv);
    const g = ctx2d(pv), o = g.createImageData(small.width, small.height); for (let i = 0; i < m.length; i++) { o.data[i * 4] = o.data[i * 4 + 1] = o.data[i * 4 + 2] = m[i]; o.data[i * 4 + 3] = 255; } g.putImageData(o, 0, 0);
  };
  pv.onclick = (e) => { const r = pv.getBoundingClientRect(); const px = ctx2d(small).getImageData(Math.floor((e.clientX - r.left) * small.width / r.width), Math.floor((e.clientY - r.top) * small.height / r.height), 1, 1).data; color = '#' + [px[0], px[1], px[2]].map(v => v.toString(16).padStart(2, '0')).join(''); sw.style.background = color; draw(); };
  const sw = el('span', { style: { display: 'inline-block', width: '20px', height: '20px', background: color, border: '1px solid #888' } });
  const body = el('div', { style: { display: 'flex', gap: '14px' } }, el('div', { style: { display: 'flex', flexDirection: 'column', gap: '10px', width: '280px' } },
    el('div', { class: 'row' }, el('label', {}, 'Select:'), selectEl([['sampled', 'Sampled Colors'], ['highlights', 'Highlights'], ['midtones', 'Midtones'], ['shadows', 'Shadows'], ['skin', 'Skin Tones']], mode, (v) => { mode = v; draw(); })),
    el('div', { class: 'row' }, el('label', {}, 'Color:'), sw, el('span', { class: 'muted' }, 'click preview to sample')),
    sliderRow({ label: 'Fuzziness:', value: fuzz, min: 0, max: 200, onInput: (v) => { fuzz = v; draw(); } }), checkEl('Invert', false, (v) => { inv = v; draw(); })), pv);
  draw();
  if (!(await modal({ title: 'Color Range', body }))) return;
  const id = ctx2d(comp).getImageData(0, 0, d.width, d.height);
  const m = mode === 'sampled' ? colorRange(id, d.width, d.height, color, fuzz, inv) : toneRange(id, mode, inv);
  d.setSelection(selFromMask(d, m)); d.commit('Color Range', 'magicWand');
}
function toneRange(img, mode, inv) {
  const d = img.data, out = new Uint8Array(d.length / 4);
  for (let i = 0; i < out.length; i++) {
    const r = d[i * 4], g = d[i * 4 + 1], b = d[i * 4 + 2], l = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
    let v;
    if (mode === 'highlights') v = clamp((l - 0.6) / 0.25, 0, 1);
    else if (mode === 'shadows') v = clamp((0.4 - l) / 0.25, 0, 1);
    else if (mode === 'midtones') v = clamp(1 - Math.abs(l - 0.5) / 0.3, 0, 1);
    else { const isSkin = r > 95 && g > 40 && b > 20 && r > g && r > b && (r - Math.min(g, b)) > 15 && Math.abs(r - g) > 15; v = isSkin ? 1 : 0; }
    out[i] = (inv ? 1 - v : v) * 255;
  }
  return out;
}
async function selectAndMaskDialog() {
  const d = D();
  if (!d.selection) { const go = await confirmBox('Select and Mask works on a selection. Start with Select Subject?', 'Select Subject'); if (!go) return; await cmd('selectSubject'); if (!d.selection) return; }
  const orig = cloneCanvas(d.selection);
  let smooth = 0, feather = 0, contrast = 0, shift = 0, output = 'selection';
  const apply = () => {
    let c = cloneCanvas(orig);
    if (smooth > 0) { c = featherCanvas(c, smooth * 2); hardenSoft(c, 0.5); }
    if (shift) { d.selection = c; c = growSel(d, shift / 100 * 20) || c; }
    if (feather > 0) c = featherCanvas(c, feather);
    if (contrast > 0) hardenSoft(c, contrast / 100);
    d.selection = c; d.selRev++; app.emit('selection');
    return c;
  };
  const body = el('div', { style: { width: '380px' } },
    el('div', { class: 'note' }, 'Refine the selection edge. The canvas updates live.'),
    sliderRow({ label: 'Smooth', value: 0, min: 0, max: 100, onInput: (v) => { smooth = v; apply(); } }),
    sliderRow({ label: 'Feather', value: 0, min: 0, max: 250, step: 0.1, unit: 'px', onInput: (v) => { feather = v; apply(); } }),
    sliderRow({ label: 'Contrast', value: 0, min: 0, max: 100, unit: '%', onInput: (v) => { contrast = v; apply(); } }),
    sliderRow({ label: 'Shift Edge', value: 0, min: -100, max: 100, unit: '%', onInput: (v) => { shift = v; apply(); } }),
    el('div', { class: 'row' }, el('label', {}, 'Output To'), selectEl([['selection', 'Selection'], ['mask', 'Layer Mask'], ['newLayer', 'New Layer'], ['newLayerMask', 'New Layer with Layer Mask']], output, (v) => output = v)),
    el('div', { class: 'btnrow' }, el('button', { class: 'btn', onclick: () => cmd('selectSubject') }, 'Select Subject')));
  const ok = await modal({ title: 'Select and Mask', body });
  if (!ok) { d.selection = orig; d.selRev++; app.emit('selection'); return; }
  const c = apply();
  d.setSelection(c);
  if (output === 'selection') d.commit('Select and Mask', 'marqueeRect');
  else if (output === 'mask') await maskForSelection(d, 'revealSel');
  else {
    const L = d.active; if (!L || L.kind !== 'pixel') { d.commit('Select and Mask', 'marqueeRect'); return; }
    const n = cloneLayer(d, L); n.name = L.name + ' copy';
    const p = d.parentList(L.id); p.list.splice(p.index + 1, 0, n); L.visible = false; L.touch(); d.setActive(n.id);
    if (output === 'newLayer') { const g = ctx2d(n.canvas); g.globalCompositeOperation = 'destination-in'; g.drawImage(c, -n.x, -n.y); n.touch(true); d.setSelection(null); d.commit('Select and Mask', 'marqueeRect'); }
    else { n.mask = { canvas: cloneCanvas(c), x: 0, y: 0, def: 0, enabled: true, linked: true }; n.maskRev++; d.setSelection(null); d.commit('Select and Mask', 'mask'); }
  }
}
function hardenSoft(c, k) { const g = ctx2d(c), id = g.getImageData(0, 0, c.width, c.height), d = id.data; const s = 1 + k * 8; for (let i = 3; i < d.length; i += 4) d[i] = clamp((d[i] / 255 - 0.5) * s * 255 + 127.5, 0, 255); g.putImageData(id, 0, 0); }
