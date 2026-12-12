// File menu commands.
import { D, hasDoc, addDoc, closeDoc, openPaths, saveDoc, placeCanvas, backgroundToLayer } from './shared.js';
import { app, defineCommands } from '../state.js';
import { toast, confirmBox } from '../ui/common.js';
import { newDocument } from '../doc/document.js';
import { openBytes, exportBytes, basename, canvasFromBytes } from '../doc/io.js';
import { newDocDialog } from '../ui/dialogs/newdoc.js';
import { exportDialog } from '../ui/dialogs/export.js';
import { saveFormatsDialog } from '../ui/dialogs/saveformats.js';

defineCommands({
  // File
  newDoc: {
    run: async () => {
      const o = await newDocDialog();
      if (!o) return;
      const doc = newDocument(o);
      if (o.noBackground) backgroundToLayer(doc, 'Layer 1');
      addDoc(doc);
    },
  },
  open: { run: async () => { const ps = await window.host.openDialog({}); if (ps.length) await openPaths(ps); } },
  openRecent: { run: (p) => openPaths([p]) },
  clearRecent: { run: async () => { app.recent = await window.host.clearRecent(); app.emit('recent'); } },
  close: { enabled: hasDoc, run: () => closeDoc(D()) },
  closeAll: { enabled: hasDoc, run: async () => { for (const d of [...app.docs]) if (!(await closeDoc(d))) return; } },
  save: { enabled: hasDoc, run: () => saveDoc(D()) },
  saveAs: { enabled: hasDoc, run: () => saveDoc(D(), true) },
  revert: { enabled: () => !!D()?.path, run: async () => { const d = D(); if (!(await confirmBox('Revert to the last saved version? Unsaved changes will be lost.', 'Revert'))) return; const p = d.path; await closeDoc(d, true); await openPaths([p]); } },
  exportAs: { enabled: hasDoc, run: async () => {
    const d = D(), o = await exportDialog(d); if (!o) return;
    const ext = o.fmt === 'jpeg' ? 'jpg' : o.fmt;
    const p = await window.host.saveDialog({ title: 'Export As', defaultPath: d.name.replace(/\.[^.]+$/, '') + '.' + ext, filters: [{ name: ext.toUpperCase(), extensions: [ext] }] }); if (!p) return;
    const bytes = await exportBytes(d, o.fmt, o.q, { width: Math.round(d.width * o.scale / 100), height: Math.round(d.height * o.scale / 100) });
    await window.host.writeFile(p, bytes); toast('Exported ' + basename(p), 'ok');
  } },
  quickExport: { enabled: hasDoc, run: async () => { const d = D(); const p = await window.host.saveDialog({ title: 'Quick Export as PNG', defaultPath: d.name.replace(/\.[^.]+$/, '') + '.png', filters: [{ name: 'PNG', extensions: ['png'] }] }); if (!p) return; await window.host.writeFile(p, await exportBytes(d, 'png')); toast('Exported ' + basename(p), 'ok'); } },
  placeEmbedded: { enabled: hasDoc, run: async () => {
    const ps = await window.host.openDialog({ title: 'Place Embedded', multi: false }); if (!ps.length) return;
    const bytes = await window.host.readFile(ps[0]);
    let c;
    if (/\.(psd|psb)$/i.test(ps[0])) { const pd = await openBytes(bytes, basename(ps[0])); c = pd.render(true); } else c = await canvasFromBytes(bytes, ps[0]);
    placeCanvas(c, basename(ps[0]).replace(/\.[^.]+$/, ''));
  } },
  exit: { run: () => window.close() },
  // Edit › Customize Save Dialog File Formats (lives here with Save As, which it configures).
  customizeSaveFormats: {
    run: async () => {
      const list = await saveFormatsDialog(app.settings.saveFormats);
      if (!list) return;
      app.settings = { ...app.settings, saveFormats: list };
      await window.host.setSettings(app.settings);
      toast('Save As formats updated', 'ok', 1500);
    },
  },

});
