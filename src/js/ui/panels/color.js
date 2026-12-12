// Color panel.
import { app, cmd } from '../../state.js';
import { el, clamp, hexToRgb, rgbToHex, rgbToHsv, hsvToRgb } from '../../util.js';

// ---------- Color ----------
export function colorPanel(body) {
  let target = 'fg';
  const sv = el('div', { class: 'sv' }), svCur = el('div', { class: 'cur' }); sv.append(svCur);
  const hue = el('div', { class: 'hue' }), hueCur = el('div', { class: 'cur' }); hue.append(hueCur);
  const fgbg = el('div', { style: { position: 'relative', width: '40px', height: '40px', flex: 'none' } });
  const fgS = el('div', { style: { position: 'absolute', left: 0, top: 0, width: '26px', height: '26px', border: '1px solid #ddd', zIndex: 2 } });
  const bgS = el('div', { style: { position: 'absolute', left: '12px', top: '12px', width: '26px', height: '26px', border: '1px solid #ddd' } });
  fgbg.append(fgS, bgS);
  fgS.onclick = () => { target = 'fg'; upd(); }; bgS.onclick = () => { target = 'bg'; upd(); };
  fgS.ondblclick = () => cmd('pickColor', 'fg'); bgS.ondblclick = () => cmd('pickColor', 'bg');
  const wrap = el('div', { class: 'colorp' }, el('div', { style: { display: 'flex', flexDirection: 'column', gap: '6px' } }, fgbg), sv, hue);
  const hexIn = el('input', { type: 'text', style: { width: '100%' } });
  const fields = { r: el('input', { type: 'number', min: 0, max: 255 }), g: el('input', { type: 'number', min: 0, max: 255 }), b: el('input', { type: 'number', min: 0, max: 255 }) };
  const fRow = el('div', { class: 'colorp-fields' }, el('label', {}, 'R', fields.r), el('label', {}, 'G', fields.g), el('label', {}, 'B', fields.b), el('label', {}, '#', hexIn));
  body.append(wrap, fRow);
  let hsv = rgbToHsv(...Object.values(hexToRgb(app[target])));
  const setColor = (hex, keepHsv) => { app[target] = hex; if (!keepHsv) hsv = rgbToHsv(...Object.values(hexToRgb(hex))); app.emit('colors'); };
  const upd = () => {
    const c = hexToRgb(app[target]);
    const cur = rgbToHsv(c.r, c.g, c.b);
    if (rgbToHex(hsvToRgb(hsv.h, hsv.s, hsv.v)) !== app[target]) hsv = cur;
    sv.style.background = `linear-gradient(to top, #000, transparent), linear-gradient(to right, #fff, hsl(${hsv.h},100%,50%))`;
    svCur.style.left = hsv.s + '%'; svCur.style.top = (100 - hsv.v) + '%';
    hueCur.style.top = (1 - hsv.h / 360) * 100 + '%';
    fgS.style.background = app.fg; bgS.style.background = app.bg;
    fgS.style.outline = target === 'fg' ? '2px solid var(--accent)' : 'none'; bgS.style.outline = target === 'bg' ? '2px solid var(--accent)' : 'none';
    if (document.activeElement !== hexIn) hexIn.value = app[target].slice(1);
    for (const k of 'rgb') if (document.activeElement !== fields[k]) fields[k].value = c[k];
  };
  const drag = (elm, fn) => elm.addEventListener('pointerdown', (e) => { elm.setPointerCapture(e.pointerId); fn(e); const mv = (ev) => fn(ev); const up = () => { elm.removeEventListener('pointermove', mv); elm.removeEventListener('pointerup', up); }; elm.addEventListener('pointermove', mv); elm.addEventListener('pointerup', up); });
  drag(sv, (e) => { const r = sv.getBoundingClientRect(); hsv.s = clamp((e.clientX - r.left) / r.width * 100, 0, 100); hsv.v = clamp(100 - (e.clientY - r.top) / r.height * 100, 0, 100); setColor(rgbToHex(hsvToRgb(hsv.h, hsv.s, hsv.v)), true); });
  drag(hue, (e) => { const r = hue.getBoundingClientRect(); hsv.h = clamp((1 - (e.clientY - r.top) / r.height) * 360, 0, 359.9); setColor(rgbToHex(hsvToRgb(hsv.h, hsv.s, hsv.v)), true); });
  hexIn.addEventListener('change', () => { const v = hexIn.value.replace('#', ''); if (/^[0-9a-f]{6}$/i.test(v)) setColor('#' + v.toLowerCase()); });
  for (const k of 'rgb') fields[k].addEventListener('change', () => { const c = hexToRgb(app[target]); c[k] = clamp(Number(fields[k].value) || 0, 0, 255); setColor(rgbToHex(c)); });
  for (const i of [hexIn, ...Object.values(fields)]) i.addEventListener('keydown', e => e.stopPropagation());
  upd();
  const off = app.on('colors', upd);
  body._cleanup = off;
}
