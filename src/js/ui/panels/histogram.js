// Histogram panel.
import { app } from '../../state.js';
import { el, createCanvas, ctx2d, debounce } from '../../util.js';
import { histogram } from '../../engine/adjust.js';

export function histogramPanel(body) {
  let ch = 'rgb';
  const sel = el('select', { style: { margin: '8px 10px 0' } }, ...[['rgb', 'Colors'], ['l', 'Luminosity'], ['r', 'Red'], ['g', 'Green'], ['b', 'Blue']].map(([v, l]) => el('option', { value: v }, l)));
  sel.onchange = () => { ch = sel.value; render(); }; sel.onkeydown = (e) => e.stopPropagation();
  const cv = el('canvas', { width: 256, height: 110, style: { display: 'block', width: 'calc(100% - 20px)', height: '110px', margin: '8px 10px', background: '#1f1f1f', border: '1px solid #111' } });
  const stats = el('div', { style: { padding: '0 10px 10px', display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '2px 12px', fontSize: '11px', color: 'var(--text2)' } });
  body.append(sel, cv, stats);
  const render = debounce(() => {
    const d = app.doc, g = ctx2d(cv); g.clearRect(0, 0, 256, 110); stats.innerHTML = ''; if (!d) return;
    const c = d.render(), s = Math.min(1, 512 / Math.max(c.width, c.height)), t = createCanvas(Math.max(1, c.width * s), Math.max(1, c.height * s)); ctx2d(t).drawImage(c, 0, 0, t.width, t.height);
    const h = histogram(ctx2d(t).getImageData(0, 0, t.width, t.height).data);
    const draw = (arr, col, mode) => { let mx = 0; for (let i = 0; i < 256; i++) mx = Math.max(mx, arr[i]); g.fillStyle = col; g.globalCompositeOperation = mode; for (let i = 0; i < 256; i++) { const v = arr[i] / (mx || 1) * 108; g.fillRect(i, 110 - v, 1, v); } };
    if (ch === 'rgb') { draw(h.r, '#e33', 'lighter'); draw(h.g, '#3c3', 'lighter'); draw(h.b, '#36f', 'lighter'); }
    else draw(h[ch], ch === 'l' ? '#ccc' : { r: '#e33', g: '#3c3', b: '#36f' }[ch], 'source-over');
    g.globalCompositeOperation = 'source-over';
    const arr = h[ch === 'rgb' ? 'l' : ch]; let n = 0, sum = 0, sq = 0; for (let i = 0; i < 256; i++) { n += arr[i]; sum += i * arr[i]; sq += i * i * arr[i]; }
    const mean = sum / (n || 1), sd = Math.sqrt(Math.max(0, sq / (n || 1) - mean * mean)); let acc = 0, med = 0; for (let i = 0; i < 256; i++) { acc += arr[i]; if (acc >= n / 2) { med = i; break; } }
    for (const [k, v] of [['Mean:', mean.toFixed(2)], ['Std Dev:', sd.toFixed(2)], ['Median:', med], ['Pixels:', Math.round(n / (s * s)).toLocaleString()]]) stats.append(el('span', {}, k + ' ' + v));
  }, 250);
  render();
  const offs = [app.on('doc', render), app.on('render', render)];
  body._cleanup = () => offs.forEach(f => f());
}
