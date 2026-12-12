// Actions: recording, playback, the default action set, the Essentials presets, hover previews
// and the commands Actions use.
import { D, hasDoc, hasLayer, addDoc, runFilter, runAdjustment } from './shared.js';
import { app, cmd, defineCommands } from '../state.js';
import { el, uid, createCanvas, ctx2d } from '../util.js';
import { toast, modal, confirmBox, promptBox, withBusy, selectEl } from '../ui/common.js';
import { openBytes, exportBytes, basename } from '../doc/io.js';
import { Layer } from '../doc/document.js';
import { defaultParams } from '../engine/adjust.js';
import { adjName } from '../ui/adjui.js';
import { requestDraw } from '../view/viewport.js';
import { ESSENTIALS, ESSENTIAL_CATEGORIES, canPreviewSteps, needsPixelLayer, needsAI, guideLayout, resizeTarget } from './actionlib.js';
import './file.js';
import './edit.js';
import './image.js';
import './layer.js';
import './select.js';
import './filter.js';
import './view.js';
import './window.js';
import './paths.js';
import './smart.js';
import './artboard.js';
import './mode.js';

// ================= Actions =================
const RECORDABLE = new Set(['newLayer', 'duplicateLayer', 'deleteLayer', 'mergeDown', 'mergeVisible', 'flatten', 'stampVisible', 'selectAll', 'deselect', 'inverse', 'reselect', 'autoTone', 'autoContrast', 'autoColor', 'desaturate', 'equalize', 'rotateCanvas', 'transformOp', 'layerViaCopy', 'layerViaCut', 'groupLayers', 'ungroup', 'toggleClip', 'addMask', 'applyMask', 'invertMask', 'convertToSmart', 'selectSubject', 'selectSky', 'removeBackground', 'newAdjustmentLayer', 'fillFg', 'fillBg', 'contentAwareFill', 'cropToSelection', 'trim', 'convertBackground', 'arrange', 'swapColors', 'defaultColors', 'setMode', 'fillPath', 'strokePath', 'pathToSelection', 'setColor', 'filterApply', 'adjustmentApply', 'imageSizeApply', 'canvasSizeApply', 'gaussianQuick', 'saveAndClose', 'exportPng', 'exportJpeg', 'setLayerOpacity', 'setLayerBlend', 'modifySelApply']);
const STEP_NAMES = { adjustmentLayerApply: (a) => `Make ${adjName(a[0])} Layer`, guideLayoutApply: (a) => a[0] === 'clear' ? 'Clear Guides' : 'New Guide Layout', filterApply: (a) => (window.__FILTERS?.[a[0]]?.name || a[0]).replace('…', ''), adjustmentApply: (a) => a[0], imageSizeApply: () => 'Image Size', canvasSizeApply: () => 'Canvas Size', setColor: (a) => `Set ${a[0] === 'fg' ? 'Foreground' : 'Background'} Color`, exportPng: () => 'Export PNG', exportJpeg: () => 'Export JPEG', setLayerOpacity: (a) => `Set Layer Opacity ${a[0]}%`, setLayerBlend: (a) => `Set Layer Blending ${a[0]}`, modifySelApply: (a) => `${a[0][0].toUpperCase() + a[0].slice(1)} Selection ${a[1]}px` };
export function stepLabel(s) { const f = STEP_NAMES[s.cmd]; if (f) return f(s.args || []); const c = app.commands[s.cmd]; return (s.cmd.replace(/([A-Z])/g, ' $1').replace(/^./, (m) => m.toUpperCase())) + (s.args && s.args.length ? ' (' + s.args.map(a => typeof a === 'object' ? '…' : a).join(', ') + ')' : ''); }

defineCommands({
  filterApply: { run: (key, p) => runFilter(key, p, { dialog: false }) },
  adjustmentApply: { run: (type, p) => runAdjustment(type, p) },
  imageSizeApply: { run: (o) => {
    const d = D();
    if (d && o && o.scale) {
      const t = resizeTarget(o, d.width, d.height);
      o = { width: t.width, height: t.height, resolution: d.resolution, method: 'auto' };
    }
    return cmd('imageSizeDirect', o);
  } },
  // Used by the Essentials presets: an adjustment layer with given settings, without opening Properties.
  adjustmentLayerApply: { enabled: hasDoc, run: (type, params, name) => {
    const d = D();
    const L = new Layer('adjustment', { name: d.nextName(name || adjName(type)), data: { type, params: mergeParams(defaultParams(type), params || {}) } });
    const c = createCanvas(d.width, d.height);
    const g = ctx2d(c);
    if (d.selection) {
      g.drawImage(d.selection, 0, 0);
      L.mask = { canvas: c, x: 0, y: 0, def: 0, enabled: true, linked: true };
    } else {
      g.fillStyle = '#fff';
      g.fillRect(0, 0, c.width, c.height);
      L.mask = { canvas: c, x: 0, y: 0, def: 255, enabled: true, linked: true };
    }
    d.addLayer(L);
    if (d.selection && !app._actionScope) d.setSelection(null);
    app.maskEdit = false;
    app.emit('maskedit');
    d.commit('New ' + adjName(type) + ' Layer', 'adjust');
  } },
  // Used by the Guides presets.
  guideLayoutApply: { enabled: hasDoc, run: (kind) => {
    const d = D();
    if (kind === 'clear') d.guides = [];
    else d.guides = [...d.guides, ...guideLayout(kind, d.width, d.height)];
    app.showGuides = true;
    d.commit(kind === 'clear' ? 'Clear Guides' : 'New Guide Layout', 'ruler');
    requestDraw();
  } },
  setColor: { run: (which, hex) => { app[which] = hex; app.emit('colors'); } },
  setLayerOpacity: { enabled: hasLayer, run: (v) => { const d = D(); d.active.opacity = v / 100; d.active.touch(); d.commit('Opacity Change', 'layers'); } },
  setLayerBlend: { enabled: hasLayer, run: (m) => { const d = D(); d.active.blend = m; d.active.touch(); d.commit('Blending Change', 'layers'); } },
  exportPng: { enabled: hasDoc, run: async (dir) => { const d = D(); const base = (d.name || 'Untitled').replace(/\.[^.]+$/, ''); const p = dir ? await window.host.joinPath(dir, base + '.png') : await window.host.saveDialog({ defaultPath: base + '.png', filters: [{ name: 'PNG', extensions: ['png'] }] }); if (p) await window.host.writeFile(p, await exportBytes(d, 'png')); } },
  exportJpeg: { enabled: hasDoc, run: async (dir, q = 0.9) => { const d = D(); const base = (d.name || 'Untitled').replace(/\.[^.]+$/, ''); const p = dir ? await window.host.joinPath(dir, base + '.jpg') : await window.host.saveDialog({ defaultPath: base + '.jpg', filters: [{ name: 'JPEG', extensions: ['jpg'] }] }); if (p) await window.host.writeFile(p, await exportBytes(d, 'jpeg', q)); } },
});

function mergeParams(def, p) {
  if (Array.isArray(def) || typeof def !== 'object' || def === null) return p === undefined ? def : p;
  if (typeof p !== 'object' || p === null || Array.isArray(p)) return JSON.parse(JSON.stringify(def));
  const out = {};
  for (const k of Object.keys(def)) out[k] = mergeParams(def[k], p[k]);
  for (const k of Object.keys(p)) if (!(k in out)) out[k] = p[k];
  return out;
}

const DEFAULT_ACTIONS = [{ id: 'set-default', name: 'Default Actions', actions: [
  { id: 'a1', name: 'Sepia Toning (layer)', steps: [{ cmd: 'duplicateLayer', args: [] }, { cmd: 'desaturate', args: [] }, { cmd: 'adjustmentApply', args: ['photoFilter', { color: '#ac7a33', density: 60, preserveLuminosity: true }] }] },
  { id: 'a2', name: 'Black & White Punch', steps: [{ cmd: 'newAdjustmentLayer', args: ['blackWhite'] }, { cmd: 'newAdjustmentLayer', args: ['curves'] }, { cmd: 'adjustmentApply', args: ['brightnessContrast', { brightness: 0, contrast: 35, legacy: false }] }] },
  { id: 'a3', name: 'Soften (Gaussian 4px)', steps: [{ cmd: 'layerViaCopy', args: [] }, { cmd: 'filterApply', args: ['gaussianBlur', { radius: 4 }] }, { cmd: 'setLayerOpacity', args: [50] }] },
  { id: 'a4', name: 'Auto Fix', steps: [{ cmd: 'autoTone', args: [] }, { cmd: 'autoColor', args: [] }, { cmd: 'filterApply', args: ['unsharpMask', { amount: 60, radius: 1, threshold: 2 }] }] },
  { id: 'a5', name: 'Cut Out Subject', steps: [{ cmd: 'selectSubject', args: [] }, { cmd: 'layerViaCopy', args: [] }] },
  { id: 'a6', name: 'Web Ready 1920 JPEG', steps: [{ cmd: 'flatten', args: [] }, { cmd: 'imageSizeApply', args: [{ fit: 1920 }] }, { cmd: 'exportJpeg', args: [] }] },
] }];
function loadActions() { try { const s = JSON.parse(localStorage.getItem('strata.actions') || 'null'); app.actionSets = s && s.length ? s : JSON.parse(JSON.stringify(DEFAULT_ACTIONS)); } catch { app.actionSets = JSON.parse(JSON.stringify(DEFAULT_ACTIONS)); } }
export function saveActions() { try { localStorage.setItem('strata.actions', JSON.stringify(app.actionSets)); } catch {} app.emit('actions'); }
loadActions();
app.recordStep = (name, args) => {
  if (!app.recording || !RECORDABLE.has(name)) return;
  if (app._playing || app._previewing) return; // steps of a played or previewed action are not recorded
  const a = findAction(app.recording); if (!a) return;
  a.steps.push({ cmd: name, args: JSON.parse(JSON.stringify(args || [])), on: true });
  saveActions();
};
export function findAction(id) { for (const s of app.actionSets) for (const a of s.actions) if (a.id === id) return a; return null; }
export { ESSENTIALS, ESSENTIAL_CATEGORIES };
/** A user action or an Essentials preset. */
export function findAnyAction(id) { return findAction(id) || ESSENTIALS.find((a) => a.id === id) || null; }
export function isEssential(id) { return ESSENTIALS.some((a) => a.id === id); }
export function setOfAction(id) { return app.actionSets.find((s) => s.actions.some((a) => a.id === id)) || null; }
// wrap cmd() so simple commands get recorded automatically
const origRun = {};
for (const name of RECORDABLE) {
  const c = app.commands[name]; if (!c || origRun[name]) continue;
  origRun[name] = c.run;
  if (['filterApply', 'adjustmentApply'].includes(name)) continue; // recorded by their implementations
  c.run = (...args) => { const r = origRun[name](...args); if (!app._playing) app.recordStep(name, args); return r; };
}
async function runSteps(steps, isCancelled = () => false) {
  for (const s of steps) {
    if (!s || s.on === false) continue;
    if (isCancelled()) return;
    const c = app.commands[s.cmd];
    if (!c) {
      toast('Unknown step: ' + s.cmd, 'err');
      continue;
    }
    if (c.enabled && !c.enabled()) continue;
    await c.run(...JSON.parse(JSON.stringify(s.args || [])));
    await new Promise((r) => setTimeout(r, 0));
  }
}

// Merge the history states an action made into one state named after the action
// (Photoshop's "Single History State" playback option).
function collapseHistory(d, startSnap, name) {
  const start = d.history.indexOf(startSnap);
  if (start < 0 || d.hIndex <= start) return;
  const last = d.history[d.hIndex];
  d.history.splice(start + 1, d.hIndex - start, last);
  last.name = name;
  last.icon = 'actions';
  d.hIndex = start + 1;
  d.history.length = d.hIndex + 1;
  d.gcBitmaps();
  d.emit('history');
}

/**
 * Play an action or one of its steps.
 * scope: 'subject' or 'background' applies the action to that part of the image only (needs Select Subject).
 * single: merge the action's history states into one.
 */
export async function playAction(id, { stepIndex, scope, single } = {}) {
  const a = findAnyAction(id); if (!a) return;
  if (!D() && a.steps[0]?.cmd !== 'newDoc') { toast('Open a document first.', 'err'); return; }
  await endPreview();
  if (app._playing) return;
  const d = D();
  const startSnap = d ? d.history[d.hIndex] : null;
  app._playing = true;
  try {
    if (scope) {
      await app.commands.selectSubject.run();
      if (!D()?.selection) return;
      if (scope === 'background') await app.commands.inverse.run();
      app._actionScope = scope;
    }
    const steps = stepIndex != null ? [a.steps[stepIndex]] : a.steps;
    await runSteps(steps);
    if (scope && D()?.selection) await app.commands.deselect.run();
  } finally {
    app._playing = false;
    app._actionScope = null;
  }
  if (single && d && D() === d && startSnap) collapseHistory(d, startSnap, a.name);
}

// ---------- hover preview ----------
// A preview runs the action on the document for real, then puts the document back exactly as it was:
// history is copied before and restored after, and bitmaps are not garbage collected in between.
let preview = null;

/** Why an action cannot be previewed on the current document, or '' when it can. */
export function previewBlocker(a, d = D()) {
  if (!a) return 'No action';
  if (!d) return 'Open a document to preview';
  if (!canPreviewSteps(a.steps)) return needsAI(a.steps) ? 'Uses Select Subject, so it has no preview' : 'This action has no preview';
  if (needsPixelLayer(a.steps) && d.active?.kind !== 'pixel') return 'Select a pixel layer to preview';
  return '';
}

export function previewingId() { return preview ? preview.id : null; }

export async function previewAction(id) {
  await endPreview();
  const a = findAnyAction(id);
  const d = D();
  if (app._playing || previewBlocker(a, d)) return false;
  const st = { id, doc: d, keep: d.history.slice(), idx: d.hIndex, dirty: d.dirty, limit: d.historyLimit, view: d.view ? { ...d.view } : null, cancelled: false, failed: false };
  d.gcBitmaps = () => {};
  d.historyLimit = Number.MAX_SAFE_INTEGER;
  preview = st;
  app._previewing = true;
  app._playing = true;
  st.done = runSteps(a.steps, () => st.cancelled)
    .catch((e) => { st.failed = true; console.warn('Action preview failed:', e); })
    .finally(() => { app._previewing = false; app._playing = false; });
  await st.done;
  app.emit('action-preview', id);
  return !st.failed;
}

function releasePreview(st) {
  const d = st.doc;
  delete d.gcBitmaps;
  if (st.limit === undefined) delete d.historyLimit;
  else d.historyLimit = st.limit;
}

/** Undo a running or finished preview. */
export async function endPreview() {
  const st = preview;
  if (!st) return;
  preview = null;
  st.cancelled = true;
  await st.done;
  releasePreview(st);
  const d = st.doc;
  const same = d.hIndex === st.idx && d.history.length === st.keep.length && d.history.every((h, i) => h === st.keep[i]);
  if (!same) {
    d.history = st.keep;
    d.goto(st.idx);
  }
  if (st.view && d.view) {
    Object.assign(d.view, st.view); // a resize preview may have re-fitted the view
    requestDraw();
  }
  d.dirty = st.dirty;
  d.gcBitmaps();
  app.emit('action-preview', null);
}

/** Keep a finished preview as the real result. Returns false when there was no matching preview. */
export async function commitPreview(id, { single } = {}) {
  const st = preview;
  if (!st || st.id !== id || st.doc !== D()) return false;
  await st.done;
  if (st.cancelled || st.failed || preview !== st) return false;
  preview = null;
  releasePreview(st);
  const a = findAnyAction(id);
  if (single) collapseHistory(st.doc, st.keep[st.idx], a.name);
  else st.doc.gcBitmaps();
  app.emit('action-preview', null);
  return true;
}

/** Click on an action in the redesigned panel: keep its preview if one is showing, otherwise play it. */
export async function applyAction(id, opts = {}) {
  if (!opts.scope && (await commitPreview(id, opts))) return;
  await playAction(id, opts);
}

/** Copy an action (an Essentials preset or a user action) into a user set so it can be edited. */
export function duplicateAction(id, setId) {
  const a = findAnyAction(id); if (!a) return null;
  const set = app.actionSets.find((s) => s.id === setId) || setOfAction(id) || app.actionSets[0];
  if (!set) return null;
  const c = { id: uid(), name: isEssential(id) ? a.name : a.name + ' copy', description: a.description || '', color: a.color || '', steps: JSON.parse(JSON.stringify(a.steps)) };
  set.actions.push(c);
  app.selectedAction = c.id;
  saveActions();
  return c;
}

defineCommands({
  actionPlay: { run: (id, k) => playAction(id || app.selectedAction, { stepIndex: k }) },
  actionRecord: { run: async (id) => { if (!id) id = app.selectedAction; if (!id || !findAction(id)) { await cmd('actionNew'); id = app.selectedAction; } app.recording = id; app.emit('actions'); } },
  actionStop: { run: () => { app.recording = null; app.emit('actions'); } },
  actionNew: { run: async () => { const n = await promptBox('Name:', 'Action ' + (app.actionSets.reduce((s, x) => s + x.actions.length, 0) + 1), 'New Action'); if (n == null) return; const set = app.actionSets.find(s => s.id === app.selectedSet) || app.actionSets[0]; const a = { id: uid(), name: n || 'Action', steps: [] }; set.actions.push(a); app.selectedAction = a.id; saveActions(); app.recording = a.id; app.emit('actions'); } },
  actionNewSet: { run: async () => { const n = await promptBox('Name:', 'Set ' + (app.actionSets.length + 1), 'New Set'); if (!n) return; app.actionSets.push({ id: uid(), name: n, actions: [] }); saveActions(); } },
  actionDelete: { run: () => { const id = app.selectedAction; for (const s of app.actionSets) { const i = s.actions.findIndex(a => a.id === id); if (i >= 0) s.actions.splice(i, 1); } app.selectedAction = null; saveActions(); } },
  actionDuplicate: { run: (id) => { duplicateAction(id || app.selectedAction); } },
  actionsReset: { run: async () => { if (!(await confirmBox('Replace all actions with the default set?', 'Reset'))) return; app.actionSets = JSON.parse(JSON.stringify(DEFAULT_ACTIONS)); saveActions(); } },
  actionsExport: { run: async () => { const p = await window.host.saveDialog({ defaultPath: 'Strata Actions.json', filters: [{ name: 'Actions', extensions: ['json'] }] }); if (p) await window.host.writeFile(p, new TextEncoder().encode(JSON.stringify(app.actionSets, null, 2))); } },
  actionsImport: { run: async () => { const ps = await window.host.openDialog({ multi: false, filters: [{ name: 'Actions', extensions: ['json'] }] }); if (!ps.length) return; try { const sets = JSON.parse(new TextDecoder().decode(await window.host.readFile(ps[0]))); for (const s of sets) { s.id = uid(); app.actionSets.push(s); } saveActions(); } catch (e) { toast('Not a valid actions file.', 'err'); } } },
  batch: { run: async () => {
    const all = app.actionSets.flatMap(s => s.actions.map(a => [a.id, s.name + ' › ' + a.name]));
    let act = app.selectedAction || all[0]?.[0], src = null, dst = null, fmt = 'jpeg';
    const srcBtn = el('button', { class: 'btn' }, 'Choose…'), dstBtn = el('button', { class: 'btn' }, 'Choose…'), srcL = el('span', { class: 'muted' }, 'No folder'), dstL = el('span', { class: 'muted' }, 'No folder');
    srcBtn.onclick = async () => { const d = await window.host.openDirDialog({ title: 'Source Folder' }); if (d) { src = d; srcL.textContent = d; } };
    dstBtn.onclick = async () => { const d = await window.host.openDirDialog({ title: 'Destination Folder' }); if (d) { dst = d; dstL.textContent = d; } };
    const r = await modal({ title: 'Batch', body: el('div', { style: { width: '520px' } }, el('div', { class: 'row' }, el('label', {}, 'Action:'), selectEl(all, act, (v) => act = v)), el('div', { class: 'row' }, el('label', {}, 'Source:'), srcBtn, srcL), el('div', { class: 'row' }, el('label', {}, 'Destination:'), dstBtn, dstL), el('div', { class: 'row' }, el('label', {}, 'Save as:'), selectEl([['jpeg', 'JPEG'], ['png', 'PNG'], ['psd', 'Photoshop']], fmt, (v) => fmt = v))) });
    if (!r || !src || !dst || !act) return;
    const files = await window.host.listDir(src, ['jpg', 'jpeg', 'png', 'webp', 'psd', 'bmp', 'gif']);
    let ok = 0;
    await withBusy('Batch…', async (prog) => {
      for (const f of files) {
        try {
          const doc = await openBytes(await window.host.readFile(f), basename(f), f); addDoc(doc);
          await playAction(act);
          const base = basename(f).replace(/\.[^.]+$/, '');
          const out = await window.host.joinPath(dst, base + '.' + (fmt === 'jpeg' ? 'jpg' : fmt));
          const { savePsdBytes } = await import('../doc/io.js');
          await window.host.writeFile(out, fmt === 'psd' ? savePsdBytes(app.doc) : await exportBytes(app.doc, fmt, 0.92));
          app.doc.dirty = false; await cmd('close'); ok++;
        } catch (e) { console.error(e); }
        prog(ok / files.length, `Batch ${ok}/${files.length}`);
      }
    });
    toast(`Batch processed ${ok} of ${files.length} files`, 'ok', 5000);
  } },
});
