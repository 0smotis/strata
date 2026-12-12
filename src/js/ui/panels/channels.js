// Channels panel.
import { app } from '../../state.js';
import { el, createCanvas, ctx2d, debounce } from '../../util.js';
import { ICONS } from '../../icons.js';

// ---------- Channels ----------
export function channelsPanel(body) {
  const list = el('div', { class: 'chan' }); body.append(list);
  const render = debounce(() => {
    const d = app.doc; list.innerHTML = ''; if (!d) return;
    const comp = d.render();
    const s = Math.min(34 / d.width, 30 / d.height), tw = Math.max(1, Math.round(d.width * s)), th = Math.max(1, Math.round(d.height * s));
    const small = createCanvas(tw, th); ctx2d(small).drawImage(comp, 0, 0, tw, th);
    const px = ctx2d(small).getImageData(0, 0, tw, th);
    const mk = (ch) => { const c = createCanvas(tw, th), id = new ImageData(new Uint8ClampedArray(px.data), tw, th), k = { r: 0, g: 1, b: 2 }[ch]; if (k != null) for (let i = 0; i < id.data.length; i += 4) { const v = id.data[i + k]; id.data[i] = id.data[i + 1] = id.data[i + 2] = v; } ctx2d(c).putImageData(id, 0, 0); return c; };
    for (const [ch, name, key] of [['rgb', 'RGB', 'Ctrl+2'], ['r', 'Red', 'Ctrl+3'], ['g', 'Green', 'Ctrl+4'], ['b', 'Blue', 'Ctrl+5']]) {
      const row = el('div', { class: 'it' + ((d.channelView || 'rgb') === ch ? ' on' : ''), onclick: () => { d.channelView = ch; d.invalidate(); render(); } }, el('div', { class: 'vis', style: { width: '26px', display: 'grid', placeItems: 'center' }, html: ICONS.eye }), mk(ch), el('span', {}, name), el('span', { class: 'k' }, key));
      list.append(row);
    }
    if (d.selection) {
      const c = createCanvas(tw, th), g = ctx2d(c); g.fillStyle = '#000'; g.fillRect(0, 0, tw, th); g.drawImage(d.selection, 0, 0, tw, th);
      list.append(el('div', { class: 'it' }, el('div', { style: { width: '26px' } }), c, el('span', {}, 'Selection')));
    }
  }, 200);
  render();
  const offs = [app.on('doc', render), app.on('render', render), app.on('selection', render)];
  body._cleanup = () => offs.forEach(f => f());
}
