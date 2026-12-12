// Brush Settings panel.
import { app } from '../../state.js';
import { el, ctx2d } from '../../util.js';
import { sliderRow, checkEl } from '../common.js';
import { brushTip } from '../../tools/paint.js';

// ---------- Brush Settings ----------
export function brushSettingsPanel(body) {
  const wrap = el('div', { class: 'props' }); body.append(wrap);
  const render = () => {
    wrap.innerHTML = '';
    const id = app.tool, o = app.opts[id];
    if (!o || o.size == null || o.hardness == null) { wrap.append(el('div', { class: 'muted' }, 'Select a painting tool (Brush, Pencil, Eraser, Clone Stamp, History Brush…) to edit its brush settings.')); return; }
    const dyn = o.dynamics || (o.dynamics = { shapeOn: false, sizeJitter: 0, minDiameter: 0, angleJitter: 0, angleFollow: false, roundnessJitter: 0, minRoundness: 25, scatterOn: false, scatter: 0, bothAxes: false, count: 1, countJitter: 0, colorOn: false, fgbgJitter: 0, hueJitter: 0, satJitter: 0, brightJitter: 0, transferOn: false, opacityJitter: 0, flowJitter: 0 });
    const save = () => { try { localStorage.setItem('strata.opts', JSON.stringify(app.opts)); } catch {} drawPreview(); app.emit('opts', id, 'dyn'); };
    const S = (label, obj, k, min, max, unit = '%', scale = 1) => sliderRow({ label, value: Math.round(obj[k] * scale), min, max, unit, onInput: (v) => { obj[k] = v / scale; save(); } });
    const section = (title, key, ...rows) => { const box = el('div', { style: { display: dyn[key] ? 'flex' : 'none', flexDirection: 'column', gap: '6px', paddingLeft: '8px' } }, ...rows); const c = checkEl(title, dyn[key], (v) => { dyn[key] = v; box.style.display = v ? 'flex' : 'none'; save(); }); c.style.fontWeight = '600'; return [c, box]; };
    const prev = el('canvas', { width: 280, height: 70, style: { width: '100%', height: '70px', background: '#fff', border: '1px solid #111' } });
    wrap.append(el('h4', {}, 'Brush Tip Shape'), S('Size', o, 'size', 1, 1000, 'px'), S('Hardness', o, 'hardness', 0, 100, '%', 100), S('Spacing', o, 'spacing', 1, 300), S('Angle', o, 'angle', -180, 180, '°'), S('Roundness', o, 'roundness', 1, 100),
      ...section('Shape Dynamics', 'shapeOn', S('Size Jitter', dyn, 'sizeJitter', 0, 100), S('Minimum Diameter', dyn, 'minDiameter', 0, 100), S('Angle Jitter', dyn, 'angleJitter', 0, 100), checkEl('Angle follows direction', dyn.angleFollow, (v) => { dyn.angleFollow = v; save(); }), S('Roundness Jitter', dyn, 'roundnessJitter', 0, 100), S('Minimum Roundness', dyn, 'minRoundness', 1, 100)),
      ...section('Scattering', 'scatterOn', S('Scatter', dyn, 'scatter', 0, 1000), checkEl('Both Axes', dyn.bothAxes, (v) => { dyn.bothAxes = v; save(); }), S('Count', dyn, 'count', 1, 16, ''), S('Count Jitter', dyn, 'countJitter', 0, 100)),
      ...section('Color Dynamics', 'colorOn', S('Foreground/Background Jitter', dyn, 'fgbgJitter', 0, 100), S('Hue Jitter', dyn, 'hueJitter', 0, 100), S('Saturation Jitter', dyn, 'satJitter', 0, 100), S('Brightness Jitter', dyn, 'brightJitter', 0, 100)),
      ...section('Transfer', 'transferOn', S('Opacity Jitter', dyn, 'opacityJitter', 0, 100), S('Flow Jitter', dyn, 'flowJitter', 0, 100)),
      checkEl('Smoothing', (o.smoothing || 0) > 0, (v) => { o.smoothing = v ? 10 : 0; save(); }), checkEl('Build-up (Airbrush)', !!o.airbrush, (v) => { o.airbrush = v; save(); }),
      el('h4', {}, 'Preview'), prev);
    function drawPreview() {
      const g = ctx2d(prev); g.globalCompositeOperation = 'source-over'; g.fillStyle = '#fff'; g.fillRect(0, 0, 280, 70);
      const sz = Math.min(o.size, 40), step = Math.max(1, sz * (o.spacing || 25) / 100);
      for (let x = 20; x < 260; x += step) {
        const y = 35 + Math.sin(x / 40) * 15; let s = sz, ang = o.angle || 0, rd = o.roundness || 100, px = x, py = y;
        if (dyn.shapeOn) { s *= 1 - Math.random() * dyn.sizeJitter / 100 * (1 - dyn.minDiameter / 100); ang += (Math.random() * 2 - 1) * dyn.angleJitter / 100 * 180; rd = Math.max(dyn.minRoundness, rd * (1 - Math.random() * dyn.roundnessJitter / 100)); }
        if (dyn.scatterOn) py += (Math.random() * 2 - 1) * sz * dyn.scatter / 100 * 0.5;
        const t = brushTip(Math.max(1, s), o.hardness, '#000000', { roundness: Math.round(rd), angle: Math.round(ang) });
        g.globalAlpha = (o.flow ?? 100) / 100 * (dyn.transferOn ? 1 - Math.random() * dyn.flowJitter / 100 : 1); g.drawImage(t.canvas, px - t.d / 2, py - t.d / 2);
      }
      g.globalAlpha = 1;
    }
    drawPreview();
  };
  render();
  const offs = [app.on('tool', render)];
  body._cleanup = () => offs.forEach(f => f());
}
