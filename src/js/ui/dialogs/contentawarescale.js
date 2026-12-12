// Edit › Content-Aware Scale dialog: width and height, Amount, Protect and Protect Skin Tones, with a
// live preview computed on a reduced copy of the layer.
// Resolves to { width, height, amount, protect, protectSkin } (width/height in pixels) or null.
import { el, createCanvas, ctx2d, clamp, debounce } from '../../util.js';
import { modal, numField, sliderRow, selectEl, checkEl } from '../common.js';
import { contentAwareScale } from '../../engine/retarget.js';

export async function contentAwareScaleDialog({ image, protectMask, hasSelection, settings }) {
  const W = image.width, H = image.height;
  const S = { wPct: 100, hPct: 100, amount: 100, protect: 'none', protectSkin: false, constrain: true, ...(settings || {}) };
  if (S.protect === 'selection' && !hasSelection) S.protect = 'none';
  // reduced copy for the preview
  const ps = Math.min(1, 320 / Math.max(W, H));
  const pw = Math.max(1, Math.round(W * ps)), ph = Math.max(1, Math.round(H * ps));
  const full = createCanvas(W, H); ctx2d(full).putImageData(new ImageData(new Uint8ClampedArray(image.data), W, H), 0, 0);
  const small = createCanvas(pw, ph), sg = ctx2d(small); sg.imageSmoothingQuality = 'high'; sg.drawImage(full, 0, 0, pw, ph);
  const smallImg = sg.getImageData(0, 0, pw, ph);
  let smallProtect = null;
  if (protectMask) {
    smallProtect = new Uint8Array(pw * ph);
    for (let y = 0; y < ph; y++) for (let x = 0; x < pw; x++) smallProtect[y * pw + x] = protectMask[Math.min(H - 1, Math.floor(y / ps)) * W + Math.min(W - 1, Math.floor(x / ps))];
  }
  const box = 360;
  const prev = el('canvas', { width: box, height: box, class: 'cas-preview', style: { background: '#2a2a2a', border: '1px solid #111', alignSelf: 'center' } });
  const g = ctx2d(prev);
  const draw = () => {
    const tw = Math.max(1, Math.round(pw * S.wPct / 100)), th = Math.max(1, Math.round(ph * S.hPct / 100));
    const r = contentAwareScale(smallImg, tw, th, { amount: S.amount / 100, protect: S.protect === 'selection' ? smallProtect : null, protectSkin: S.protectSkin });
    const c = createCanvas(r.width, r.height); ctx2d(c).putImageData(new ImageData(r.data, r.width, r.height), 0, 0);
    const k = Math.min(1, (box - 8) / Math.max(pw * Math.max(1, S.wPct / 100), ph * Math.max(1, S.hPct / 100)));
    g.clearRect(0, 0, box, box);
    g.strokeStyle = '#555'; g.setLineDash([3, 3]); g.strokeRect((box - pw * k) / 2 + 0.5, (box - ph * k) / 2 + 0.5, pw * k, ph * k); g.setLineDash([]);
    g.drawImage(c, (box - r.width * k) / 2, (box - r.height * k) / 2, r.width * k, r.height * k);
  };
  const redraw = debounce(draw, 60);
  const wField = numField({ label: 'W:', value: S.wPct, min: 1, max: 1000, unit: '%', width: 60, onInput: (v) => { S.wPct = v; if (S.constrain) { S.hPct = v; hField.set(v); } redraw(); } });
  const hField = numField({ label: 'H:', value: S.hPct, min: 1, max: 1000, unit: '%', width: 60, onInput: (v) => { S.hPct = v; if (S.constrain) { S.wPct = v; wField.set(v); } redraw(); } });
  const protectOpts = [['none', 'None']];
  if (hasSelection) protectOpts.push(['selection', 'Selection']);
  const body = el('div', { style: { display: 'flex', flexDirection: 'column', gap: '10px', width: '380px' } },
    prev,
    el('div', { class: 'row' }, wField, hField, checkEl('Constrain Proportions', S.constrain, (v) => { S.constrain = v; })),
    sliderRow({ label: 'Amount', value: S.amount, min: 0, max: 100, unit: '%', onInput: (v) => { S.amount = v; redraw(); } }),
    el('div', { class: 'row' }, el('label', {}, 'Protect:'), selectEl(protectOpts, S.protect, (v) => { S.protect = v; redraw(); })),
    checkEl('Protect Skin Tones', S.protectSkin, (v) => { S.protectSkin = v; redraw(); }),
    el('div', { style: { color: 'var(--text3)', fontSize: '11px' } }, `Current size: ${W} × ${H} px`));
  draw();
  const ok = await modal({ title: 'Content-Aware Scale', body, className: 'cas-modal' });
  if (!ok) return null;
  return {
    width: clamp(Math.round(W * S.wPct / 100), 1, 30000), height: clamp(Math.round(H * S.hPct / 100), 1, 30000),
    amount: S.amount / 100, protect: S.protect, protectSkin: S.protectSkin,
    settings: { wPct: S.wPct, hPct: S.hPct, amount: S.amount, protect: S.protect, protectSkin: S.protectSkin, constrain: S.constrain },
  };
}
