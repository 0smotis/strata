// Actions: recording, playback, the default action set and the commands Actions use.
import { D, hasDoc, hasLayer, addDoc, runFilter, runAdjustment } from './shared.js';
import { app, cmd, defineCommands } from '../state.js';
import { el, uid } from '../util.js';
import { toast, modal, confirmBox, promptBox, withBusy, selectEl } from '../ui/common.js';
import { openBytes, exportBytes, basename } from '../doc/io.js';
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
const STEP_NAMES = { filterApply: (a) => (window.__FILTERS?.[a[0]]?.name || a[0]).replace('…', ''), adjustmentApply: (a) => a[0], imageSizeApply: () => 'Image Size', canvasSizeApply: () => 'Canvas Size', setColor: (a) => `Set ${a[0] === 'fg' ? 'Foreground' : 'Background'} Color`, exportPng: () => 'Export PNG', exportJpeg: () => 'Export JPEG', setLayerOpacity: (a) => `Set Layer Opacity ${a[0]}%`, setLayerBlend: (a) => `Set Layer Blending ${a[0]}`, modifySelApply: (a) => `${a[0][0].toUpperCase() + a[0].slice(1)} Selection ${a[1]}px` };
export function stepLabel(s) { const f = STEP_NAMES[s.cmd]; if (f) return f(s.args || []); const c = app.commands[s.cmd]; return (s.cmd.replace(/([A-Z])/g, ' $1').replace(/^./, (m) => m.toUpperCase())) + (s.args && s.args.length ? ' (' + s.args.map(a => typeof a === 'object' ? '…' : a).join(', ') + ')' : ''); }

defineCommands({
  filterApply: { run: (key, p) => runFilter(key, p, { dialog: false }) },
  adjustmentApply: { run: (type, p) => runAdjustment(type, p) },
  imageSizeApply: { run: (o) => cmd('imageSizeDirect', o) },
  setColor: { run: (which, hex) => { app[which] = hex; app.emit('colors'); } },
  setLayerOpacity: { enabled: hasLayer, run: (v) => { const d = D(); d.active.opacity = v / 100; d.active.touch(); d.commit('Opacity Change', 'layers'); } },
  setLayerBlend: { enabled: hasLayer, run: (m) => { const d = D(); d.active.blend = m; d.active.touch(); d.commit('Blending Change', 'layers'); } },
  exportPng: { enabled: hasDoc, run: async (dir) => { const d = D(); const base = (d.name || 'Untitled').replace(/\.[^.]+$/, ''); const p = dir ? await window.host.joinPath(dir, base + '.png') : await window.host.saveDialog({ defaultPath: base + '.png', filters: [{ name: 'PNG', extensions: ['png'] }] }); if (p) await window.host.writeFile(p, await exportBytes(d, 'png')); } },
  exportJpeg: { enabled: hasDoc, run: async (dir, q = 0.9) => { const d = D(); const base = (d.name || 'Untitled').replace(/\.[^.]+$/, ''); const p = dir ? await window.host.joinPath(dir, base + '.jpg') : await window.host.saveDialog({ defaultPath: base + '.jpg', filters: [{ name: 'JPEG', extensions: ['jpg'] }] }); if (p) await window.host.writeFile(p, await exportBytes(d, 'jpeg', q)); } },
});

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
  const a = findAction(app.recording); if (!a) return;
  a.steps.push({ cmd: name, args: JSON.parse(JSON.stringify(args || [])), on: true });
  saveActions();
};
export function findAction(id) { for (const s of app.actionSets) for (const a of s.actions) if (a.id === id) return a; return null; }
// wrap cmd() so simple commands get recorded automatically
const origRun = {};
for (const name of RECORDABLE) {
  const c = app.commands[name]; if (!c || origRun[name]) continue;
  origRun[name] = c.run;
  if (['filterApply', 'adjustmentApply'].includes(name)) continue; // recorded by their implementations
  c.run = (...args) => { const r = origRun[name](...args); if (!app._playing) app.recordStep(name, args); return r; };
}
export async function playAction(id, { stepIndex } = {}) {
  const a = findAction(id); if (!a) return;
  if (!D() && a.steps[0]?.cmd !== 'newDoc') { toast('Open a document first.', 'err'); return; }
  app._playing = true;
  try {
    const steps = stepIndex != null ? [a.steps[stepIndex]] : a.steps;
    for (const s of steps) {
      if (s.on === false) continue;
      const c = app.commands[s.cmd]; if (!c) { toast('Unknown step: ' + s.cmd, 'err'); continue; }
      if (c.enabled && !c.enabled()) continue;
      await c.run(...(s.args || []));
      await new Promise(r => setTimeout(r, 0));
    }
  } finally { app._playing = false; }
}
defineCommands({
  actionPlay: { run: (id, k) => playAction(id || app.selectedAction, { stepIndex: k }) },
  actionRecord: { run: async (id) => { if (!id) id = app.selectedAction; if (!id || !findAction(id)) { await cmd('actionNew'); id = app.selectedAction; } app.recording = id; app.emit('actions'); } },
  actionStop: { run: () => { app.recording = null; app.emit('actions'); } },
  actionNew: { run: async () => { const n = await promptBox('Name:', 'Action ' + (app.actionSets.reduce((s, x) => s + x.actions.length, 0) + 1), 'New Action'); if (n == null) return; const set = app.actionSets.find(s => s.id === app.selectedSet) || app.actionSets[0]; const a = { id: uid(), name: n || 'Action', steps: [] }; set.actions.push(a); app.selectedAction = a.id; saveActions(); app.recording = a.id; app.emit('actions'); } },
  actionNewSet: { run: async () => { const n = await promptBox('Name:', 'Set ' + (app.actionSets.length + 1), 'New Set'); if (!n) return; app.actionSets.push({ id: uid(), name: n, actions: [] }); saveActions(); } },
  actionDelete: { run: () => { const id = app.selectedAction; for (const s of app.actionSets) { const i = s.actions.findIndex(a => a.id === id); if (i >= 0) s.actions.splice(i, 1); } app.selectedAction = null; saveActions(); } },
  actionDuplicate: { run: () => { const a = findAction(app.selectedAction); if (!a) return; for (const s of app.actionSets) if (s.actions.includes(a)) { const c = JSON.parse(JSON.stringify(a)); c.id = uid(); c.name += ' copy'; s.actions.push(c); } saveActions(); } },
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
