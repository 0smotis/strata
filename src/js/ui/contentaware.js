// Edit › Content-Aware Fill… workspace.
//
// Left: the image with the sampling area shown as a green overlay and the fill area outlined.
// The Sampling Brush adds to the sampling area (Alt subtracts); the Lasso adds to the fill area
// (Alt subtracts). Right: a live preview of the fill and the settings Photoshop's Content-Aware Fill
// panel has: Sampling Area Options, Fill Settings and Output Settings.
//
// contentAwareFillWorkspace({ image, mask, region }) resolves to
//   { result: Uint8ClampedArray (region RGBA), mask: Uint8Array (fill area), settings } or null on Cancel.
import { el, createCanvas, ctx2d, clamp } from '../util.js';
import { ICONS } from '../icons.js';
import { modal, selectEl, checkEl, sliderRow } from './common.js';
import { retouch } from '../engine/client.js';

const I = (d) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
const SAMPLING_BRUSH = I('<path d="M19.5 3.5c-3 1.5-7.5 6-9.5 9l2 2c3-2 7.5-6.5 9-9.5a1 1 0 0 0-1.5-1.5z"/><path d="M10 12.5c-2 0-3.5 1.5-3.5 3.5 0 1.5-1 2.5-3 3 3.5 1.5 8 .5 8.5-4.5"/><path d="M15 17h6M18 14v6" stroke-width="1.3"/>');

export const CAF_DEFAULTS = { sampling: 'auto', showSampling: true, overlayOpacity: 50, colorAdaptation: 'default', rotation: 'none', scale: false, mirror: false, output: 'current', brushSize: 40 };

// distance-limited ring around the fill area: the Auto sampling area
export function autoSamplingMask(mask, w, h, kind = 'auto') {
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (mask[y * w + x]) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  const out = new Uint8Array(w * h);
  if (x1 < 0) return out;
  const size = Math.max(x1 - x0 + 1, y1 - y0 + 1);
  const R = Math.max(24, Math.round(size * 0.9));
  if (kind === 'rect') {
    for (let y = Math.max(0, y0 - R); y <= Math.min(h - 1, y1 + R); y++) for (let x = Math.max(0, x0 - R); x <= Math.min(w - 1, x1 + R); x++) if (!mask[y * w + x]) out[y * w + x] = 255;
    return out;
  }
  // two-pass chamfer distance to the fill area
  const INF = 1e9, d = new Float32Array(w * h).fill(INF);
  for (let i = 0; i < w * h; i++) if (mask[i]) d[i] = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x; let v = d[i];
    if (x > 0) v = Math.min(v, d[i - 1] + 1);
    if (y > 0) { v = Math.min(v, d[i - w] + 1); if (x > 0) v = Math.min(v, d[i - w - 1] + 1.41); if (x < w - 1) v = Math.min(v, d[i - w + 1] + 1.41); }
    d[i] = v;
  }
  for (let y = h - 1; y >= 0; y--) for (let x = w - 1; x >= 0; x--) {
    const i = y * w + x; let v = d[i];
    if (x < w - 1) v = Math.min(v, d[i + 1] + 1);
    if (y < h - 1) { v = Math.min(v, d[i + w] + 1); if (x < w - 1) v = Math.min(v, d[i + w + 1] + 1.41); if (x > 0) v = Math.min(v, d[i + w - 1] + 1.41); }
    d[i] = v;
  }
  for (let i = 0; i < w * h; i++) if (d[i] > 0 && d[i] <= R) out[i] = 255;
  return out;
}

/**
 * image: ImageData-like {data, width, height} of the region to work in
 * mask:  Uint8Array fill area in region coordinates
 * settings: saved settings (CAF_DEFAULTS shape)
 */
export async function contentAwareFillWorkspace({ image, mask, settings }) {
  const w = image.width, h = image.height;
  const S = { ...CAF_DEFAULTS, ...(settings || {}) };
  const fill = new Uint8Array(mask);
  let samp = S.sampling === 'custom' ? autoSamplingMask(fill, w, h, 'auto') : autoSamplingMask(fill, w, h, S.sampling === 'rect' ? 'rect' : 'auto');
  const src = createCanvas(w, h); ctx2d(src).putImageData(new ImageData(new Uint8ClampedArray(image.data), w, h), 0, 0);
  const viewW = clamp(Math.floor((innerWidth - 420) / 2), 240, 900), viewH = clamp(Math.floor(innerHeight - 220), 240, 900);
  const scale = Math.min(viewW / w, viewH / h, 4);
  const cw = Math.max(1, Math.round(w * scale)), ch = Math.max(1, Math.round(h * scale));
  const left = el('canvas', { width: cw, height: ch, class: 'caf-left', style: { background: '#222', cursor: 'crosshair', touchAction: 'none' } });
  const right = el('canvas', { width: cw, height: ch, class: 'caf-preview', style: { background: '#222' } });
  const lg = ctx2d(left), rg = ctx2d(right);
  let tool = 'brush', result = null, busy = false, pending = false, seq = 0;
  const status = el('div', { class: 'caf-status', style: { color: 'var(--text3)', fontSize: '11px', minHeight: '14px' } });

  const ovl = createCanvas(w, h), og = ctx2d(ovl);
  function drawLeft() {
    lg.imageSmoothingEnabled = scale < 1;
    lg.clearRect(0, 0, cw, ch);
    lg.drawImage(src, 0, 0, cw, ch);
    const id = og.createImageData(w, h), d = id.data;
    for (let i = 0; i < w * h; i++) {
      if (fill[i]) { d[i * 4] = 230; d[i * 4 + 1] = 60; d[i * 4 + 2] = 60; d[i * 4 + 3] = 90; }
      else if (S.showSampling && samp[i]) { d[i * 4] = 40; d[i * 4 + 1] = 200; d[i * 4 + 2] = 70; d[i * 4 + 3] = Math.round(S.overlayOpacity / 100 * 255); }
    }
    og.putImageData(id, 0, 0);
    lg.drawImage(ovl, 0, 0, cw, ch);
  }
  function drawRight() {
    rg.imageSmoothingEnabled = scale < 1;
    rg.clearRect(0, 0, cw, ch);
    if (result) { const c = createCanvas(w, h); ctx2d(c).putImageData(new ImageData(new Uint8ClampedArray(result), w, h), 0, 0); rg.drawImage(c, 0, 0, cw, ch); }
    else rg.drawImage(src, 0, 0, cw, ch);
  }
  async function runPreview() {
    if (busy) { pending = true; return; }
    busy = true; pending = false;
    const my = ++seq;
    status.textContent = 'Updating preview…';
    try {
      const r = await retouch('contentAwareFill', { img: { data: new Uint8ClampedArray(image.data), width: w, height: h }, mask: fill, opts: { sourceMask: samp, colorAdaptation: S.colorAdaptation, rotation: S.rotation, scale: S.scale, mirror: S.mirror } }, (f) => { status.textContent = `Updating preview… ${Math.round(f * 100)}%`; });
      if (my === seq) { result = r; drawRight(); status.textContent = ''; }
    } catch (e) { console.error(e); status.textContent = e.message || String(e); }
    busy = false;
    if (pending) runPreview();
  }
  let timer = 0;
  const schedule = () => { clearTimeout(timer); timer = setTimeout(runPreview, 250); };

  // drawing on the left canvas
  const toImg = (e) => { const r = left.getBoundingClientRect(); return { x: (e.clientX - r.left) / scale, y: (e.clientY - r.top) / scale }; };
  let stroke = null;
  const dab = (p, sub) => {
    const R = S.brushSize / 2;
    for (let y = Math.max(0, Math.floor(p.y - R)); y <= Math.min(h - 1, Math.ceil(p.y + R)); y++) {
      for (let x = Math.max(0, Math.floor(p.x - R)); x <= Math.min(w - 1, Math.ceil(p.x + R)); x++) {
        if ((x + 0.5 - p.x) ** 2 + (y + 0.5 - p.y) ** 2 > R * R) continue;
        const i = y * w + x;
        samp[i] = sub || fill[i] ? 0 : 255;
      }
    }
  };
  left.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    left.setPointerCapture(e.pointerId);
    const p = toImg(e);
    stroke = { sub: e.altKey, pts: [p], last: p };
    if (tool === 'brush') { setSampling('custom', false); dab(p, stroke.sub); drawLeft(); }
  });
  left.addEventListener('pointermove', (e) => {
    if (!stroke) return;
    const p = toImg(e);
    if (tool === 'brush') {
      const n = Math.max(1, Math.ceil(Math.hypot(p.x - stroke.last.x, p.y - stroke.last.y) / Math.max(1, S.brushSize / 4)));
      for (let k = 1; k <= n; k++) dab({ x: stroke.last.x + (p.x - stroke.last.x) * k / n, y: stroke.last.y + (p.y - stroke.last.y) * k / n }, stroke.sub);
      stroke.last = p; drawLeft();
    } else {
      stroke.pts.push(p); drawLeft();
      lg.strokeStyle = '#fff'; lg.setLineDash([4, 4]); lg.beginPath();
      stroke.pts.forEach((q, k) => (k ? lg.lineTo(q.x * scale, q.y * scale) : lg.moveTo(q.x * scale, q.y * scale))); lg.stroke(); lg.setLineDash([]);
    }
  });
  left.addEventListener('pointerup', () => {
    if (!stroke) return;
    const st = stroke; stroke = null;
    if (tool === 'lasso' && st.pts.length > 2) {
      const c = createCanvas(w, h), g = ctx2d(c);
      g.fillStyle = '#fff'; g.beginPath(); st.pts.forEach((q, k) => (k ? g.lineTo(q.x, q.y) : g.moveTo(q.x, q.y))); g.closePath(); g.fill();
      const d = g.getImageData(0, 0, w, h).data;
      for (let i = 0; i < w * h; i++) if (d[i * 4 + 3] > 127) { fill[i] = st.sub ? 0 : 255; if (!st.sub) samp[i] = 0; }
      if (S.sampling !== 'custom') samp = autoSamplingMask(fill, w, h, S.sampling === 'rect' ? 'rect' : 'auto');
    }
    drawLeft(); schedule();
  });

  // settings column
  const toolBtn = (id, html, title) => el('button', { class: 'ibtn' + (tool === id ? ' on' : ''), html, title, 'data-tool': id, onclick: (e) => { tool = id; for (const b of tools.children) b.classList.toggle('on', b.dataset.tool === id); } });
  const tools = el('div', { class: 'caf-tools', style: { display: 'flex', flexDirection: 'column', gap: '4px' } },
    toolBtn('brush', SAMPLING_BRUSH, 'Sampling Brush Tool: paint to add to the sampling area (Alt subtracts)'),
    toolBtn('lasso', ICONS.lasso, 'Lasso Tool: draw to add to the fill area (Alt subtracts)'));
  const samplingSeg = el('div', { class: 'seg' });
  function setSampling(v, rebuild = true) {
    S.sampling = v;
    for (const b of samplingSeg.children) b.classList.toggle('on', b.dataset.v === v);
    if (rebuild && v !== 'custom') samp = autoSamplingMask(fill, w, h, v === 'rect' ? 'rect' : 'auto');
    if (rebuild && v === 'custom') samp = new Uint8Array(w * h);
    drawLeft();
    if (rebuild) schedule();
  }
  for (const [v, n] of [['auto', 'Auto'], ['rect', 'Rectangular'], ['custom', 'Custom']]) samplingSeg.append(el('button', { class: 'ibtn' + (S.sampling === v ? ' on' : ''), 'data-v': v, style: { padding: '2px 10px', fontSize: '11px' }, onclick: () => setSampling(v) }, n));
  const row = (label, node) => el('div', { class: 'row' }, el('label', {}, label), node);
  const h4 = (t) => el('div', { style: { fontWeight: 600, marginTop: '6px' } }, t);
  const settingsCol = el('div', { class: 'caf-settings', style: { width: '300px', display: 'flex', flexDirection: 'column', gap: '8px' } },
    h4('Sampling Area Options'), samplingSeg,
    checkEl('Show Sampling Area', S.showSampling, (v) => { S.showSampling = v; drawLeft(); }),
    sliderRow({ label: 'Opacity', value: S.overlayOpacity, min: 0, max: 100, unit: '%', onInput: (v) => { S.overlayOpacity = v; drawLeft(); } }),
    sliderRow({ label: 'Brush Size', value: S.brushSize, min: 1, max: 500, unit: 'px', onInput: (v) => { S.brushSize = v; } }),
    h4('Fill Settings'),
    row('Color Adaptation:', selectEl([['none', 'None'], ['default', 'Default'], ['high', 'High'], ['veryHigh', 'Very High']], S.colorAdaptation, (v) => { S.colorAdaptation = v; schedule(); })),
    row('Rotation Adaptation:', selectEl([['none', 'None'], ['low', 'Low'], ['medium', 'Medium'], ['high', 'High'], ['full', 'Full']], S.rotation, (v) => { S.rotation = v; schedule(); })),
    checkEl('Scale', S.scale, (v) => { S.scale = v; schedule(); }),
    checkEl('Mirror', S.mirror, (v) => { S.mirror = v; schedule(); }),
    h4('Output Settings'),
    row('Output To:', selectEl([['current', 'Current Layer'], ['new', 'New Layer'], ['duplicate', 'Duplicate Layer']], S.output, (v) => { S.output = v; })),
    status);
  const body = el('div', { class: 'caf', style: { display: 'flex', gap: '12px', alignItems: 'flex-start' } },
    tools,
    el('div', {}, el('div', { style: { color: 'var(--text2)', marginBottom: '4px' } }, 'Sampling area'), left),
    el('div', {}, el('div', { style: { color: 'var(--text2)', marginBottom: '4px' } }, 'Preview'), right),
    settingsCol);
  drawLeft(); drawRight();
  runPreview();
  const r = await modal({
    title: 'Content-Aware Fill', body, className: 'caf-modal',
    buttons: [{ label: 'Reset', value: 'reset' }, '-', { label: 'Cancel', value: null }, { label: 'OK', primary: true, value: 'ok' }],
    onOpen: (api) => { api.box.__caf = { get busy() { return busy || pending; }, get result() { return result; } }; },
  });
  clearTimeout(timer);
  if (r === 'reset') return contentAwareFillWorkspace({ image, mask, settings: { ...CAF_DEFAULTS } });
  if (r !== 'ok') return null;
  // make sure the result matches the final settings
  while (busy || pending) await new Promise((res) => setTimeout(res, 50));
  if (!result) await runPreview();
  if (!result) return null;
  const { brushSize, overlayOpacity, showSampling, sampling, colorAdaptation, rotation, scale: sc, mirror, output } = S;
  return { result, mask: fill, settings: { brushSize, overlayOpacity, showSampling, sampling: sampling === 'custom' ? 'auto' : sampling, colorAdaptation, rotation, scale: sc, mirror, output } };
}
