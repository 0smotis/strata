// Shape and vector commands: Define Custom Shape, Merge Shape Components, Combine Shapes, path operations on
// selected components, Distribute, and aligning or distributing path components.
import { D, hasDoc, moveRaw, boundsOf, record } from './shared.js';
import { app, defineCommands } from '../state.js';
import { toast, promptBox } from '../ui/common.js';
import { applyTx, invTx } from '../doc/document.js';
import { mergeShapeData, toPathData } from '../doc/shapes.js';
import { activePathRecord, pathTarget } from '../tools/pen.js';
import { addUserShape } from '../tools/shape.js';
import { shapeDataSubpaths, mapSubpaths, appendComponent, components, distributeOffsets, alignOffsets, unionRect, subpathsBounds, translateSubpaths } from '../engine/vector.js';

const activeShape = () => { const L = app.doc?.active; return L && L.kind === 'shape' ? L : null; };
const selectedLayers = (d) => [...d.selectedIds].map(id => d.find(id)).filter(Boolean);
const isTranslate = (m) => m[0] === 1 && m[1] === 0 && m[2] === 0 && m[3] === 1;

// Subpaths of the active shape layer, path or vector mask, in document coordinates.
function currentVectorSubpaths(d) {
  const L = d.active;
  if (L && L.kind === 'shape') return mapSubpaths(shapeDataSubpaths(L.data), (q) => applyTx(L.tx, q.x, q.y));
  const rec = activePathRecord(d);
  if (rec && rec.subpaths.length) return rec.subpaths;
  if (L && L.vmask) return L.vmask.subpaths;
  return null;
}

// Indices of the subpaths selected with the Path Selection or Direct Selection tool.
function selectedSubpathIndices() {
  const t = app.tools[app.tool];
  const sel = t && (app.tool === 'pathSelect' || app.tool === 'directSelect') ? t.sel : null;
  if (!sel || !sel.size) return [];
  return [...new Set([...sel].map(k => Number(k.split(':')[0])))].sort((a, b) => a - b);
}

// Expand selected subpaths to the whole components they belong to: [[firstIndex, lastIndex], ...]
function selectedComponentRanges(sp) {
  const idx = new Set(selectedSubpathIndices());
  const ranges = [];
  let start = 0;
  sp.forEach((s, i) => { if (i > 0 && s.op) start = i; const end = i + 1 >= sp.length || sp[i + 1].op ? i : -1; if (end >= 0) { const r = [start, end]; for (let k = start; k <= end; k++) if (idx.has(k)) { ranges.push(r); break; } } });
  return ranges;
}

export function distribute(mode) {
  const d = D();
  const ls = selectedLayers(d).filter(l => !l.locks.position && !l.locks.all);
  const rects = ls.map(l => boundsOf(d, l));
  const items = ls.map((l, k) => ({ l, r: rects[k] })).filter(x => x.r);
  if (items.length < 3) { toast('Select three or more layers to distribute.', 'err'); return; }
  const offs = distributeOffsets(items.map(x => x.r), mode);
  items.forEach((x, k) => moveRaw(x.l, Math.round(offs[k].dx), Math.round(offs[k].dy)));
  d.invalidate(); d.commit('Distribute', 'move'); record('distribute', mode);
}

// Align or distribute the selected path components (Path Selection tool), relative to their bounds or the canvas.
export function arrangeComponents(kind, mode, toCanvas = false) {
  const d = D(), t = pathTarget(d); if (!t) return;
  const sp = t.get();
  const ranges = selectedComponentRanges(sp);
  if (!ranges.length) { toast('Select path components with the Path Selection tool first.', 'err'); return; }
  const rects = ranges.map(([a, b]) => subpathsBounds(sp.slice(a, b + 1)));
  let offs;
  if (kind === 'align') {
    if (ranges.length < 2 && !toCanvas) toCanvas = true;
    offs = alignOffsets(rects, mode, toCanvas ? { x: 0, y: 0, w: d.width, h: d.height } : unionRect(rects));
  } else {
    if (ranges.length < 3) { toast('Select three or more path components to distribute.', 'err'); return; }
    offs = distributeOffsets(rects, mode);
  }
  const out = sp.slice();
  ranges.forEach(([a, b], k) => { const moved = translateSubpaths(out.slice(a, b + 1), offs[k].dx, offs[k].dy); out.splice(a, b - a + 1, ...moved); });
  t.set(out);
  d.commit(kind === 'align' ? 'Align' : 'Distribute', 'pathSelect');
}

// Change the path operation of the selected components (or, with none selected, of the last component).
export function setComponentOp(op) {
  const d = D(), t = pathTarget(d); if (!t) return false;
  const sp = t.get(); if (!sp.length) return false;
  let ranges = selectedComponentRanges(sp);
  if (!ranges.length) return false;
  if (!sp.some(s => s.op)) sp[0].op = 'combine';
  for (const [a] of ranges) sp[a].op = op;
  t.set(sp);
  d.commit('Change Path Operation', 'pen');
  return true;
}

export function mergeShapeComponents() {
  const d = D(), L = activeShape();
  if (L) {
    if (components(shapeDataSubpaths(L.data)).length < 2) { toast('There is only one shape component to merge.', ''); return; }
    try { mergeShapeData(L.data); } catch (e) { console.warn(e); toast('Could not merge the shape components.', 'err'); return; }
    L.touch(); d.invalidate(); d.commit('Merge Shape Components', 'opMerge'); record('mergeShapeComponents');
    return;
  }
  const rec = activePathRecord(d);
  if (rec && rec.subpaths.length) {
    const tmp = { shape: 'path', subpaths: rec.subpaths };
    try { mergeShapeData(tmp); } catch (e) { console.warn(e); toast('Could not merge the path components.', 'err'); return; }
    rec.subpaths = tmp.subpaths; d.emit('paths'); d.commit('Merge Shape Components', 'opMerge'); record('mergeShapeComponents');
  }
}

// Layer > Combine Shapes: put the selected shape layers into the bottom one, each as a component with op.
export function combineShapes(op) {
  const d = D();
  const order = d.all();
  const ls = selectedLayers(d).filter(l => l.kind === 'shape').sort((a, b) => order.indexOf(a) - order.indexOf(b));
  if (ls.length < 2) { toast('Select two or more shape layers to combine.', 'err'); return; }
  const base = ls[0];
  toPathData(base.data);
  const inv = invTx(base.tx);
  for (const L of ls.slice(1)) {
    const docSp = mapSubpaths(shapeDataSubpaths(L.data), (q) => applyTx(L.tx, q.x, q.y), isTranslate(L.tx) ? { scale: 1 } : null);
    const local = mapSubpaths(docSp, (q) => applyTx(inv, q.x, q.y), isTranslate(base.tx) ? { scale: 1 } : null);
    // the layer's own components keep their operations; the first one takes the chosen operation
    const comps = components(local, L.data.fillRule || 'nonzero');
    comps.forEach((c, k) => { c.subpaths[0].rule = c.rule; appendComponent(base.data.subpaths, c.subpaths, k === 0 ? op : c.op); });
    d.removeLayer(L.id);
  }
  base.touch(); d.setActive(base.id); d.invalidate();
  d.commit('Combine Shapes', 'opCombine'); record('combineShapes', op);
}

export async function defineCustomShape() {
  const d = D(), sp = currentVectorSubpaths(d);
  if (!sp || !sp.some(s => s.closed)) { toast('Could not define custom shape because no path is selected.', 'err'); return; }
  const name = await promptBox('Name:', 'Shape ' + (JSON.parse(localStorage.getItem('strata.customShapes') || '[]').length + 1), 'Shape Name');
  if (name == null) return;
  const item = addUserShape(name.trim() || 'Shape', sp.filter(s => s.closed));
  if (!item) { toast('Could not define custom shape because the path is too small.', 'err'); return; }
  app.opts.customShape.shapeId = item.id; app.emit('opts', 'customShape', 'shapeId');
  toast(`Custom shape "${item.name}" added to the Shapes panel.`, '', 2500);
}

defineCommands({
  defineCustomShape: { enabled: () => !!(app.doc && (activeShape() || activePathRecord(app.doc) || app.doc.active?.vmask)), run: defineCustomShape },
  mergeShapeComponents: { enabled: () => !!(activeShape() || (app.doc && activePathRecord(app.doc))), run: mergeShapeComponents },
  combineShapes: { enabled: () => !!app.doc && selectedLayers(app.doc).filter(l => l.kind === 'shape').length > 1, run: combineShapes },
  distribute: { enabled: () => !!app.doc && app.doc.selectedIds.size > 2, run: distribute },
  setComponentOp: { enabled: hasDoc, run: setComponentOp },
  alignComponents: { enabled: hasDoc, run: (mode, toCanvas) => arrangeComponents('align', mode, toCanvas) },
  distributeComponents: { enabled: hasDoc, run: (mode) => arrangeComponents('distribute', mode) },
});
