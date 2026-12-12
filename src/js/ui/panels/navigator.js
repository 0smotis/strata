// Navigator panel.
import { app } from '../../state.js';
import { el, createCanvas, ctx2d, debounce, clamp } from '../../util.js';
import { vp, toDoc, setZoom, viewChanged } from '../../view/viewport.js';

export function navigatorPanel(body) {
  const cv = el('canvas', { style: { display: 'block', margin: '8px auto', maxWidth: 'calc(100% - 16px)', cursor: 'pointer', background: '#222' } });
  const zoom = el('input', { type: 'range', min: -460, max: 346, step: 1, style: { flex: 1 } });
  const pct = el('span', { style: { width: '54px', textAlign: 'right', color: 'var(--text2)' } });
  body.append(cv, el('div', { style: { display: 'flex', alignItems: 'center', gap: '8px', padding: '0 10px 8px' } }, pct, zoom));
  let img = null, s = 1;
  const drawThumb = debounce(() => { const d = app.doc; if (!d) { ctx2d(cv).clearRect(0, 0, cv.width, cv.height); return; } const W = Math.max(60, body.clientWidth - 16), H = 112; s = Math.min(W / d.width, H / d.height); cv.width = Math.round(d.width * s); cv.height = Math.round(d.height * s); img = createCanvas(cv.width, cv.height); ctx2d(img).drawImage(d.render(), 0, 0, cv.width, cv.height); drawRect(); }, 150);
  const drawRect = () => {
    const d = app.doc; if (!d || !img) return;
    const g = ctx2d(cv); g.clearRect(0, 0, cv.width, cv.height); g.drawImage(img, 0, 0);
    const a = toDoc(0, 0), b = toDoc(vp.w, vp.h);
    g.strokeStyle = '#ff2b2b'; g.lineWidth = 2; g.strokeRect(a.x * s, a.y * s, (b.x - a.x) * s, (b.y - a.y) * s);
    zoom.value = Math.round(Math.log(d.view.zoom) * 100); pct.textContent = (d.view.zoom * 100).toFixed(d.view.zoom < 1 ? 1 : 0) + '%';
  };
  const pan = (e) => { const d = app.doc; if (!d) return; const r = cv.getBoundingClientRect(); d.view.cx = clamp((e.clientX - r.left) / r.width * d.width, 0, d.width); d.view.cy = clamp((e.clientY - r.top) / r.height * d.height, 0, d.height); viewChanged(); };
  cv.addEventListener('pointerdown', (e) => { cv.setPointerCapture(e.pointerId); pan(e); const mv = (ev) => pan(ev), up = () => { cv.removeEventListener('pointermove', mv); cv.removeEventListener('pointerup', up); }; cv.addEventListener('pointermove', mv); cv.addEventListener('pointerup', up); });
  zoom.oninput = () => setZoom(Math.exp(zoom.value / 100));
  drawThumb();
  const offs = [app.on('doc', drawThumb), app.on('render', drawThumb), app.on('view', drawRect)];
  body._cleanup = () => offs.forEach(f => f());
}
