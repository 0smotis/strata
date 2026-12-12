// Artboard commands.
import { D, hasDoc, hasLayer, boundsOf } from './shared.js';
import { defineCommands } from '../state.js';
import { el, createCanvas, ctx2d, canvasToBytes } from '../util.js';
import { toast, modal, withBusy, selectEl } from '../ui/common.js';
import { Layer } from '../doc/document.js';
import { fitOnScreen } from '../view/viewport.js';

// ================= Artboards =================
defineCommands({
  newArtboard: { enabled: hasDoc, run: async (rect) => {
    const d = D();
    if (!rect) {
      const used = d.layers.filter(l => l.artboard).map(l => l.artboard);
      const W = el('input', { type: 'number', value: d.width }), H = el('input', { type: 'number', value: d.height }), N = el('input', { type: 'text', value: 'Artboard ' + (used.length + 1) });
      for (const i of [W, H, N]) i.onkeydown = (e) => { if (e.key !== 'Enter' && e.key !== 'Escape') e.stopPropagation(); };
      let bg = 'white';
      const r = await modal({ title: 'New Artboard', body: el('div', {}, el('div', { class: 'row' }, el('label', {}, 'Name:'), N), el('div', { class: 'row' }, el('label', {}, 'Width:'), W, el('span', { class: 'muted' }, 'px')), el('div', { class: 'row' }, el('label', {}, 'Height:'), H, el('span', { class: 'muted' }, 'px')), el('div', { class: 'row' }, el('label', {}, 'Background:'), selectEl([['white', 'White'], ['black', 'Black'], ['transparent', 'Transparent']], bg, (v) => bg = v))) });
      if (!r) return;
      const x = used.length ? Math.max(...used.map(a => a.x + a.w)) + 100 : 0;
      rect = { x, y: used.length ? Math.min(...used.map(a => a.y)) : 0, w: Math.max(1, Number(W.value)), h: Math.max(1, Number(H.value)), name: N.value, bg: { white: '#ffffff', black: '#000000', transparent: 'transparent' }[bg] };
    }
    const needW = Math.max(d.width, rect.x + rect.w), needH = Math.max(d.height, rect.y + rect.h);
    if (needW > d.width || needH > d.height) d.resizeCanvas(needW, needH, 0, 0);
    const G = new Layer('group', { name: rect.name || d.nextName('Artboard'), children: [], artboard: { x: Math.round(rect.x), y: Math.round(rect.y), w: Math.round(rect.w), h: Math.round(rect.h), bg: rect.bg ?? '#ffffff' } });
    G.blend = 'normal';
    d.layers.push(G); d.setActive(G.id); d.commit('New Artboard', 'artboard'); fitOnScreen(d);
  } },
  artboardFromLayers: { enabled: hasLayer, run: () => {
    const d = D(); const sel = d.all().filter(l => d.selectedIds.has(l.id) && !l.locks.background && !l.artboard);
    let b = null; for (const l of sel) { const lb = boundsOf(d, l); if (lb) b = b ? { x: Math.min(b.x, lb.x), y: Math.min(b.y, lb.y), w: Math.max(b.x + b.w, lb.x + lb.w) - Math.min(b.x, lb.x), h: Math.max(b.y + b.h, lb.y + lb.h) - Math.min(b.y, lb.y) } : lb; }
    if (!b) return;
    const G = new Layer('group', { name: d.nextName('Artboard'), children: [], artboard: { ...b, bg: 'transparent' } }); G.blend = 'normal';
    const top = sel[sel.length - 1], p = d.parentList(top.id);
    p.list.splice(p.index + 1, 0, G);
    for (const l of sel) { const pp = d.parentList(l.id); pp.list.splice(pp.index, 1); G.children.push(l); }
    d.setActive(G.id); d.commit('Artboard from Layers', 'artboard');
  } },
  exportArtboards: { enabled: () => !!D()?.all().some(l => l.artboard), run: async () => {
    const d = D(); const dir = await window.host.openDirDialog({ title: 'Export Artboards to Folder' }); if (!dir) return;
    let fmt = 'png';
    const boards = d.all().filter(l => l.artboard);
    await withBusy('Exporting artboards…', async (prog) => {
      let k = 0;
      for (const A of boards) {
        const full = d.renderLayerAlone(A, true), a = A.artboard;
        const c = createCanvas(a.w, a.h); ctx2d(c).drawImage(full, -a.x, -a.y);
        const p = await window.host.joinPath(dir, A.name.replace(/[\\/:*?"<>|]/g, '_') + '.' + fmt);
        await window.host.writeFile(p, await canvasToBytes(c, 'image/png'));
        prog(++k / boards.length);
      }
    });
    toast(`Exported ${boards.length} artboard${boards.length === 1 ? '' : 's'}`, 'ok');
  } },
});
