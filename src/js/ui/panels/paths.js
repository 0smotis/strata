// Paths panel.
import { app, cmd } from '../../state.js';
import { el, createCanvas, ctx2d } from '../../util.js';
import { ICONS } from '../../icons.js';
import { showMenu } from '../common.js';
import { buildPath2D } from '../../doc/paths.js';
import { pathTarget } from '../../tools/pen.js';

// ---------- Paths ----------
export function pathsPanel(body) {
  const list = el('div', { class: 'chan' }); body.append(list);
  const fb = (icon, title, c, ...a) => el('button', { class: 'ibtn', title, html: ICONS[icon], onclick: () => cmd(c, ...a) });
  body.append(el('div', { class: 'pfoot' }, fb('bucket', 'Fill path with foreground color', 'fillPath'), fb('brush', 'Stroke path with brush', 'strokePath', 'brush'), fb('marqueeEllipse', 'Load path as a selection', 'pathToSelection'), fb('paths', 'Make work path from selection', 'selectionToPath', 2), fb('mask', 'Add a vector mask', 'addVectorMask'), fb('plus', 'Create new path', 'newPath'), fb('trash', 'Delete path', 'deletePath')));
  const render = () => {
    const d = app.doc; list.innerHTML = ''; if (!d) return;
    const rows = [...(d.paths || [])];
    const L = d.active;
    if (L && L.kind === 'shape') rows.unshift({ id: '__shape', name: L.name + ' Shape Path', temp: true, subpaths: null, layer: L });
    if (L && L.vmask) rows.unshift({ id: '__vmask', name: L.name + ' Vector Mask', temp: true, subpaths: L.vmask.subpaths });
    for (const p of rows) {
      const c = createCanvas(34, 30), g = ctx2d(c), sc = Math.min(34 / d.width, 30 / d.height);
      g.fillStyle = '#fff'; g.fillRect(0, 0, 34, 30); g.save(); g.translate((34 - d.width * sc) / 2, (30 - d.height * sc) / 2); g.scale(sc, sc);
      const sp = p.subpaths || (p.layer ? pathTarget(d)?.get() : null);
      if (sp) { g.fillStyle = '#777'; g.fill(buildPath2D(sp)); g.lineWidth = 1 / sc; g.strokeStyle = '#333'; g.stroke(buildPath2D(sp)); }
      g.restore();
      const row = el('div', { class: 'it' + (d.activePathId === p.id ? ' on' : ''), onclick: () => { if (!p.temp) cmd('selectPath', p.id); } }, el('div', { style: { width: '8px' } }), c, el('span', { style: { fontStyle: p.kind === 'work' || p.temp ? 'italic' : 'normal' } }, p.name));
      row.ondblclick = () => { if (!p.temp) cmd(p.kind === 'work' ? 'savePath' : 'renamePath', p.id); };
      row.oncontextmenu = (e) => { e.preventDefault(); if (p.temp) return; cmd('selectPath', p.id); showMenu([{ label: 'Save Path…', cmd: 'savePath' }, { label: 'Duplicate Path', cmd: 'duplicatePath' }, { label: 'Delete Path', cmd: 'deletePath' }, '-', { label: 'Make Selection…', cmd: 'pathToSelectionDialog' }, { label: 'Fill Path', cmd: 'fillPath' }, { label: 'Stroke Path…', cmd: 'strokePathDialog' }, '-', { label: 'Add Vector Mask to Layer', cmd: 'addVectorMask' }], e.clientX, e.clientY); };
      list.append(row);
    }
    if (!rows.length) list.append(el('div', { style: { padding: '12px', color: 'var(--text3)' } }, 'No paths. Draw with the Pen tool (P) in Path mode, or make a work path from a selection.'));
  };
  render();
  let off; const bind = () => { off && off(); const d = app.doc; render(); if (!d) return; const a = d.on('paths', render), b = d.on('history', render), c = d.on('layers', render); off = () => { a(); b(); c(); }; };
  bind(); const o2 = app.on('doc', bind);
  body._cleanup = () => { off && off(); o2(); };
  body.addEventListener('click', (e) => { if (e.target === body || e.target === list) { const d = app.doc; if (d) { d.activePathId = null; d.emit('paths'); } } });
}
