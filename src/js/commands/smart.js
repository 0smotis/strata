// Smart Object commands.
import { D, hasLayer, addDoc, cloneLayer, boundsOf, smartFilterEdit } from './shared.js';
import { app, cmd, defineCommands, setActiveDoc } from '../state.js';
import { el, cloneCanvas } from '../util.js';
import { toast, modal, sliderRow, selectEl } from '../ui/common.js';
import { Layer, Document, refreshVector } from '../doc/document.js';
import { transformPaths } from '../doc/paths.js';
import { openBytes, exportBytes, basename } from '../doc/io.js';

// ================= Smart Objects =================
defineCommands({
  convertToSmart: { enabled: hasLayer, run: () => {
    const d = D(); const sel = d.all().filter(l => d.selectedIds.has(l.id) && !l.locks.background);
    if (!sel.length) { toast('Convert the Background to a layer first.', 'err'); return; }
    let b = null; for (const l of sel) { const lb = boundsOf(d, l); if (lb) b = b ? { x: Math.min(b.x, lb.x), y: Math.min(b.y, lb.y), w: Math.max(b.x + b.w, lb.x + lb.w) - Math.min(b.x, lb.x), h: Math.max(b.y + b.h, lb.y + lb.h) - Math.min(b.y, lb.y) } : lb; }
    if (!b) b = { x: 0, y: 0, w: d.width, h: d.height };
    const top = sel[sel.length - 1];
    const nd = new Document(b.w, b.h, { name: top.name + '.psb', resolution: d.resolution });
    nd.layers = sel.map(l => { const c = cloneLayer(d, l); c.name = l.name; return c; });
    const shift = (L) => { if (L.children) L.children.forEach(shift); if (L.kind === 'pixel') { L.x -= b.x; L.y -= b.y; } if (L.tx) { L.tx[4] -= b.x; L.tx[5] -= b.y; } if (L.mask) { L.mask.x -= b.x; L.mask.y -= b.y; } if (L.vmask) transformPaths(L.vmask.subpaths, (q) => ({ x: q.x - b.x, y: q.y - b.y })); L.touch(true); };
    nd.layers.forEach(shift);
    for (const l of nd.all()) if (l.kind === 'fill') refreshVector(l, nd);
    nd.activeId = nd.layers[nd.layers.length - 1].id; nd.commit('Open'); nd.dirty = false;
    const cache = cloneCanvas(nd.render(true));
    const S = new Layer('smart', { name: top.name, smart: { doc: nd, cache, ver: 1, name: top.name }, tx: [1, 0, 0, 1, b.x, b.y] });
    const p = d.parentList(top.id); p.list.splice(p.index + 1, 0, S);
    for (const l of sel) d.removeLayer(l.id);
    d.setActive(S.id); d.commit('Convert to Smart Object', 'layers');
  } },
  editContents: { enabled: () => D()?.active?.kind === 'smart', run: () => {
    const d = D(), L = d.active, nd = L.smart.doc;
    const open = app.docs.find(x => x === nd);
    nd.parentLink = { doc: d, layerId: L.id };
    if (open) { setActiveDoc(nd); return; }
    nd.name = (L.smart.name || L.name) + '.psb';
    addDoc(nd);
    toast('Edit the contents, then press Ctrl+S to update the Smart Object.', '', 5000);
  } },
  newSmartViaCopy: { enabled: () => D()?.active?.kind === 'smart', run: () => {
    const d = D(), L = d.active; const nd = new Document(L.smart.doc.width, L.smart.doc.height, { name: L.name + ' copy.psb' });
    nd.layers = L.smart.doc.layers.map(l => { const c = cloneLayer(L.smart.doc, l); c.name = l.name; return c; }); nd.activeId = nd.layers[nd.layers.length - 1]?.id; nd.commit('Open'); nd.dirty = false;
    const n = new Layer('smart', { name: L.name + ' copy', smart: { doc: nd, cache: cloneCanvas(L.smart.cache), ver: 1, name: L.name + ' copy' }, tx: [...L.tx], smartFilters: L.smartFilters ? JSON.parse(JSON.stringify(L.smartFilters)) : null });
    const p = d.parentList(L.id); p.list.splice(p.index + 1, 0, n); d.setActive(n.id); d.commit('New Smart Object via Copy', 'layers');
  } },
  replaceContents: { enabled: () => D()?.active?.kind === 'smart', run: async () => {
    const d = D(), L = d.active; const ps = await window.host.openDialog({ title: 'Replace Contents', multi: false }); if (!ps.length) return;
    const bytes = await window.host.readFile(ps[0]); const nd = await openBytes(bytes, basename(ps[0]));
    const c = nd.render(true); const sx = L.smart.cache.width / c.width, sy = L.smart.cache.height / c.height;
    L.smart = { doc: nd, cache: cloneCanvas(c), ver: (L.smart.ver || 1) + 1, name: basename(ps[0]).replace(/\.[^.]+$/, '') };
    L.tx = [L.tx[0] * sx, L.tx[1] * sx, L.tx[2] * sy, L.tx[3] * sy, L.tx[4], L.tx[5]]; L.touch(true); d.commit('Replace Contents', 'layers');
  } },
  exportContents: { enabled: () => D()?.active?.kind === 'smart', run: async () => {
    const L = D().active; const p = await window.host.saveDialog({ title: 'Export Contents', defaultPath: (L.smart.name || L.name) + '.psd', filters: [{ name: 'Photoshop', extensions: ['psd'] }, { name: 'PNG', extensions: ['png'] }] }); if (!p) return;
    const { savePsdBytes } = await import('../doc/io.js');
    await window.host.writeFile(p, /\.png$/i.test(p) ? await exportBytes(L.smart.doc, 'png') : savePsdBytes(L.smart.doc)); toast('Exported ' + basename(p), 'ok');
  } },
  resetTransform: { enabled: () => D()?.active?.kind === 'smart', run: () => { const d = D(), L = d.active, b = L.bounds(); const cx = b ? b.x + b.w / 2 : 0, cy = b ? b.y + b.h / 2 : 0; L.tx = [1, 0, 0, 1, Math.round(cx - L.smart.cache.width / 2), Math.round(cy - L.smart.cache.height / 2)]; L.touch(); d.commit('Reset Transform', 'transform'); } },
  toggleSmartFilters: { enabled: () => !!D()?.active?.smartFilters, run: () => { const d = D(), L = d.active; L.smartFiltersVisible = L.smartFiltersVisible === false; L.touch(); d.commit('Smart Filters Visibility', 'eye'); } },
  toggleSmartFilter: { run: (id, k) => { const d = D(), L = d.find(id); const f = L?.smartFilters?.[k]; if (!f) return; f.enabled = f.enabled === false; L.touch(); d.commit(f.enabled ? 'Show Filter' : 'Hide Filter', 'eye'); } },
  editSmartFilter: { run: (id, k) => { const d = D(), L = d.find(id); if (L) smartFilterEdit(d, L, k); } },
  deleteSmartFilter: { run: (id, k) => { const d = D(), L = d.find(id); if (!L?.smartFilters) return; L.smartFilters.splice(k, 1); if (!L.smartFilters.length) L.smartFilters = null; L.touch(); d.commit('Delete Smart Filter', 'trash'); } },
  clearSmartFilters: { enabled: () => !!D()?.active?.smartFilters, run: () => { const d = D(); d.active.smartFilters = null; d.active.filterMask = null; d.active.touch(); d.commit('Clear Smart Filters', 'trash'); } },
  smartFilterBlending: { run: async (id, k) => {
    const d = D(), L = d.find(id), f = L?.smartFilters?.[k]; if (!f) return;
    const old = { blend: f.blend, opacity: f.opacity };
    const live = () => { L.touch(); d.invalidate(); };
    const { BLEND_MODES } = await import('../doc/blend.js');
    const body = el('div', {}, el('div', { class: 'row' }, el('label', {}, 'Mode:'), selectEl(BLEND_MODES.map(m => m || null), f.blend || 'normal', (v) => { f.blend = v; live(); })), sliderRow({ label: 'Opacity:', value: f.opacity ?? 100, min: 0, max: 100, unit: '%', onInput: (v) => { f.opacity = v; live(); } }));
    if (!(await modal({ title: 'Blending Options (Smart Filter)', body }))) { Object.assign(f, old); live(); return; }
    d.commit('Smart Filter Blending', 'liquify');
  } },
  rasterizeSmart: { enabled: () => D()?.active?.kind === 'smart', run: () => cmd('rasterize') },
});

// ================= Rename Smart Object (P1.18) =================
// A Smart Object's layer name and the name of its embedded contents (shown on the contents tab
// and used as the .psb name when saving) are kept together: renaming either renames both.
function smartTarget(id) {
  const d = D();
  if (!d) return null;
  if (id) {
    const L = d.find(id);
    return L?.kind === 'smart' ? { doc: d, layer: L } : null;
  }
  if (d.active?.kind === 'smart') return { doc: d, layer: d.active };
  // the active document is the contents tab of a Smart Object
  const link = d.parentLink;
  const parent = link && app.docs.includes(link.doc) ? link.doc : null;
  const L = parent?.find(link.layerId);
  return L?.kind === 'smart' && L.smart.doc === d ? { doc: parent, layer: L } : null;
}

export function renameSmartObject(d, L, name) {
  name = String(name || '').trim().replace(/\.(psb|psd)$/i, '');
  if (!name || (name === L.name && name === L.smart.name)) return false;
  L.name = name;
  L.userNamed = true;
  L.smart.name = name;
  L.touch();
  const nd = L.smart.doc;
  if (nd) {
    nd.name = name + '.psb';
    app.emit('doc-meta');
  }
  watchSmartNames(d);
  d.commit('Rename Layer', 'layers');
  return true;
}

// After undo or redo in the parent document, an open contents tab follows the restored name.
function watchSmartNames(d) {
  if (d._smartNameSync) return;
  d._smartNameSync = true;
  d.on('history', () => {
    let changed = false;
    for (const l of d.all()) {
      const nd = l.kind === 'smart' ? l.smart?.doc : null;
      if (!nd || !l.smart.name || !app.docs.includes(nd)) continue;
      const n = l.smart.name + '.psb';
      if (nd.name !== n) {
        nd.name = n;
        changed = true;
      }
    }
    if (changed) app.emit('doc-meta');
  });
}

defineCommands({
  renameSmartObject: { enabled: () => !!D(), run: async (id, name) => {
    const t = smartTarget(typeof id === 'string' ? id : null);
    if (!t) return false;
    if (name == null) {
      const { promptBox } = await import('../ui/common.js');
      name = await promptBox('Name:', t.layer.smart.name || t.layer.name, 'Rename Smart Object');
      if (name == null) return false;
    }
    return renameSmartObject(t.doc, t.layer, name);
  } },
});
