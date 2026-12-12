// Paths commands: fill and stroke path, path to selection and back.
import { D, hasDoc, hasLayer, record } from './shared.js';
import { app, defineCommands } from '../state.js';
import { el, createCanvas, ctx2d, cloneCanvas } from '../util.js';
import { toast, modal, promptBox, sliderRow, selectEl } from '../ui/common.js';
import { buildPath2D, clonePaths, selectionToSubpaths, newPathRecord, flatten } from '../doc/paths.js';
import { featherCanvas, combineSel } from '../doc/selection.js';
import { Surface, resolveTarget } from '../tools/base.js';
import { bufferedStroke, StrokePath } from '../tools/paint.js';
import { activePathRecord, pathTarget } from '../tools/pen.js';
import { requestDraw } from '../view/viewport.js';
import { setTool } from '../ui/toolbar.js';

const hasPath = () => !!(app.doc && activePathRecord(app.doc));
const pathOrShape = () => { const d = D(); if (!d) return null; const r = activePathRecord(d); if (r && r.subpaths.length) return r.subpaths; const L = d.active; if (L?.kind === 'shape') { const t = pathTarget(d); return t ? t.get() : null; } if (L?.vmask) return L.vmask.subpaths; return null; };

// ================= Paths =================
export async function fillPath() {
  const d = D(), sp = pathOrShape(); if (!sp) { toast('There is no path to fill.', 'err'); return; }
  const t = await resolveTarget(d, { toolName: 'fill path', allowSelection: false }); if (!t) return;
  const s = new Surface(d, t), g = ctx2d(s.canvas);
  g.save(); g.translate(-s.ox, -s.oy); g.fillStyle = s.isMaskLike ? '#fff' : app.fg; g.fill(buildPath2D(sp), 'nonzero'); g.restore();
  s.commit('Fill Path', 'bucket'); record('fillPath');
}
export async function strokePath(toolId = 'brush') {
  const d = D(), sp = pathOrShape(); if (!sp) { toast('There is no path to stroke.', 'err'); return; }
  const tool = app.tools[toolId] || app.tools.brush;
  const stroke = bufferedStroke(tool, null, { colorFn: () => app.fg, erase: toolId === 'eraser', aliased: toolId === 'pencil', name: 'Stroke Path' });
  if (!stroke) return;
  const o = app.opts[tool.id];
  const path = new StrokePath({ ...o, smoothing: 0 }, (p, a) => stroke.dab(p, a));
  for (const f of flatten(sp, 24)) {
    const pts = f.closed ? [...f.poly, f.poly[0]] : f.poly;
    path.begin({ ...pts[0], pressure: 1 }); for (const p of pts.slice(1)) path.to({ ...p, pressure: 1 });
  }
  await stroke.end(); record('strokePath', toolId);
}
export function pathToSelection(feather = 0, mode = 'new') {
  const d = D(), sp = pathOrShape(); if (!sp) return;
  const c = createCanvas(d.width, d.height), g = ctx2d(c); g.fillStyle = '#fff'; g.fill(buildPath2D(sp), 'nonzero');
  d.setSelection(combineSel(d, feather > 0 ? featherCanvas(c, feather) : c, mode)); d.commit('Make Selection', 'marqueeRect'); record('pathToSelection', feather, mode);
}
async function selectionToPath(tol) {
  const d = D(); if (!d.selection) return;
  if (tol == null) { let v = 2; const r = await modal({ title: 'Make Work Path', body: sliderRow({ label: 'Tolerance:', value: 2, min: 0.5, max: 10, step: 0.5, unit: 'pixels', onInput: (x) => v = x }) }); if (!r) return; tol = v; }
  const sp = selectionToSubpaths(d.selection, tol);
  d.paths = (d.paths || []).filter(p => p.kind !== 'work');
  const rec = newPathRecord('Work Path', sp, 'work'); d.paths.push(rec); d.activePathId = rec.id;
  d.setSelection(null); d.commit('Make Work Path', 'pen'); d.emit('paths');
}
defineCommands({
  fillPath: { enabled: hasDoc, run: fillPath },
  strokePath: { enabled: hasDoc, run: (t) => strokePath(t) },
  strokePathDialog: { enabled: hasDoc, run: async () => { let t = 'brush'; const r = await modal({ title: 'Stroke Path', body: el('div', { class: 'row' }, el('label', {}, 'Tool:'), selectEl([['brush', 'Brush'], ['pencil', 'Pencil'], ['eraser', 'Eraser'], ['clone', 'Clone Stamp'], ['historyBrush', 'History Brush'], ['blurTool', 'Blur'], ['smudge', 'Smudge'], ['dodge', 'Dodge'], ['burn', 'Burn']], t, (v) => t = v)) }); if (r) strokePath(t); } },
  pathToSelection: { enabled: hasDoc, run: (f, m) => pathToSelection(f, m) },
  pathToSelectionDialog: { enabled: hasDoc, run: async () => { let f = 0, m = 'new'; const r = await modal({ title: 'Make Selection', body: el('div', {}, sliderRow({ label: 'Feather Radius:', value: 0, min: 0, max: 250, step: 0.1, unit: 'px', onInput: (v) => f = v }), el('div', { class: 'row' }, el('label', {}, 'Operation:'), selectEl([['new', 'New Selection'], ['add', 'Add to Selection'], ['subtract', 'Subtract from Selection'], ['intersect', 'Intersect with Selection']], m, (v) => m = v))) }); if (r) pathToSelection(f, m); } },
  selectionToPath: { enabled: () => !!D()?.selection, run: (t) => selectionToPath(t) },
  newPath: { enabled: hasDoc, run: () => { const d = D(); d.paths = d.paths || []; const rec = newPathRecord('Path ' + (d.paths.filter(p => p.kind !== 'work').length + 1)); d.paths.push(rec); d.activePathId = rec.id; d.commit('New Path', 'pen'); d.emit('paths'); setTool('pen'); app.opts.pen.mode = 'path'; app.emit('tool', 'pen'); } },
  savePath: { enabled: () => activePathRecord(D() || {})?.kind === 'work', run: async () => { const d = D(), r = activePathRecord(d); const n = await promptBox('Name:', 'Path ' + (d.paths.filter(p => p.kind !== 'work').length + 1), 'Save Path'); if (n == null) return; r.kind = 'saved'; r.name = n || r.name; d.commit('Save Path', 'pen'); d.emit('paths'); } },
  renamePath: { run: async (id) => { const d = D(), r = d.paths.find(p => p.id === id); if (!r) return; const n = await promptBox('Name:', r.name, 'Rename Path'); if (!n) return; r.name = n; if (r.kind === 'work') r.kind = 'saved'; d.commit('Rename Path', 'pen'); d.emit('paths'); } },
  duplicatePath: { enabled: hasPath, run: () => { const d = D(), r = activePathRecord(d); const n = newPathRecord(r.name + ' copy', clonePaths(r.subpaths)); d.paths.push(n); d.activePathId = n.id; d.commit('Duplicate Path', 'pen'); d.emit('paths'); } },
  deletePath: { enabled: hasPath, run: () => { const d = D(); d.paths = d.paths.filter(p => p.id !== d.activePathId); d.activePathId = null; d.commit('Delete Path', 'trash'); d.emit('paths'); } },
  selectPath: { run: (id) => { const d = D(); d.activePathId = id; d.emit('paths'); requestDraw(); } },
  addVectorMask: { enabled: hasLayer, run: (mode) => {
    const d = D(), L = d.active; if (L.locks.background) { toast('Convert the Background to a layer first.', 'err'); return; }
    if (L.vmask) { toast('This layer already has a vector mask.', 'err'); return; }
    const r = activePathRecord(d);
    const sp = mode !== 'reveal' && r && r.subpaths.length ? clonePaths(r.subpaths) : [{ closed: true, pts: [{ x: 0, y: 0 }, { x: d.width, y: 0 }, { x: d.width, y: d.height }, { x: 0, y: d.height }].map(p => ({ ...p, in: null, out: null, smooth: false })) }];
    if (mode === 'hide') sp.length = 0;
    L.vmask = { subpaths: sp, enabled: true }; L.touch(); d.commit('Add Vector Mask', 'mask');
  } },
  deleteVectorMask: { enabled: () => !!D()?.active?.vmask, run: () => { const d = D(); d.active.vmask = null; app.vmaskEdit = false; d.active.touch(); d.commit('Delete Vector Mask', 'trash'); } },
  toggleVectorMask: { enabled: () => !!D()?.active?.vmask, run: () => { const d = D(), v = d.active.vmask; v.enabled = v.enabled === false; d.active.touch(); d.commit(v.enabled ? 'Enable Vector Mask' : 'Disable Vector Mask', 'mask'); } },
  rasterizeVectorMask: { enabled: () => !!D()?.active?.vmask, run: () => {
    const d = D(), L = d.active; const c = createCanvas(d.width, d.height), g = ctx2d(c); g.fillStyle = '#fff'; g.fill(buildPath2D(L.vmask.subpaths));
    if (L.mask) { const m = d.maskAlpha(L, d.width, d.height); const mg = ctx2d(m); mg.globalCompositeOperation = 'destination-in'; mg.drawImage(c, 0, 0); L.mask = { ...L.mask, canvas: cloneCanvas(m), x: 0, y: 0, def: 0 }; }
    else L.mask = { canvas: c, x: 0, y: 0, def: 0, enabled: true, linked: true };
    L.vmask = null; L.maskRev++; L.touch(); d.commit('Rasterize Vector Mask', 'mask');
  } },
  editVectorMask: { enabled: () => !!D()?.active?.vmask, run: () => { app.vmaskEdit = true; app.maskEdit = false; app.emit('maskedit'); setTool('directSelect'); } },
});
