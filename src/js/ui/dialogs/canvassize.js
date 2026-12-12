// Canvas Size dialog.
import { app } from '../../state.js';
import { el, clamp } from '../../util.js';
import { modal, selectEl, checkEl } from '../common.js';

// ---------- Canvas Size ----------
export async function canvasSizeDialog(doc) {
  let anchor = [1, 1], rel = false;
  const W = el('input', { type: 'number', value: doc.width }), H = el('input', { type: 'number', value: doc.height });
  const relC = checkEl('Relative', false, (v) => { rel = v; W.value = v ? 0 : doc.width; H.value = v ? 0 : doc.height; });
  const grid = el('div', { class: 'anchor-grid' });
  const drawGrid = () => { grid.innerHTML = ''; for (let y = 0; y < 3; y++) for (let x = 0; x < 3; x++) grid.append(el('div', { class: x === anchor[0] && y === anchor[1] ? 'on' : '', onclick: () => { anchor = [x, y]; drawGrid(); } })); };
  drawGrid();
  const ext = selectEl([['bg', 'Background'], ['fg', 'Foreground'], ['#ffffff', 'White'], ['#000000', 'Black'], ['#808080', 'Gray']], 'bg');
  for (const i of [W, H]) i.onkeydown = (e) => { if (e.key !== 'Enter' && e.key !== 'Escape') e.stopPropagation(); };
  const body = el('div', {}, el('div', { class: 'muted' }, `Current Size: ${doc.width} × ${doc.height} px`), el('div', { class: 'row' }, el('label', {}, 'Width:'), W, el('span', { class: 'muted' }, 'Pixels')), el('div', { class: 'row' }, el('label', {}, 'Height:'), H, el('span', { class: 'muted' }, 'Pixels')), relC, el('div', { class: 'row' }, el('label', {}, 'Anchor:'), grid), el('div', { class: 'row' }, el('label', {}, 'Canvas extension color:'), ext));
  return modal({ title: 'Canvas Size', body, buttons: [{ label: 'Cancel', value: null }, { label: 'OK', primary: true, value: () => {
    const w = rel ? doc.width + Number(W.value) : Number(W.value), h = rel ? doc.height + Number(H.value) : Number(H.value);
    const nw = clamp(Math.round(w), 1, 30000), nh = clamp(Math.round(h), 1, 30000);
    return { width: nw, height: nh, ox: Math.round((nw - doc.width) * anchor[0] / 2), oy: Math.round((nh - doc.height) * anchor[1] / 2), color: ext.value === 'bg' ? app.bg : ext.value === 'fg' ? app.fg : ext.value };
  } }] });
}
