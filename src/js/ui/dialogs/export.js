// Export As dialog.
import { el, ctx2d, debounce } from '../../util.js';
import { modal, sliderRow, selectEl } from '../common.js';

// ---------- Export As ----------
export async function exportDialog(doc) {
  let fmt = 'png', q = 92, scale = 100;
  const prevBox = el('div', { class: 'preview-box', style: { width: '320px', height: '240px' } });
  const cv = el('canvas'); prevBox.append(cv);
  const sizeInfo = el('div', { class: 'muted' });
  const comp = doc.render(true);
  const upd = debounce(async () => {
    const w = Math.max(1, Math.round(doc.width * scale / 100)), h = Math.max(1, Math.round(doc.height * scale / 100));
    const { exportBytes } = await import('../../doc/io.js');
    const bytes = await exportBytes(doc, fmt, q / 100, { width: w, height: h });
    sizeInfo.textContent = `${w} × ${h} px · ${(bytes.length / 1024).toFixed(1)} KB`;
    const img = await createImageBitmap(new Blob([bytes]));
    cv.width = img.width; cv.height = img.height; ctx2d(cv).drawImage(img, 0, 0);
  }, 150);
  const qRow = sliderRow({ label: 'Quality', value: q, min: 1, max: 100, unit: '%', onInput: (v) => { q = v; upd(); } });
  const body = el('div', { style: { display: 'flex', gap: '16px' } }, prevBox, el('div', { style: { display: 'flex', flexDirection: 'column', gap: '10px', width: '300px' } },
    el('div', { class: 'row' }, el('label', {}, 'Format'), selectEl([['png', 'PNG'], ['jpeg', 'JPG'], ['webp', 'WebP']], fmt, (v) => { fmt = v; qRow.style.display = v === 'png' ? 'none' : ''; upd(); })), qRow,
    sliderRow({ label: 'Scale', value: scale, min: 5, max: 400, unit: '%', onInput: (v) => { scale = v; upd(); } }), sizeInfo));
  qRow.style.display = 'none';
  upd();
  return modal({ title: 'Export As', body, buttons: [{ label: 'Cancel', value: null }, { label: 'Export…', value: () => ({ fmt, q: q / 100, scale }), primary: true }] });
}
