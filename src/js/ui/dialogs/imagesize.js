// Image Size dialog.
import { el } from '../../util.js';
import { ICONS } from '../../icons.js';
import { modal, selectEl, checkEl } from '../common.js';

// ---------- Image Size ----------
export async function imageSizeDialog(doc) {
  const ratio = doc.width / doc.height;
  let constrain = true;
  const W = el('input', { type: 'number', value: doc.width, min: 1 }), H = el('input', { type: 'number', value: doc.height, min: 1 });
  const unit = selectEl([['px', 'Pixels'], ['pct', 'Percent']], 'px', (v) => { if (v === 'pct') { W.value = 100; H.value = 100; } else { W.value = doc.width; H.value = doc.height; } });
  const R = el('input', { type: 'number', value: doc.resolution });
  const res = selectEl([['auto', 'Automatic'], ['preserve', 'Preserve Details (enlargement)'], ['bicubicSmoother', 'Bicubic Smoother (enlargement)'], ['bicubicSharper', 'Bicubic Sharper (reduction)'], ['bicubic', 'Bicubic (smooth gradients)'], ['nearest', 'Nearest Neighbor (hard edges)'], ['bilinear', 'Bilinear']], 'auto');
  const resample = checkEl('Resample', true);
  const info = el('div', { class: 'muted' });
  const upd = () => { const [w, h] = vals(); info.textContent = `Image Size: ${(w * h * 4 / 1048576).toFixed(1)}M  (was ${(doc.width * doc.height * 4 / 1048576).toFixed(1)}M)  ·  ${w} × ${h} px`; };
  const vals = () => unit.value === 'pct' ? [Math.round(doc.width * W.value / 100), Math.round(doc.height * H.value / 100)] : [Math.round(Number(W.value)), Math.round(Number(H.value))];
  W.oninput = () => { if (constrain) H.value = unit.value === 'pct' ? W.value : Math.round(W.value / ratio); upd(); };
  H.oninput = () => { if (constrain) W.value = unit.value === 'pct' ? H.value : Math.round(H.value * ratio); upd(); };
  const link = el('button', { class: 'ibtn on', title: 'Constrain aspect ratio', html: ICONS.link, onclick: () => { constrain = !constrain; link.classList.toggle('on', constrain); } });
  for (const i of [W, H, R]) i.onkeydown = (e) => { if (e.key !== 'Enter' && e.key !== 'Escape') e.stopPropagation(); };
  upd();
  const body = el('div', {}, info, el('div', { class: 'row' }, el('label', {}, 'Fit To:'), selectEl([['orig', 'Original Size'], ['1920', '1920 × 1080'], ['1280', '1280 × 720'], ['1024', '1024 × 768'], ['800', '800 × 600'], ['640', '640 × 480']], 'orig', (v) => { const m = { orig: [doc.width, doc.height], 1920: [1920, 1080], 1280: [1280, 720], 1024: [1024, 768], 800: [800, 600], 640: [640, 480] }[v]; unit.value = 'px'; const s = Math.min(m[0] / doc.width, m[1] / doc.height); W.value = Math.round(doc.width * (v === 'orig' ? 1 : s)); H.value = Math.round(doc.height * (v === 'orig' ? 1 : s)); upd(); })),
    el('div', { class: 'row' }, el('label', {}, 'Width:'), W, unit, link), el('div', { class: 'row' }, el('label', {}, 'Height:'), H),
    el('div', { class: 'row' }, el('label', {}, 'Resolution:'), R, el('span', { class: 'muted' }, 'Pixels/Inch')), el('div', { class: 'row' }, resample, res));
  const r = await modal({ title: 'Image Size', body, buttons: [{ label: 'Cancel', value: null }, { label: 'OK', primary: true, value: () => { const [w, h] = vals(); return { width: w, height: h, resolution: Number(R.value) || doc.resolution, method: resample.input.checked ? res.value : 'none' }; } }] });
  return r;
}
