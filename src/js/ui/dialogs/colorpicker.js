// Color Picker dialog.
import { app } from '../../state.js';
import { el, clamp, hexToRgb, rgbToHex, rgbToHsv, hsvToRgb, rgbToLab, rgbToCmyk } from '../../util.js';
import { modal, checkEl, toast } from '../common.js';

// ---------- Color Picker ----------
export async function colorPickerDialog(initial, title = 'Color Picker (Foreground Color)') {
  let { r, g, b } = hexToRgb(initial);
  let hsv = rgbToHsv(r, g, b);
  const sv = el('div', { class: 'sv' }), svc = el('div', { class: 'cur' }); sv.append(svc);
  const hue = el('div', { class: 'hue' }), hc = el('div', { class: 'cur' }); hue.append(hc);
  const newC = el('div'), oldC = el('div', { style: { background: initial }, title: 'Current — click to revert', onclick: () => { ({ r, g, b } = hexToRgb(initial)); hsv = rgbToHsv(r, g, b); upd(); } });
  const f = {}; const mk = (k, max) => { const i = el('input', { type: 'number', min: 0, max, style: { width: '52px' } }); i.onkeydown = (e) => { if (e.key !== 'Enter' && e.key !== 'Escape') e.stopPropagation(); }; f[k] = i; return i; };
  const hex = el('input', { type: 'text', style: { width: '80px' } }); hex.onkeydown = (e) => { if (e.key !== 'Enter' && e.key !== 'Escape') e.stopPropagation(); };
  const lab = el('div', { class: 'muted' }), cmyk = el('div', { class: 'muted' });
  const fields = el('div', { class: 'fields' },
    el('label', {}, 'H:'), mk('h', 360), el('span', {}, '°'), el('label', {}, 'S:'), mk('s', 100), el('span', {}, '%'), el('label', {}, 'B:'), mk('v', 100), el('span', {}, '%'),
    el('label', {}, 'R:'), mk('r', 255), el('span'), el('label', {}, 'G:'), mk('g', 255), el('span'), el('label', {}, 'B:'), mk('b', 255), el('span'),
    el('label', {}, '#'), hex, el('span'));
  const webOnly = checkEl('Only Web Colors', false, () => upd());
  const swatch = el('div', { class: 'swatch2' }, el('div', { style: { height: '14px', textAlign: 'center', fontSize: '10px', color: 'var(--text2)' } }, 'new'), newC, oldC, el('div', { style: { height: '14px', textAlign: 'center', fontSize: '10px', color: 'var(--text2)' } }, 'current'));
  const body = el('div', { class: 'cpick' }, sv, hue, el('div', { style: { display: 'flex', flexDirection: 'column', gap: '10px' } }, el('div', { style: { display: 'flex', gap: '12px' } }, swatch, fields), lab, cmyk, webOnly));
  const upd = (fromHsv) => {
    if (fromHsv) ({ r, g, b } = hsvToRgb(hsv.h, hsv.s, hsv.v));
    if (webOnly.input.checked) { [r, g, b] = [r, g, b].map(v => Math.round(v / 51) * 51); }
    sv.style.background = `linear-gradient(to top,#000,transparent),linear-gradient(to right,#fff,hsl(${hsv.h},100%,50%))`;
    svc.style.left = hsv.s / 100 * 256 + 'px'; svc.style.top = (1 - hsv.v / 100) * 256 + 'px'; hc.style.top = (1 - hsv.h / 360) * 256 + 'px';
    const hx = rgbToHex(r, g, b); newC.style.background = hx;
    const vals = { h: Math.round(hsv.h), s: Math.round(hsv.s), v: Math.round(hsv.v), r, g, b };
    for (const k in f) if (document.activeElement !== f[k]) f[k].value = vals[k];
    if (document.activeElement !== hex) hex.value = hx.slice(1);
    const L = rgbToLab(r, g, b); lab.textContent = `L: ${Math.round(L.L)}  a: ${Math.round(L.a)}  b: ${Math.round(L.b)}`;
    const c = rgbToCmyk(r, g, b); cmyk.textContent = `C: ${c.c}%  M: ${c.m}%  Y: ${c.y}%  K: ${c.k}%`;
  };
  const drag = (elm, fn) => elm.addEventListener('pointerdown', (e) => { elm.setPointerCapture(e.pointerId); fn(e); const mv = (ev) => fn(ev); const up = () => { elm.removeEventListener('pointermove', mv); elm.removeEventListener('pointerup', up); }; elm.addEventListener('pointermove', mv); elm.addEventListener('pointerup', up); });
  drag(sv, (e) => { const rr = sv.getBoundingClientRect(); hsv.s = clamp((e.clientX - rr.left) / rr.width * 100, 0, 100); hsv.v = clamp(100 - (e.clientY - rr.top) / rr.height * 100, 0, 100); upd(true); });
  drag(hue, (e) => { const rr = hue.getBoundingClientRect(); hsv.h = clamp((1 - (e.clientY - rr.top) / rr.height) * 360, 0, 359.9); upd(true); });
  for (const k of ['h', 's', 'v']) f[k].onchange = () => { hsv[k] = Number(f[k].value) || 0; upd(true); };
  for (const k of ['r', 'g', 'b']) f[k].onchange = () => { const v = clamp(Number(f[k].value) || 0, 0, 255); if (k === 'r') r = v; if (k === 'g') g = v; if (k === 'b') b = v; hsv = rgbToHsv(r, g, b); upd(); };
  hex.onchange = () => { if (/^[0-9a-f]{6}$/i.test(hex.value.replace('#', ''))) { ({ r, g, b } = hexToRgb(hex.value)); hsv = rgbToHsv(r, g, b); upd(); } };
  upd();
  const addSw = el('button', { class: 'btn', onclick: () => { app.swatches.push(rgbToHex(r, g, b)); try { localStorage.setItem('strata.swatches', JSON.stringify(app.swatches)); } catch {} app.emit('swatches'); toast('Added to Swatches', 'ok', 1200); } }, 'Add to Swatches');
  return modal({ title, body, buttons: [{ node: addSw }, '-', { label: 'Cancel', value: null }, { label: 'OK', value: () => rgbToHex(r, g, b), primary: true }] });
}
