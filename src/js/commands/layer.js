// Layer menu commands: create, duplicate, masks, clipping, groups, arrange, align, merge.
import { D, hasDoc, hasLayer, hasSel, cloneLayer, moveRaw, boundsOf, mergeInto, maskForSelection, numPrompt, handleGenErr } from './shared.js';
import { app, cmd, defineCommands } from '../state.js';
import { createCanvas, ctx2d, cloneCanvas, alphaBounds, clamp } from '../util.js';
import { toast, confirmBox, promptBox, withBusy } from '../ui/common.js';
import { Layer } from '../doc/document.js';
import { featherCanvas, combineSel } from '../doc/selection.js';
import { rasterizeLayer } from '../tools/base.js';
import { colorPickerDialog } from '../ui/dialogs/colorpicker.js';
import { layerStyleDialog } from '../ui/dialogs/layerstyle.js';
import { defaultParams } from '../engine/adjust.js';
import { adjName } from '../ui/adjui.js';
import { cameraSource, cameraAngles, regenerate as regenerateViewpoint } from '../ai/viewpoint.js';
import { cameraAnglesDialog } from '../ui/rotateobject.js';
import { cameraPreset } from '../engine/viewpoint.js';

defineCommands({
  // Layer
  newLayer: { enabled: hasDoc, run: () => { const d = D(), L = d.newPixelLayer(); d.addLayer(L); d.commit('New Layer', 'layers'); } },
  newGroup: { enabled: hasDoc, run: () => { const d = D(), G = new Layer('group', { name: d.nextName('Group'), children: [] }); d.addLayer(G); d.commit('New Group', 'folder'); } },
  layerViaCopy: { enabled: hasLayer, run: () => layerVia(false) },
  layerViaCut: { enabled: hasSel, run: () => layerVia(true) },
  duplicateLayer: { enabled: hasLayer, run: () => { const d = D(); const ids = [...d.selectedIds]; let last; for (const id of ids) { const L = d.find(id); if (!L) continue; last = cmd('duplicateLayerObj', L, true); } if (last) d.setActive(last.id); d.commit('Duplicate Layer', 'layers'); } },
  duplicateLayerObj: { run: (L, noSelect) => { const d = D(), n = cloneLayer(d, L); const p = d.parentList(L.id); p.list.splice(p.index + 1, 0, n); if (!noSelect) d.setActive(n.id); d.invalidate(); return n; } },
  deleteLayer: { enabled: hasLayer, run: () => {
    const d = D(); const ids = [...d.selectedIds].filter(id => d.find(id)); if (!ids.length) return;
    if (d.all().filter(l => !l.children).length <= ids.length && d.layers.length <= 1 && !d.layers[0]?.children) { toast('A document must have at least one layer.', 'err'); return; }
    for (const id of ids) d.removeLayer(id);
    app.maskEdit = false; d.commit('Delete Layer', 'trash');
  } },
  convertBackground: { enabled: () => D()?.active?.locks.background, run: async () => { const d = D(), L = d.active; const n = await promptBox('Name:', 'Layer 0', 'New Layer'); if (n == null) return; L.locks = { ...L.locks, background: false, position: false }; L.name = n || 'Layer 0'; d.commit('Layer From Background', 'layers'); } },
  newFillLayer: { enabled: hasDoc, run: async (kind) => {
    const d = D();
    let data;
    if (kind === 'gradient') data = { fillType: 'gradient', stops: [{ pos: 0, color: app.fg }, { pos: 1, color: app.bg }], type: 'linear', angle: 90, scale: 100 };
    else { const c = await colorPickerDialog(app.fg, 'Pick a solid color:'); if (!c) return; data = { fillType: 'solid', color: c }; }
    const L = new Layer('fill', { name: d.nextName(kind === 'gradient' ? 'Gradient Fill' : 'Color Fill'), data });
    L.mask = maskFromSelOrFull(d); d.addLayer(L); if (d.selection) d.setSelection(null);
    d.commit('New Fill Layer', 'adjust'); app.emit('show-panel', 'properties');
  } },
  newAdjustmentLayer: { enabled: hasDoc, run: (type) => {
    const d = D();
    const L = new Layer('adjustment', { name: d.nextName(adjName(type)), data: { type, params: defaultParams(type) } });
    L.mask = maskFromSelOrFull(d); d.addLayer(L); if (d.selection) d.setSelection(null);
    app.maskEdit = false; app.emit('maskedit');
    d.commit('New ' + adjName(type) + ' Layer', 'adjust'); app.emit('show-panel', 'properties');
  } },
  addMask: { enabled: hasLayer, run: (mode = 'auto') => maskForSelection(D(), mode) },
  applyMask: { enabled: () => !!D()?.active?.mask, run: async () => {
    const d = D(), L = d.active;
    if (L.kind !== 'pixel') { if (!(await confirmBox('The layer must be rasterized to apply the mask. Continue?'))) return; rasterizeLayer(d, L); }
    const b = { x: L.x, y: L.y, w: L.canvas.width, h: L.canvas.height }, g = ctx2d(L.canvas);
    g.globalCompositeOperation = 'destination-in'; g.drawImage(d.maskAlpha(L, b.w, b.h, b.x, b.y), 0, 0); g.globalCompositeOperation = 'source-over';
    L.mask = null; L.touch(true); app.maskEdit = false; app.emit('maskedit'); d.commit('Apply Layer Mask', 'mask');
  } },
  deleteMask: { enabled: () => !!D()?.active?.mask, run: () => { const d = D(); d.active.mask = null; d.active.touch(); app.maskEdit = false; app.emit('maskedit'); d.commit('Delete Layer Mask', 'trash'); } },
  toggleMask: { enabled: () => !!D()?.active?.mask, run: () => { const d = D(), m = d.active.mask; m.enabled = m.enabled === false; d.active.touch(); d.commit(m.enabled ? 'Enable Layer Mask' : 'Disable Layer Mask', 'mask'); } },
  invertMask: { enabled: () => !!D()?.active?.mask, run: () => { const d = D(), L = d.active, m = L.mask; const n = createCanvas(m.canvas.width, m.canvas.height), g = ctx2d(n); g.fillStyle = '#fff'; g.fillRect(0, 0, n.width, n.height); g.globalCompositeOperation = 'destination-out'; g.drawImage(m.canvas, 0, 0); m.canvas = n; m.def = 255 - m.def; L.maskRev++; L.touch(); d.commit('Invert', 'invert'); } },
  maskFeather: { enabled: () => !!D()?.active?.mask, run: async () => { const d = D(), L = d.active, m = L.mask; const r = await numPrompt('Feather Radius:', 5, 0.1, 1000, 'px'); if (r == null) return; const { ensureMaskCovers } = await import('../tools/base.js'); ensureMaskCovers(d, L); m.canvas = featherCanvas(m.canvas, r); L.maskRev++; L.touch(); d.commit('Feather Mask', 'feather'); } },
  maskFromSelection: { enabled: () => !!D()?.active?.mask && hasSel(), run: () => { const d = D(), L = d.active; L.mask = { ...L.mask, canvas: cloneCanvas(d.selection), x: 0, y: 0, def: 0 }; L.maskRev++; L.touch(); d.commit('Mask from Selection', 'mask'); } },
  loadMaskSelection: { enabled: () => !!D()?.active?.mask, run: () => { const d = D(), L = d.active; d.setSelection(d.maskAlpha(L, d.width, d.height)); d.commit('Load Selection', 'marqueeRect'); } },
  loadLayerSelection: { enabled: hasLayer, run: (id, mode = 'new') => { const d = D(), L = id ? d.find(id) : d.active; const c = d.renderLayerAlone(L, false); const s = createCanvas(d.width, d.height), g = ctx2d(s); g.drawImage(c, 0, 0); g.globalCompositeOperation = 'source-in'; g.fillStyle = '#fff'; g.fillRect(0, 0, d.width, d.height); d.setSelection(combineSel(d, s, mode)); d.commit('Load Selection', 'marqueeRect'); } },
  toggleClip: { enabled: hasLayer, run: () => { const d = D(), L = d.active, p = d.parentList(L.id); if (!L.clipped && p.index === 0) { toast('There is no layer below to clip to.', 'err'); return; } L.clipped = !L.clipped; L.touch(); d.commit(L.clipped ? 'Create Clipping Mask' : 'Release Clipping Mask', 'layers'); } },
  layerStyle: { enabled: () => { const L = D()?.active; return !!L && !L.locks.background && L.kind !== 'adjustment'; }, run: (k) => { const d = D(), L = d.active; if (L.locks.background) { toast('Convert the Background to a layer to add layer styles.', 'err'); return; } layerStyleDialog(d, L, k || 'blending'); } },
  copyStyle: { enabled: () => !!D()?.active?.effects, run: () => { app.styleClip = JSON.parse(JSON.stringify(D().active.effects)); } },
  pasteStyle: { enabled: () => !!app.styleClip && hasLayer(), run: () => { const d = D(); for (const id of d.selectedIds) { const L = d.find(id); if (L && !L.locks.background) { L.effects = JSON.parse(JSON.stringify(app.styleClip)); L.touch(); } } d.commit('Paste Layer Style', 'fx'); } },
  clearStyle: { enabled: () => !!D()?.active?.effects, run: () => { const d = D(); d.active.effects = null; d.active.touch(); d.commit('Clear Layer Style', 'fx'); } },
  rasterizeStyle: { enabled: () => !!D()?.active?.effects, run: () => { const d = D(), L = d.active, n = mergeInto(d, [L], L.name); n.opacity = L.opacity; n.blend = L.blend; const p = d.parentList(L.id); p.list[p.index] = n; d.setActive(n.id); d.commit('Rasterize Layer Style', 'raster'); } },
  rasterize: { enabled: () => D()?.active?.isVector, run: () => { const d = D(); rasterizeLayer(d, d.active); d.commit('Rasterize Layer', 'raster'); } },
  arrange: { enabled: hasLayer, run: (dir) => {
    const d = D(), L = d.active, p = d.parentList(L.id), list = p.list, i = p.index;
    if (L.locks.background) return;
    let j = { front: list.length - 1, forward: i + 1, backward: i - 1, back: 0 }[dir];
    if (list[0]?.locks.background && list[0] !== L) j = Math.max(1, j);
    j = clamp(j, 0, list.length - 1); if (j === i) return;
    list.splice(i, 1); list.splice(j, 0, L); d.invalidate(); d.commit('Arrange Layer', 'layers');
  } },
  moveLayersTo: { run: (ids, targetId, where) => {
    const d = D(); const target = d.find(targetId); if (!target || ids.includes(targetId)) return;
    const moving = ids.map(id => d.find(id)).filter(l => l && !l.locks.background);
    const isAncestor = (a, b) => a.children && (a.children.includes(b) || a.children.some(c => isAncestor(c, b)));
    if (moving.some(m => isAncestor(m, target))) return;
    for (const m of moving) { const p = d.parentList(m.id); p.list.splice(p.index, 1); }
    if (where === 'into' && target.children) target.children.push(...moving.reverse());
    else { const p = d.parentList(target.id); let idx = where === 'above' ? p.index + 1 : p.index; if (p.list[0]?.locks.background && idx === 0) idx = 1; p.list.splice(idx, 0, ...moving.reverse()); }
    d.invalidate(); d.commit('Move Layers', 'layers');
  } },
  groupLayers: { enabled: hasLayer, run: () => {
    const d = D(); const sel = d.all().filter(l => d.selectedIds.has(l.id) && !l.locks.background); if (!sel.length) return;
    const first = sel[sel.length - 1]; const p = d.parentList(first.id);
    const G = new Layer('group', { name: d.nextName('Group'), children: [] });
    const ordered = d.all().filter(l => sel.includes(l));
    for (const l of ordered) { const pp = d.parentList(l.id); pp.list.splice(pp.index, 1); }
    G.children = ordered;
    const pp = d.parentList(p.list[Math.min(p.index, p.list.length - 1)]?.id) || { list: d.layers, index: d.layers.length - 1 };
    const insertList = p.list; insertList.splice(Math.min(p.index, insertList.length), 0, G);
    d.setActive(G.id); d.commit('Group Layers', 'folder');
  } },
  ungroup: { enabled: () => !!D()?.active?.children, run: () => { const d = D(), G = d.active, p = d.parentList(G.id); p.list.splice(p.index, 1, ...G.children); d.setActive(G.children[G.children.length - 1]?.id || null); d.commit('Ungroup Layers', 'folder'); } },
  mergeDown: { enabled: hasLayer, run: () => {
    const d = D();
    if (d.selectedIds.size > 1) { const sel = d.all().filter(l => d.selectedIds.has(l.id) && !l.children); const n = mergeInto(d, sel.map(l => Object.assign(Object.create(Object.getPrototypeOf(l)), l, { visible: true })), sel[sel.length - 1].name); const top = sel[sel.length - 1]; const p = d.parentList(top.id); p.list.splice(p.index + 1, 0, n); sel.forEach(l => d.removeLayer(l.id)); d.setActive(n.id); d.commit('Merge Layers', 'layers'); return; }
    const L = d.active, p = d.parentList(L.id); const below = p.list[p.index - 1];
    if (!below) { toast('Could not merge down because there is no layer below.', 'err'); return; }
    if (below.kind === 'adjustment' || !below.visible) { toast('Could not merge down because the layer below is ' + (below.visible ? 'an adjustment layer.' : 'hidden.'), 'err'); return; }
    const n = mergeInto(d, [below, L], below.name);
    if (below.locks.background) { const bg = createCanvas(d.width, d.height), g = ctx2d(bg); g.drawImage(n.canvas, n.x, n.y); n.canvas = bg; n.x = 0; n.y = 0; n.locks = { ...below.locks }; }
    p.list.splice(p.index - 1, 2, n); d.setActive(n.id); d.commit('Merge Down', 'layers');
  } },
  mergeVisible: { enabled: hasDoc, run: () => { const d = D(); const vis = d.layers.filter(l => l.visible); if (vis.length < 2) return; const n = mergeInto(d, vis, vis[0].name); if (vis[0].locks.background) { const bg = createCanvas(d.width, d.height); ctx2d(bg).drawImage(n.canvas, n.x, n.y); n.canvas = bg; n.x = 0; n.y = 0; n.locks = { ...vis[0].locks }; } const idx = d.layers.indexOf(vis[0]); d.layers = d.layers.filter(l => !l.visible); d.layers.splice(Math.min(idx, d.layers.length), 0, n); d.setActive(n.id); d.commit('Merge Visible', 'layers'); } },
  flatten: { enabled: hasDoc, run: async () => {
    const d = D();
    if (d.all().some(l => !l.visible && !l.children) && !(await confirmBox('Discard hidden layers?', 'OK'))) return;
    const c = createCanvas(d.width, d.height), g = ctx2d(c); g.fillStyle = '#fff'; g.fillRect(0, 0, d.width, d.height); g.drawImage(d.render(true), 0, 0);
    const L = new Layer('pixel', { name: 'Background', canvas: c }); L.locks = { ...L.locks, background: true, position: true };
    d.layers = [L]; d.setActive(L.id); app.maskEdit = false; d.commit('Flatten Image', 'layers');
  } },
  stampVisible: { enabled: hasDoc, run: () => { const d = D(), n = mergeInto(d, d.layers, d.nextName('Layer')); d.addLayer(n); d.commit('Stamp Visible', 'layers'); } },
  translateActive: { enabled: hasLayer, run: (dx, dy) => { const d = D(), L = d.active; if (L.locks.position) return; moveRaw(L, Math.round(dx), Math.round(dy)); d.invalidate(); d.commit('Move', 'move'); } },
  align: { enabled: hasLayer, run: (a) => {
    const d = D(); const ls = [...d.selectedIds].map(id => d.find(id)).filter(l => l && !l.locks.position);
    const ref = d.selection ? (d.selBounds || alphaBounds(d.selection)) : ls.length > 1 ? ls.map(l => boundsOf(d, l)).filter(Boolean).reduce((A, B) => ({ x: Math.min(A.x, B.x), y: Math.min(A.y, B.y), w: Math.max(A.x + A.w, B.x + B.w) - Math.min(A.x, B.x), h: Math.max(A.y + A.h, B.y + B.h) - Math.min(A.y, B.y) })) : { x: 0, y: 0, w: d.width, h: d.height };
    for (const l of ls) { const b = boundsOf(d, l); if (!b) continue; const dx = a === 'left' ? ref.x - b.x : a === 'right' ? ref.x + ref.w - b.x - b.w : a === 'hcenter' ? ref.x + ref.w / 2 - b.x - b.w / 2 : 0; const dy = a === 'top' ? ref.y - b.y : a === 'bottom' ? ref.y + ref.h - b.y - b.h : a === 'vcenter' ? ref.y + ref.h / 2 - b.y - b.h / 2 : 0; moveRaw(l, Math.round(dx), Math.round(dy)); }
    d.invalidate(); d.commit('Align', 'move');
  } },
  selectLayerRel: { enabled: hasLayer, run: (dir) => { const d = D(), flat = d.all(); const i = flat.findIndex(l => l.id === d.activeId); const n = flat[clamp(i + dir, 0, flat.length - 1)]; if (n) d.setActive(n.id); } },
  selectAllLayers: { enabled: hasDoc, run: () => { const d = D(); d.selectedIds = new Set(d.all().filter(l => !l.locks.background).map(l => l.id)); d.emit('layers'); } },
  newCameraAnglesLayer: { enabled: hasDoc, run: (preset) => cameraAnglesCmd(preset) },
  pickVariant: { run: (id, k) => { const d = D(), L = d.find(id); if (!L?.generative) return; L.generative.index = k; L.canvas = cloneCanvas(L.generative.variants[k]); L.touch(true); d.commit('Generative Variation', 'sparkle'); } },
  generateMore: { run: async (id, prompt) => { const d = D(), L = d.find(id); if (!L?.generative) return; const G = L.generative; if (G.viewpoint) return moreViewpoints(d, L, prompt); const m = d.maskAlpha(L, d.width, d.height); const prevSel = d.selection; d.selection = m; d.selBounds = alphaBounds(m); try { await withBusy('Generating…', async (prog) => { const r = await app.ai.generativeFill(d, prompt, { count: 3, onProgress: prog }); const off = { x: r.rect.x - L.x, y: r.rect.y - L.y }; for (const v of r.variants) { const c = createCanvas(L.canvas.width, L.canvas.height); ctx2d(c).drawImage(v, off.x, off.y); G.variants.push(c); } G.prompt = prompt; G.index = G.variants.length - 1; L.canvas = cloneCanvas(G.variants[G.index]); L.touch(true); }); } catch (e) { handleGenErr(e); } finally { d.selection = prevSel; d.selBounds = prevSel ? alphaBounds(prevSel) : null; } d.commit('Generate', 'sparkle'); } },

});

function maskFromSelOrFull(d) {
  const c = createCanvas(d.width, d.height), g = ctx2d(c);
  if (d.selection) { g.drawImage(d.selection, 0, 0); return { canvas: c, x: 0, y: 0, def: 0, enabled: true, linked: true }; }
  g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
  return { canvas: c, x: 0, y: 0, def: 255, enabled: true, linked: true };
}
async function layerVia(cut) {
  const d = D(), L = d.active;
  if (L.kind !== 'pixel') { if (!d.selection) { cmd('duplicateLayer'); return; } toast('Rasterize the layer first.', 'err'); return; }
  if (!d.selection) { cmd('duplicateLayer'); return; }
  const c = createCanvas(d.width, d.height), g = ctx2d(c); g.drawImage(L.canvas, L.x, L.y); g.globalCompositeOperation = 'destination-in'; g.drawImage(d.selection, 0, 0);
  if (cut) { const lg = ctx2d(L.canvas); if (L.locks.background) { const f = createCanvas(d.width, d.height), fg = ctx2d(f); fg.fillStyle = app.bg; fg.fillRect(0, 0, d.width, d.height); fg.globalCompositeOperation = 'destination-in'; fg.drawImage(d.selection, 0, 0); lg.drawImage(f, -L.x, -L.y); } else { lg.globalCompositeOperation = 'destination-out'; lg.drawImage(d.selection, -L.x, -L.y); lg.globalCompositeOperation = 'source-over'; } L.touch(true); }
  const n = new Layer('pixel', { name: d.nextName('Layer'), canvas: c });
  d.addLayer(n); d.commit(cut ? 'Layer Via Cut' : 'Layer Via Copy', 'layers');
}

// Layer › New Camera Angles Layer. Re-renders the visible image from a preset into a new layer at
// the top of the stack; the existing layers stay as they are.
async function cameraAnglesCmd(preset) {
  const d = D();
  const source = cameraSource(d);
  const o = await cameraAnglesDialog({ source, preset: cameraPreset(preset) ? preset : null });
  if (!o) return;
  try {
    await withBusy('Generating camera angle…', async (prog) => {
      const r = await cameraAngles(d, o.preset, { count: o.count, source, onProgress: prog });
      const N = new Layer('pixel', { name: 'Camera Angles (' + cameraPreset(o.preset).label + ')' });
      N.canvas = cloneCanvas(r.variants[0]);
      N.generative = { prompt: r.prompt, variants: r.variants, index: 0, viewpoint: { type: 'camera', preset: o.preset, source } };
      const top = d.layers[d.layers.length - 1];
      d.addLayer(N, { above: top ? top.id : null });
      d.commit('New Camera Angles Layer', 'sparkle');
      app.emit('show-panel', 'properties');
    });
  } catch (e) {
    handleGenErr(e, 'Camera Angles');
  }
}

// Generate in the Properties panel for a Rotate Object or Camera Angles layer: one more variation
// from the stored source, with the (possibly edited) instruction.
async function moreViewpoints(d, L, prompt) {
  const G = L.generative;
  const title = G.viewpoint.type === 'rotate' ? 'Rotate Object' : 'Camera Angles';
  try {
    await withBusy('Generating…', async (prog) => {
      const outs = await regenerateViewpoint(G, prompt, { count: 1, onProgress: prog });
      for (const v of outs) {
        const c = createCanvas(L.canvas.width, L.canvas.height);
        ctx2d(c).drawImage(v, 0, 0, c.width, c.height);
        G.variants.push(c);
      }
      if (prompt && prompt.trim()) G.prompt = prompt;
      G.index = G.variants.length - 1;
      L.canvas = cloneCanvas(G.variants[G.index]);
      L.touch(true);
    });
  } catch (e) {
    handleGenErr(e, title);
    return;
  }
  d.commit('Generate', 'sparkle');
}
