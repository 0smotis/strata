// Generic filter dialog with live canvas preview.
import { el, debounce } from '../../util.js';
import { modal, sliderRow, selectEl, checkEl, colorEl } from '../common.js';
import { FILTERS } from '../../engine/filters.js';

// ---------- Filter dialog with live canvas preview ----------
function paramControl(spec, p, onInput, onChange) {
  const t = spec.type || 'range';
  if (t === 'select') return el('div', { class: 'row' }, el('label', {}, spec.label), selectEl(spec.options.map(o => [o.value, o.label]), p[spec.key], (v) => { p[spec.key] = isNaN(Number(v)) || typeof spec.default === 'string' ? v : Number(v); onChange(); }));
  if (t === 'checkbox') return checkEl(spec.label, p[spec.key], (v) => { p[spec.key] = v; onChange(); });
  if (t === 'color') return el('div', { class: 'row' }, el('label', {}, spec.label), colorEl(p[spec.key], (v) => { p[spec.key] = v; onChange(); }));
  return sliderRow({ label: spec.label, value: p[spec.key], min: spec.min ?? -180, max: spec.max ?? 180, step: spec.step || 1, unit: spec.unit || (t === 'angle' ? '°' : ''), onInput: (v) => { p[spec.key] = v; onInput(); }, onChange: (v) => { p[spec.key] = v; onChange(); } });
}

export async function filterDialog(key, params, runPreview) {
  const F = FILTERS[key];
  const p = { ...params };
  let previewOn = true;
  const body = el('div', { style: { minWidth: '420px' } });
  const doPreview = debounce(() => { if (previewOn) runPreview(p); }, 120);
  for (const spec of F.params) body.append(paramControl(spec, p, doPreview, doPreview));
  const prev = checkEl('Preview', true, (v) => { previewOn = v; runPreview(v ? p : null); });
  setTimeout(() => runPreview(p), 0);
  const r = await modal({ title: F.name.replace('…', ''), body, buttons: [{ node: prev }, '-', { label: 'Cancel', value: null }, { label: 'OK', value: () => p, primary: true }] });
  return r;
}
