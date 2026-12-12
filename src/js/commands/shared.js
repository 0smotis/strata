// Helpers shared by the command modules: document management, action recording,
// destructive filter and adjustment application, Smart Filters, placing canvases.
import { app, setActiveDoc } from '../state.js';
import { el, createCanvas, ctx2d, cloneCanvas, alphaBounds } from '../util.js';
import { toast, modal, withBusy, sliderRow, status } from '../ui/common.js';
import { Layer, Document, smartFilterHooks } from '../doc/document.js';
import { openBytes, savePsdBytes, exportBytes, basename, extname } from '../doc/io.js';
import { fitOnScreen, requestDraw } from '../view/viewport.js';
import { resolveTarget, Surface } from '../tools/base.js';
import { startTransform } from '../tools/transform.js';
import { filterDialog } from '../ui/dialogs/filter.js';
import { adjustmentDialog } from '../ui/dialogs/adjustment.js';
import { preferencesDialog } from '../ui/dialogs/preferences.js';
import { FILTERS, defaultFilterParams } from '../engine/filters.js';
import { defaultParams, applyAdjustment } from '../engine/adjust.js';
import { adjName } from '../ui/adjui.js';
import { saveDialogFilters, defaultSaveExtension } from '../doc/saveformats.js';

export const D = () => app.doc;
export const hasDoc = () => !!app.doc;
export const hasLayer = () => !!app.doc?.active;
export const hasSel = () => !!app.doc?.selection;

// ---------- document management ----------
export function addDoc(doc) {
  doc.historyLimit = app.settings.historyStates || 50;
  app.docs.push(doc);
  bindDoc(doc);
  setActiveDoc(doc);
  requestAnimationFrame(() => fitOnScreen(doc));
  if (doc.importWarnings?.length) toast(doc.importWarnings.join(' '), '', 7000);
}
function bindDoc(doc) {
  doc.on('history', () => app.emit('doc-meta'));
  doc.on('resize', () => requestDraw());
  doc.on('render', () => { if (app.doc === doc) { requestDraw(); app.emit('render'); } });
  doc.on('selection', () => { if (app.doc === doc) app.emit('selection'); });
}
export async function closeDoc(doc, force = false) {
  if (!doc) return true;
  if (doc.dirty && !force) {
    setActiveDoc(doc);
    const r = await window.host.confirm({ message: `Save changes to the Strata document "${doc.name}" before closing?`, buttons: ['Yes', 'No', 'Cancel'], cancelId: 2 });
    if (r === 2) return false;
    if (r === 0 && !(await saveDoc(doc))) return false;
  }
  const i = app.docs.indexOf(doc);
  app.docs.splice(i, 1);
  if (app.transform) app.transform.cancel();
  setActiveDoc(app.docs[Math.min(i, app.docs.length - 1)] || null);
  return true;
}
export async function openPaths(paths) {
  for (const p of paths) {
    const existing = app.docs.find(d => d.path === p);
    if (existing) { setActiveDoc(existing); continue; }
    try {
      await withBusy('Opening ' + basename(p) + '…', async () => {
        const bytes = await window.host.readFile(p);
        const doc = await openBytes(bytes, basename(p), p);
        if (app.settings.openWithoutBackground && !/^(psd|psb)$/.test(extname(p))) backgroundToLayer(doc, 'Layer 0');
        addDoc(doc);
        app.recent = await window.host.addRecent(p);
      });
    } catch (e) { console.error(e); toast(`Could not open "${basename(p)}": ${e.message || e}`, 'err', 7000); }
  }
}
// Turns a new or just-opened document's locked Background into a normal layer, and makes that the
// document's first history state (used by "Open JPEG without Background layer" and New Document's
// "No Background Layer"). Does nothing if the document has no Background.
export function backgroundToLayer(doc, name) {
  const L = doc.layers.length === 1 ? doc.layers[0] : null;
  if (!L || L.kind !== 'pixel' || !L.locks?.background) return false;
  L.name = name;
  L.locks = { ...L.locks, background: false, position: false };
  const first = doc.history[0];
  doc.history = [];
  doc.hIndex = -1;
  doc.commit(first?.name || 'Open', first?.icon || 'open');
  doc.dirty = false;
  return true;
}
export async function saveDoc(doc, as = false) {
  if (doc.parentLink && !as) { const r = updateSmartParent(doc); if (r) return true; }
  let p = doc.path;
  const isPsd = p && /\.(psd|psb)$/i.test(p);
  if (!p || as || !isPsd) {
    const def = (doc.name || 'Untitled').replace(/\.[^.]+$/, '') + '.' + defaultSaveExtension(app.settings.saveFormats);
    p = await window.host.saveDialog({ title: 'Save As', defaultPath: (doc.path ? doc.path.replace(/[^\\/]+$/, '') : '') + def, filters: saveDialogFilters(app.settings.saveFormats) });
    if (!p) return false;
  }
  try {
    await withBusy('Saving…', async () => {
      const ext = extname(p);
      let bytes;
      if (ext === 'psd' || ext === 'psb') bytes = savePsdBytes(doc);
      else bytes = await exportBytes(doc, ext === 'jpg' ? 'jpeg' : ext, 0.92);
      await window.host.writeFile(p, bytes);
      if (ext === 'psd' || ext === 'psb') { doc.path = p; doc.name = basename(p); doc.dirty = false; }
      app.recent = await window.host.addRecent(p);
    });
    app.emit('doc-meta');
    status('Saved ' + basename(p));
    return true;
  } catch (e) { console.error(e); toast('Could not save: ' + (e.message || e), 'err', 7000); return false; }
}

// ---------- smart object contents ----------
export function updateSmartParent(doc) {
  const { doc: parent, layerId } = doc.parentLink;
  if (!app.docs.includes(parent)) { toast('The document containing this Smart Object is closed; use Save As to keep a copy.', 'err', 6000); return false; }
  const L = parent.find(layerId); if (!L || L.kind !== 'smart') { toast('The Smart Object layer no longer exists.', 'err'); return false; }
  const c = doc.render(true);
  const sx = L.smart.cache.width / c.width, sy = L.smart.cache.height / c.height;
  L.smart.cache = createCanvas(c.width, c.height); ctx2d(L.smart.cache).drawImage(c, 0, 0);
  if (sx !== 1 || sy !== 1) L.tx = [L.tx[0] * sx, L.tx[1] * sx, L.tx[2] * sy, L.tx[3] * sy, L.tx[4], L.tx[5]];
  L.smart.ver++; L.touch(true); parent.commit('Edit Contents', 'layers');
  doc.dirty = false; app.emit('doc-meta'); toast('Smart Object updated in ' + parent.name, 'ok', 2000);
  return true;
}

// ---------- action recording ----------
export function record(cmdName, ...args) { if (app.recording && app.recordStep) app.recordStep(cmdName, args); }

// ---------- helpers ----------
export function activePixelTarget(name, { allowMask = true } = {}) { return resolveTarget(D(), { allowMask, allowSelection: false, toolName: name }); }
export function selMaskFor(doc, w, h, ox, oy) { if (!doc.selection) return null; const c = createCanvas(w, h); ctx2d(c).drawImage(doc.selection, -ox, -oy); return c; }
export function blendWithSelection(doc, surf, resultCanvas) {
  const g = ctx2d(surf.canvas);
  const sel = selMaskFor(doc, surf.canvas.width, surf.canvas.height, surf.ox, surf.oy);
  g.globalCompositeOperation = 'copy'; g.drawImage(surf.orig, 0, 0); g.globalCompositeOperation = 'source-over';
  if (sel) {
    const r = cloneCanvas(resultCanvas), rg = ctx2d(r); rg.globalCompositeOperation = 'destination-in'; rg.drawImage(sel, 0, 0);
    // remove original inside selection then add result (keeps transparency changes)
    g.globalCompositeOperation = 'destination-out'; g.drawImage(sel, 0, 0); g.globalCompositeOperation = 'source-over';
    g.drawImage(r, 0, 0);
  } else { g.globalCompositeOperation = 'copy'; g.drawImage(resultCanvas, 0, 0); g.globalCompositeOperation = 'source-over'; }
  surf.changed();
}
export function imgOf(c) { const id = ctx2d(c).getImageData(0, 0, c.width, c.height); return { data: id.data, width: c.width, height: c.height }; }
export function canvasOfImg(img) { const c = createCanvas(img.width, img.height); ctx2d(c).putImageData(new ImageData(new Uint8ClampedArray(img.data.buffer ? img.data : img.data), img.width, img.height), 0, 0); return c; }
export function cloneLayer(doc, L) {
  const s = doc.snapLayer(L);
  const re = (snap) => { const n = doc.restoreLayer(snap); n.id = 'L' + Math.random().toString(36).slice(2, 10); if (n.children) n.children = n.children.map(c => { const cs = doc.snapLayer(c); return re(cs); }); return n; };
  const n = re(s); n.name = L.name + ' copy'; n.locks = { ...n.locks, background: false, position: false };
  return n;
}
export function moveRaw(L, dx, dy) {
  if (L.children) L.children.forEach(c => moveRaw(c, dx, dy));
  else if (L.kind === 'text' || L.kind === 'shape' || L.kind === 'smart') { L.tx[4] += dx; L.tx[5] += dy; }
  else if (L.kind === 'pixel') { L.x += dx; L.y += dy; }
  if (L.vmask) for (const sp of L.vmask.subpaths) for (const p of sp.pts) for (const q of [p, p.in, p.out]) if (q) { q.x += dx; q.y += dy; }
  if (L.artboard) { L.artboard.x += dx; L.artboard.y += dy; }
  if (L.mask && L.mask.linked !== false) { L.mask.x += dx; L.mask.y += dy; L.maskRev++; }
  L.touch(L.kind === 'pixel');
}
export function boundsOf(doc, L) {
  if (L.children) { let b = null; for (const c of L.children) { const cb = boundsOf(doc, c); if (cb) b = b ? { x: Math.min(b.x, cb.x), y: Math.min(b.y, cb.y), w: Math.max(b.x + b.w, cb.x + cb.w) - Math.min(b.x, cb.x), h: Math.max(b.y + b.h, cb.y + cb.h) - Math.min(b.y, cb.y) } : cb; } return b; }
  if (L.kind === 'adjustment') return null;
  return L.bounds();
}
export function mergeInto(doc, layers, name) {
  const c = createCanvas(doc.width, doc.height);
  doc.renderList(layers, c, 'merge' + Math.random());
  const b = alphaBounds(c);
  const L = new Layer('pixel', { name });
  if (b) { L.canvas = createCanvas(b.w, b.h); ctx2d(L.canvas).drawImage(c, -b.x, -b.y); L.x = b.x; L.y = b.y; } else { L.canvas = createCanvas(doc.width, doc.height); }
  return L;
}
export async function maskForSelection(doc, mode) {
  const L = doc.active; if (!L) return;
  if (L.locks.background) { toast('Could not add a layer mask because the Background layer is locked. Convert it to a normal layer first.', 'err'); return; }
  if (L.mask) { toast('This layer already has a mask.', 'err'); return; }
  const c = createCanvas(doc.width, doc.height), g = ctx2d(c);
  let def = 255;
  if (mode === 'revealSel' || (mode === 'auto' && doc.selection)) { def = 0; g.drawImage(doc.selection, 0, 0); }
  else if (mode === 'hideSel') { g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.globalCompositeOperation = 'destination-out'; g.drawImage(doc.selection, 0, 0); def = 0; }
  else if (mode === 'hide') { def = 0; }
  else { g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); }
  L.mask = { canvas: c, x: 0, y: 0, def, enabled: true, linked: true };
  L.maskRev++; L.touch();
  if (doc.selection && mode !== 'reveal' && mode !== 'hide') doc.setSelection(null);
  app.maskEdit = true; app.emit('maskedit');
  doc.commit('Add Layer Mask', 'mask');
}
export function aiProgressRunner(label, fn) { return withBusy(label, (prog) => fn(prog)); }
export async function ensureNonBackground(doc, L) { if (L.locks.background) { L.locks = { ...L.locks, background: false, position: false }; L.name = 'Layer 0'; } }

// ---------- destructive filter / adjustment application ----------
export async function runFilter(key, params, { dialog = true } = {}) {
  const doc = D(), F = FILTERS[key]; if (!doc || !F) return;
  if (doc.active?.kind === 'smart') return smartFilterAdd(doc, doc.active, { type: 'filter', key, params: params || { ...defaultFilterParams(key), ...(app.filterMemory?.[key] || {}) } }, dialog && F.params.length ? (p, prev) => filterDialog(key, p, prev) : null);
  const t = await activePixelTarget(F.name.replace('…', '').toLowerCase()); if (!t) return;
  const surf = new Surface(doc, t);
  const env = { fg: app.fg, bg: app.bg, seed: (Math.random() * 1e9) | 0 };
  const srcImg = imgOf(surf.orig);
  const apply = (p) => {
    if (!p) { blendWithSelection(doc, surf, surf.orig); return; }
    const res = F.run(srcImg, p, env);
    blendWithSelection(doc, surf, canvasOfImg(res));
  };
  let p = params || { ...defaultFilterParams(key), ...(app.filterMemory?.[key] || {}) };
  if (dialog && F.params.length) {
    p = await filterDialog(key, p, apply);
    if (!p) { surf.cancel(); return; }
  }
  await withBusy(F.name.replace('…', '') + '…', async () => { await new Promise(r => setTimeout(r, 10)); apply(p); });
  app.filterMemory = { ...(app.filterMemory || {}), [key]: p };
  app.lastFilter = { key, params: p };
  surf.commit(F.name.replace('…', ''), 'liquify');
  record('filterApply', key, p);
}
export async function runAdjustment(type, params) {
  const doc = D(); if (!doc) return;
  if (doc.active?.kind === 'smart') return smartFilterAdd(doc, doc.active, { type: 'adjustment', adjType: type, params: params || defaultParams(type) }, params || type === 'invert' ? null : (p, prev) => adjustmentDialog(type, prev, p));
  const t = await activePixelTarget(adjName(type)); if (!t) return;
  const surf = new Surface(doc, t);
  const src = imgOf(surf.orig);
  const apply = (p) => { const d = new Uint8ClampedArray(src.data); applyAdjustment(d, type, p); blendWithSelection(doc, surf, canvasOfImg({ data: d, width: src.width, height: src.height })); };
  const noDialog = type === 'invert' || !!params;
  const p = params || (noDialog ? {} : await adjustmentDialog(type, apply));
  if (!p) { surf.cancel(); return; }
  apply(p);
  surf.commit(adjName(type), 'adjust');
  record('adjustmentApply', type, p);
}
export async function runAuto(fn, name) {
  const doc = D(); const t = await activePixelTarget(name); if (!t) return;
  const surf = new Surface(doc, t), src = imgOf(surf.orig), d = new Uint8ClampedArray(src.data);
  fn(d); blendWithSelection(doc, surf, canvasOfImg({ data: d, width: src.width, height: src.height }));
  surf.commit(name, 'adjust');
}

// ---------- smart filters ----------
export async function smartFilterAdd(doc, L, entry, dialogFn) {
  L.smartFilters = L.smartFilters || [];
  entry = { enabled: true, opacity: 100, blend: 'normal', ...entry };
  L.smartFilters.push(entry);
  const name = entry.type === 'filter' ? FILTERS[entry.key].name.replace('…', '') : entry.type === 'adjustment' ? adjName(entry.adjType) : 'Camera Raw Filter';
  const live = (p) => { if (p) { entry.params = p; entry.enabled = true; } else entry.enabled = false; L.touch(); doc.invalidate(); };
  live(entry.params);
  if (dialogFn) {
    const r = await dialogFn(entry.params, live);
    if (!r) { L.smartFilters.pop(); if (!L.smartFilters.length) L.smartFilters = null; L.touch(); doc.invalidate(); return; }
    entry.params = r; entry.enabled = true;
  }
  L.touch(); doc.commit(name, 'liquify');
  if (entry.type === 'filter') app.lastFilter = { key: entry.key, params: entry.params };
  record(entry.type === 'filter' ? 'filterApply' : 'adjustmentApply', entry.type === 'filter' ? entry.key : entry.adjType, entry.params);
}
export async function smartFilterEdit(doc, L, idx) {
  const f = L.smartFilters[idx]; if (!f) return;
  const old = JSON.parse(JSON.stringify(f.params));
  const live = (p) => { f.params = p || old; L.touch(); doc.invalidate(); };
  let r;
  if (f.type === 'filter') r = await filterDialog(f.key, { ...f.params }, live);
  else if (f.type === 'adjustment') r = await adjustmentDialog(f.adjType, live, JSON.parse(JSON.stringify(f.params)));
  else if (f.type === 'cameraRaw' && app.cameraRaw) { const res = await app.cameraRaw.dialog(L.smart.cache, { settings: f.params }); r = res ? res.settings : null; }
  if (!r) { f.params = old; L.touch(); doc.invalidate(); return; }
  f.params = r; L.touch(); doc.commit('Edit Smart Filter', 'liquify');
}
smartFilterHooks.run = (canvas, f, doc) => {
  try {
    const img = imgOf(canvas);
    let out;
    if (f.type === 'filter') { const F = FILTERS[f.key]; if (!F) return null; out = F.run(img, f.params, { fg: app.fg, bg: app.bg, seed: 7 }); }
    else if (f.type === 'adjustment') { const d = new Uint8ClampedArray(img.data); applyAdjustment(d, f.adjType, f.params); out = { data: d, width: img.width, height: img.height }; }
    else if (f.type === 'cameraRaw' && app.cameraRaw?.apply) out = app.cameraRaw.apply(img, f.params);
    else return null;
    return canvasOfImg(out);
  } catch (e) { console.error('smart filter failed', e); return null; }
};


export async function numPrompt(label, value, min, max, unit, title = 'Strata') {
  let v = value;
  const r = await modal({ title, body: sliderRow({ label, value, min, max, step: min < 1 ? 0.1 : 1, unit, onInput: (x) => v = x, onChange: (x) => v = x }), buttons: [{ label: 'Cancel', value: null }, { label: 'OK', value: () => v, primary: true }] });
  return r == null ? null : Number(r);
}

export function smartFromCanvas(doc, c, name) {
  const nd = new Document(c.width, c.height, { name: name + '.psb' });
  const nl = nd.newPixelLayer('Layer 0'); ctx2d(nl.canvas).drawImage(c, 0, 0); nd.layers = [nl]; nd.activeId = nl.id; nd.commit('Open'); nd.dirty = false;
  const cache = createCanvas(c.width, c.height); ctx2d(cache).drawImage(c, 0, 0);
  return new Layer('smart', { name, smart: { doc: nd, cache, ver: 1, name }, tx: [1, 0, 0, 1, 0, 0] });
}
export function placeCanvas(c, name) {
  const d0 = D(), s0 = Math.min(1, d0.width / c.width, d0.height / c.height);
  const SL = smartFromCanvas(d0, c, name);
  SL.tx = [s0, 0, 0, s0, Math.round((d0.width - c.width * s0) / 2), Math.round((d0.height - c.height * s0) / 2)];
  d0.addLayer(SL); d0.commit('Place Embedded', 'layers');
  startTransform(d0);
  return;
  const d = D();
  const s = Math.min(1, d.width / c.width, d.height / c.height);
  const L = new Layer('pixel', { name });
  L.canvas = createCanvas(Math.round(c.width * s), Math.round(c.height * s));
  const g = ctx2d(L.canvas); g.imageSmoothingQuality = 'high'; g.drawImage(c, 0, 0, L.canvas.width, L.canvas.height);
  L.x = Math.round((d.width - L.canvas.width) / 2); L.y = Math.round((d.height - L.canvas.height) / 2);
  d.addLayer(L); d.commit('Place Embedded', 'layers');
  startTransform(d);
}

export function handleGenErr(e) {
  if (e.needsProvider) { modal({ title: 'Generative Fill', body: el('div', { class: 'note', style: { color: 'var(--text)', fontSize: '12px' } }, e.message), buttons: [{ label: 'Close', value: null }, { label: 'Open Preferences…', value: true, primary: true }] }).then(r => r && preferencesDialog()); return; }
  toast(e.message || String(e), 'err', 8000);
}
