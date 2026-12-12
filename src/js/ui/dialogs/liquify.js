// Liquify dialog.
import { el, $$, createCanvas, ctx2d, clamp } from '../../util.js';
import { ICONS } from '../../icons.js';
import { modal, sliderRow, checkEl } from '../common.js';

// ---------- Liquify ----------
export async function liquifyDialog(srcCanvas) {
  const maxD = Math.min(innerWidth - 360, innerHeight - 200, 900);
  const s = Math.min(1, maxD / Math.max(srcCanvas.width, srcCanvas.height));
  const W = Math.max(1, Math.round(srcCanvas.width * s)), H = Math.max(1, Math.round(srcCanvas.height * s));
  const small = createCanvas(W, H); ctx2d(small).drawImage(srcCanvas, 0, 0, W, H);
  const src = ctx2d(small).getImageData(0, 0, W, H);
  const dx = new Float32Array(W * H), dy = new Float32Array(W * H), frozen = new Uint8Array(W * H);
  const stage = el('canvas', { class: 'stage', width: W, height: H });
  const g = ctx2d(stage); const out = g.createImageData(W, H);
  let tool = 'warp', size = 100, pressure = 50, rate = 80, showMask = true;
  const render = () => {
    const sd = src.data, od = out.data;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const k = y * W + x, sx = clamp(x + dx[k], 0, W - 1), sy = clamp(y + dy[k], 0, H - 1);
      const x0 = Math.floor(sx), y0 = Math.floor(sy), x1 = Math.min(W - 1, x0 + 1), y1 = Math.min(H - 1, y0 + 1), fx = sx - x0, fy = sy - y0;
      for (let c = 0; c < 4; c++) { const a = sd[(y0 * W + x0) * 4 + c], b = sd[(y0 * W + x1) * 4 + c], cc = sd[(y1 * W + x0) * 4 + c], d = sd[(y1 * W + x1) * 4 + c]; od[k * 4 + c] = (a * (1 - fx) + b * fx) * (1 - fy) + (cc * (1 - fx) + d * fx) * fy; }
      if (showMask && frozen[k]) { od[k * 4] = od[k * 4] * 0.5 + 127; od[k * 4 + 1] *= 0.5; od[k * 4 + 2] *= 0.5; }
    }
    g.putImageData(out, 0, 0);
    if (hover) { g.strokeStyle = '#fff'; g.beginPath(); g.arc(hover.x, hover.y, size * s / 2, 0, Math.PI * 2); g.stroke(); g.strokeStyle = '#000'; g.beginPath(); g.arc(hover.x, hover.y, size * s / 2 + 1, 0, Math.PI * 2); g.stroke(); }
  };
  let hover = null, last = null, down = false, raf = 0;
  const sched = () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; render(); }); };
  const apply = (x, y, mx, my) => {
    const R = size * s / 2, P = pressure / 100;
    for (let yy = Math.max(0, Math.floor(y - R)); yy < Math.min(H, Math.ceil(y + R)); yy++) for (let xx = Math.max(0, Math.floor(x - R)); xx < Math.min(W, Math.ceil(x + R)); xx++) {
      const d = Math.hypot(xx - x, yy - y) / R; if (d >= 1) continue;
      const k = yy * W + xx; if (frozen[k] && tool !== 'thaw') continue;
      const f = (1 - d * d) ** 2 * P;
      if (tool === 'warp') { dx[k] -= mx * f; dy[k] -= my * f; }
      else if (tool === 'reconstruct') { dx[k] *= 1 - f * 0.3; dy[k] *= 1 - f * 0.3; }
      else if (tool === 'pucker' || tool === 'bloat') { const sgn = tool === 'pucker' ? 1 : -1; dx[k] += (xx - x) * f * 0.06 * sgn * rate / 50; dy[k] += (yy - y) * f * 0.06 * sgn * rate / 50; }
      else if (tool === 'twirl' || tool === 'twirlL') { const a = f * 0.08 * (tool === 'twirl' ? 1 : -1) * rate / 50, rx = xx - x, ry = yy - y; dx[k] += rx * Math.cos(a) - ry * Math.sin(a) - rx; dy[k] += rx * Math.sin(a) + ry * Math.cos(a) - ry; }
      else if (tool === 'freeze') frozen[k] = 1; else if (tool === 'thaw') frozen[k] = 0;
    }
  };
  const pos = (e) => { const r = stage.getBoundingClientRect(); return { x: (e.clientX - r.left) * W / r.width, y: (e.clientY - r.top) * H / r.height }; };
  let timer;
  stage.addEventListener('pointerdown', (e) => { stage.setPointerCapture(e.pointerId); down = true; last = pos(e); apply(last.x, last.y, 0, 0); sched(); if (tool !== 'warp') timer = setInterval(() => { if (hover) { apply(hover.x, hover.y, 0, 0); sched(); } }, 40); });
  stage.addEventListener('pointermove', (e) => { hover = pos(e); if (down) { const p = hover; apply(p.x, p.y, p.x - last.x, p.y - last.y); last = p; } sched(); });
  stage.addEventListener('pointerup', () => { down = false; clearInterval(timer); });
  stage.addEventListener('pointerleave', () => { hover = null; sched(); });
  const tb = (id, icon, title) => el('button', { class: 'ibtn' + (tool === id ? ' on' : ''), title, html: ICONS[icon], onclick: (e) => { tool = id; $$('.liq .tools .ibtn').forEach(b => b.classList.remove('on')); e.currentTarget.classList.add('on'); } });
  const tools = el('div', { class: 'tools' }, tb('warp', 'liquify', 'Forward Warp Tool (W)'), tb('reconstruct', 'reconstruct', 'Reconstruct Tool (R)'), tb('twirl', 'twirl', 'Twirl Clockwise Tool (C)'), tb('pucker', 'pucker', 'Pucker Tool (S)'), tb('bloat', 'bloat', 'Bloat Tool (B)'), tb('freeze', 'freeze', 'Freeze Mask Tool (F)'), tb('thaw', 'thaw', 'Thaw Mask Tool (D)'));
  const side = el('div', { class: 'side' },
    el('div', { style: { fontWeight: 600 } }, 'Brush Tool Options'),
    sliderRow({ label: 'Size', value: size, min: 1, max: 1500, onInput: (v) => size = v }), sliderRow({ label: 'Pressure', value: pressure, min: 1, max: 100, onInput: (v) => pressure = v }), sliderRow({ label: 'Rate', value: rate, min: 0, max: 100, onInput: (v) => rate = v }),
    checkEl('Show Mask', true, (v) => { showMask = v; sched(); }),
    el('div', { class: 'btnrow' }, el('button', { class: 'btn', onclick: () => { dx.fill(0); dy.fill(0); sched(); } }, 'Restore All'), el('button', { class: 'btn', onclick: () => { frozen.fill(0); sched(); } }, 'None (mask)')));
  render();
  const r = await modal({ title: 'Liquify', body: el('div', { class: 'liq' }, tools, el('div', {}, stage), side), buttons: [{ label: 'Cancel', value: null }, { label: 'OK', value: true, primary: true }],
    onKey: (e) => { const m = { w: 'warp', r: 'reconstruct', c: 'twirl', s: 'pucker', b: 'bloat', f: 'freeze', d: 'thaw' }[e.key.toLowerCase()]; if (m && !e.ctrlKey && e.target.tagName !== 'INPUT') { tool = m; return true; } if (e.key === '[' || e.key === ']') { size = clamp(size + (e.key === ']' ? 10 : -10), 1, 1500); sched(); return true; } return false; } });
  if (!r) return null;
  // apply displacement at full resolution
  const FW = srcCanvas.width, FH = srcCanvas.height;
  const full = ctx2d(srcCanvas).getImageData(0, 0, FW, FH), fo = new ImageData(FW, FH), sd = full.data, od = fo.data;
  for (let y = 0; y < FH; y++) for (let x = 0; x < FW; x++) {
    const sx0 = x * s, sy0 = y * s;
    const ix = clamp(Math.floor(sx0), 0, W - 1), iy = clamp(Math.floor(sy0), 0, H - 1), ix1 = Math.min(W - 1, ix + 1), iy1 = Math.min(H - 1, iy + 1), fx = sx0 - ix, fy = sy0 - iy;
    const bil = (a) => (a[iy * W + ix] * (1 - fx) + a[iy * W + ix1] * fx) * (1 - fy) + (a[iy1 * W + ix] * (1 - fx) + a[iy1 * W + ix1] * fx) * fy;
    const sx = clamp(x + bil(dx) / s, 0, FW - 1), sy = clamp(y + bil(dy) / s, 0, FH - 1);
    const x0 = Math.floor(sx), y0 = Math.floor(sy), x1 = Math.min(FW - 1, x0 + 1), y1 = Math.min(FH - 1, y0 + 1), ffx = sx - x0, ffy = sy - y0, k = (y * FW + x) * 4;
    for (let c = 0; c < 4; c++) { const a = sd[(y0 * FW + x0) * 4 + c], b = sd[(y0 * FW + x1) * 4 + c], cc = sd[(y1 * FW + x0) * 4 + c], d = sd[(y1 * FW + x1) * 4 + c]; od[k + c] = (a * (1 - ffx) + b * ffx) * (1 - ffy) + (cc * (1 - ffx) + d * ffx) * ffy; }
  }
  return fo;
}
