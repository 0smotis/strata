// Window and Help commands, panels, colours, history snapshots, About.
import { D, hasDoc } from './shared.js';
import { app, cmd, defineCommands } from '../state.js';
import { el, $, createCanvas, ctx2d } from '../util.js';
import { alertBox } from '../ui/common.js';
import { setTool } from '../ui/toolbar.js';
import { colorPickerDialog } from '../ui/dialogs/colorpicker.js';

defineCommands({
  // Window / misc
  togglePanels: { run: () => { app.panelsHidden = !app.panelsHidden; $('#panels').classList.toggle('hidden', app.panelsHidden); $('#panel-resizer').classList.toggle('hidden', app.panelsHidden); $('#toolbar').classList.toggle('hidden', app.panelsHidden && app.fullHide); $('#optionsbar').classList.toggle('hidden', app.panelsHidden && app.fullHide); } },
  showPanel: { run: (id) => { if (app.panelsHidden) cmd('togglePanels'); app.emit('show-panel', id); } },
  setTool: { run: (id) => setTool(id) },
  pickColor: { run: async (which) => { const c = await colorPickerDialog(app[which], which === 'fg' ? 'Color Picker (Foreground Color)' : 'Color Picker (Background Color)'); if (c) { app[which] = c; app.emit('colors'); } } },
  swapColors: { run: () => { [app.fg, app.bg] = [app.bg, app.fg]; app.emit('colors'); } },
  defaultColors: { run: () => { app.fg = '#000000'; app.bg = '#ffffff'; app.emit('colors'); } },
  snapshot: { enabled: hasDoc, run: () => { const d = D(); d.snapshots = d.snapshots || []; const s = d.snapshot('Snapshot ' + (d.snapshots.length + 1)); const t = createCanvas(40, 30), comp = d.render(); const sc = Math.min(40 / d.width, 30 / d.height); ctx2d(t).drawImage(comp, (40 - d.width * sc) / 2, (30 - d.height * sc) / 2, d.width * sc, d.height * sc); s.thumb = t; d.snapshots.push(s); d.emit('history'); } },
  restoreSnapshot: { run: (s) => D().restoreSnapshot(s) },
  deleteHistoryState: { enabled: () => D()?.hIndex > 0, run: () => { const d = D(), k = d.hIndex; d.history.length = k; d.goto(k - 1); } },
  about: { run: async () => { const i = await window.host.info(); alertBox(el('div', {}, el('div', { style: { fontSize: '18px', fontWeight: 600, marginBottom: '6px' } }, 'Strata'), `Version ${i.version} · Electron ${i.electron}`, el('br'), 'A layered photo editor. Not affiliated with Adobe.', el('br'), el('br'), 'Open-source components: ag-psd (MIT), Transformers.js (Apache-2.0), ONNX Runtime Web (MIT). Optional AI models are downloaded from Hugging Face under their own licenses (RMBG-1.4 is for non-commercial use).'), 'About Strata'); } },
  devtools: { run: () => window.host.devtools() },
});
