// New Document dialog.
import { app } from '../../state.js';
import { el, $$, clamp } from '../../util.js';
import { ICONS } from '../../icons.js';
import { modal, selectEl, checkEl } from '../common.js';

// ---------- New Document ----------
const PRESETS = {
  Recent: [],
  Photo: [['Landscape, 6 × 4 in', 1800, 1200, 300], ['Portrait, 4 × 6 in', 1200, 1800, 300], ['Landscape, 7 × 5 in', 2100, 1500, 300], ['Square, 5 × 5 in', 1500, 1500, 300], ['Landscape, 10 × 8 in', 3000, 2400, 300], ['Default Strata Size', 2100, 1500, 300]],
  Print: [['Letter', 2550, 3300, 300], ['Legal', 2550, 4200, 300], ['Tabloid', 3300, 5100, 300], ['A4', 2480, 3508, 300], ['A3', 3508, 4961, 300], ['A5', 1748, 2480, 300]],
  'Art & Illustration': [['Art Board 4K', 3840, 2160, 72], ['Comic Page', 1988, 3075, 300], ['Poster', 5400, 7200, 300], ['Grid 1000', 1000, 1000, 72]],
  'Web': [['Web Large', 1920, 1080, 72], ['Web Medium', 1440, 900, 72], ['Web Minimum', 1024, 768, 72], ['MacBook Pro 16', 3456, 2234, 72], ['Banner 728 × 90', 728, 90, 72]],
  'Mobile': [['iPhone 15 Pro', 1179, 2556, 72], ['Android 1080p', 1080, 1920, 72], ['iPad Pro 12.9', 2048, 2732, 72], ['Instagram Post', 1080, 1080, 72], ['Instagram Story', 1080, 1920, 72], ['YouTube Thumbnail', 1280, 720, 72]],
  'Film & Video': [['HDTV 1080p', 1920, 1080, 72], ['UHD 4K', 3840, 2160, 72], ['HDV 720p', 1280, 720, 72], ['DCI 4K', 4096, 2160, 72]],
};
export async function newDocDialog() {
  let recent = []; try { recent = JSON.parse(localStorage.getItem('strata.recentSizes') || '[]'); } catch {}
  PRESETS.Recent = recent.length ? recent : [['Default Strata Size', 2100, 1500, 300], ['Web Large', 1920, 1080, 72], ['Instagram Post', 1080, 1080, 72]];
  let cat = 'Recent';
  const name = el('input', { type: 'text', value: 'Untitled-' + (app.docs.length + 1) });
  const W = el('input', { type: 'number', value: 2100, min: 1, max: 30000 }), H = el('input', { type: 'number', value: 1500, min: 1, max: 30000 }), R = el('input', { type: 'number', value: 300, min: 1, max: 9999 });
  const bg = selectEl([['#ffffff', 'White'], ['#000000', 'Black'], ['bg', 'Background Color'], ['transparent', 'Transparent']], '#ffffff', () => syncNoBg());
  // Fill colour on a normal layer instead of a locked Background. Remembered between documents.
  let noBgOn = false; try { noBgOn = localStorage.getItem('strata.newDocNoBackground') === '1'; } catch {}
  const noBg = checkEl('Create without Background layer', noBgOn, (v) => { noBgOn = v; });
  noBg.title = 'Put the background colour on a normal, unlocked layer (Layer 1) instead of a locked Background layer.';
  noBg.input.dataset.pref = 'newDocNoBackground';
  const syncNoBg = () => { noBg.input.disabled = bg.value === 'transparent'; noBg.style.opacity = noBg.input.disabled ? '0.5' : ''; };
  syncNoBg();
  const tabs = el('div', { class: 'tabsx' }), grid = el('div', { class: 'presets' });
  const draw = () => {
    tabs.innerHTML = ''; grid.innerHTML = '';
    for (const c of Object.keys(PRESETS)) tabs.append(el('span', { class: c === cat ? 'on' : '', onclick: () => { cat = c; draw(); } }, c));
    for (const [n, w, h, r] of PRESETS[cat]) {
      const s = 70 / Math.max(w, h);
      const card = el('div', { class: 'pre' }, el('div', { style: { height: '72px', display: 'grid', placeItems: 'center' } }, el('div', { class: 'shape', style: { width: w * s + 'px', height: h * s + 'px' } })), el('span', {}, n), el('small', {}, `${w} × ${h} px @ ${r} ppi`));
      card.onclick = () => { W.value = w; H.value = h; R.value = r; $$('.pre', grid).forEach(x => x.classList.remove('on')); card.classList.add('on'); };
      card.ondblclick = () => { card.onclick(); api.close(val()); };
      grid.append(card);
    }
  };
  let api;
  const swap = el('button', { class: 'ibtn', title: 'Swap width and height', html: ICONS.rotate, onclick: () => { const t = W.value; W.value = H.value; H.value = t; } });
  const side = el('div', { style: { display: 'flex', flexDirection: 'column', gap: '10px' } },
    el('div', { style: { fontWeight: 600 } }, 'Preset Details'), name,
    el('div', { class: 'row' }, el('label', {}, 'Width'), W, el('span', { class: 'muted' }, 'Pixels')),
    el('div', { class: 'row' }, el('label', {}, 'Height'), H, swap),
    el('div', { class: 'row' }, el('label', {}, 'Resolution'), R, el('span', { class: 'muted' }, 'Pixels/Inch')),
    el('div', { class: 'row' }, el('label', {}, 'Color Mode'), selectEl([['rgb', 'RGB Color'], ['gray', 'Grayscale']], 'rgb'), selectEl([['8', '8 bit']], '8')),
    el('div', { class: 'row' }, el('label', {}, 'Background'), bg),
    el('div', { class: 'row' }, el('label', {}, ''), noBg));
  const body = el('div', { class: 'newdoc' }, el('div', {}, tabs, grid), side);
  draw();
  const val = () => {
    const w = clamp(Math.round(Number(W.value)), 1, 30000), h = clamp(Math.round(Number(H.value)), 1, 30000), r = Number(R.value) || 72;
    try { const rs = [['Custom', w, h, r], ...recent.filter(x => !(x[1] === w && x[2] === h))].slice(0, 9); localStorage.setItem('strata.recentSizes', JSON.stringify(rs)); } catch {}
    try { localStorage.setItem('strata.newDocNoBackground', noBgOn ? '1' : '0'); } catch {}
    return { name: name.value || 'Untitled', width: w, height: h, resolution: r, background: bg.value === 'bg' ? app.bg : bg.value, noBackground: noBgOn && bg.value !== 'transparent' };
  };
  for (const i of [name, W, H, R]) i.onkeydown = (e) => { if (e.key !== 'Enter' && e.key !== 'Escape') e.stopPropagation(); };
  return modal({ title: 'New Document', body, onOpen: (a) => api = a, buttons: [{ label: 'Close', value: null }, { label: 'Create', value: val, primary: true }] });
}
