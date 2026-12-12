// Info panel.
import { app } from '../../state.js';
import { el, ctx2d, debounce, rgbToHex, rgbToCmyk, rgbToHsv } from '../../util.js';
import { vp } from '../../view/viewport.js';

export function infoPanel(body) {
  const box = el('div', { style: { padding: '10px', display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px 16px', fontFamily: 'Consolas, monospace', fontSize: '11px' } });
  body.append(box);
  const render = () => {
    const d = app.doc; box.innerHTML = ''; if (!d) return;
    const p = vp.hoverPt; let rgb = null;
    if (p && p.x >= 0 && p.y >= 0 && p.x < d.width && p.y < d.height) { const px = ctx2d(d.render()).getImageData(Math.floor(p.x), Math.floor(p.y), 1, 1).data; rgb = { r: px[0], g: px[1], b: px[2], a: px[3] }; }
    const cm = rgb ? rgbToCmyk(rgb.r, rgb.g, rgb.b) : null, hsv = rgb ? rgbToHsv(rgb.r, rgb.g, rgb.b) : null;
    const blk = (title, rows) => el('div', {}, el('div', { style: { color: 'var(--text3)', marginBottom: '3px' } }, title), ...rows.map(([k, v]) => el('div', {}, el('span', { style: { display: 'inline-block', width: '22px', color: 'var(--text2)' } }, k), v)));
    box.append(
      blk('RGB', rgb ? [['R:', rgb.r], ['G:', rgb.g], ['B:', rgb.b], ['#', rgbToHex(rgb).slice(1)]] : [['R:', ''], ['G:', ''], ['B:', '']]),
      blk('CMYK', cm ? [['C:', cm.c + '%'], ['M:', cm.m + '%'], ['Y:', cm.y + '%'], ['K:', cm.k + '%']] : [['C:', ''], ['M:', ''], ['Y:', ''], ['K:', '']]),
      blk('Position', [['X:', p ? Math.floor(p.x) : ''], ['Y:', p ? Math.floor(p.y) : '']]),
      blk('Selection', d.selBounds ? [['W:', d.selBounds.w], ['H:', d.selBounds.h]] : [['W:', ''], ['H:', '']]),
      blk('HSB', hsv ? [['H:', Math.round(hsv.h) + '°'], ['S:', Math.round(hsv.s) + '%'], ['B:', Math.round(hsv.v) + '%']] : [['H:', ''], ['S:', ''], ['B:', '']]),
      blk('Document', [['', `${d.width}×${d.height}`], ['', `${(d.width * d.height * 4 / 1048576).toFixed(1)} MB`], ['', (d.mode || 'rgb').toUpperCase() + '/8']]));
  };
  const throttled = debounce(render, 30);
  render();
  const v = document.getElementById('viewport'); v.addEventListener('pointermove', throttled);
  const offs = [app.on('doc', render), app.on('selection', render)];
  body._cleanup = () => { v.removeEventListener('pointermove', throttled); offs.forEach(f => f()); };
}
