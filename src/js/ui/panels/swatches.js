// Swatches panel.
import { app } from '../../state.js';
import { el } from '../../util.js';

// ---------- Swatches ----------
const DEFAULT_SWATCHES = {
  'RGB': ['#ff0000', '#ffff00', '#00ff00', '#00ffff', '#0000ff', '#ff00ff'],
  'Grayscale': ['#ffffff', '#e6e6e6', '#cccccc', '#b3b3b3', '#999999', '#808080', '#666666', '#4d4d4d', '#333333', '#1a1a1a', '#000000'],
  'Pastel': ['#f69679', '#f9ad81', '#fdc68a', '#fff79a', '#c4df9b', '#a3d39c', '#82ca9d', '#7bcdc8', '#6ecff6', '#7ea7d8', '#8493ca', '#8882be', '#a187be', '#bc8dbf', '#f49ac2', '#f6989d'],
  'Light': ['#f26c4f', '#f68e55', '#fbaf5c', '#fff467', '#acd372', '#7cc576', '#3bb878', '#1abbb4', '#00bff3', '#438ccb', '#5574b9', '#605ca8', '#855fa8', '#a763a8', '#f06ea9', '#f26d7d'],
  'Pure': ['#ed1c24', '#f26522', '#f7941d', '#fff200', '#8dc73f', '#39b54a', '#00a651', '#00a99d', '#00aeef', '#0072bc', '#0054a6', '#2e3192', '#662d91', '#92278f', '#ec008c', '#ed145b'],
  'Dark': ['#9e0b0f', '#a0410d', '#a36209', '#aba000', '#598527', '#1a7b30', '#007236', '#00746b', '#0076a3', '#004b80', '#003471', '#1b1464', '#440e62', '#630460', '#9e005d', '#9e0039'],
  'Skin Tones': ['#ffdbac', '#f1c27d', '#e0ac69', '#c68642', '#8d5524', '#5c3a1e', '#ffe0bd', '#ffcd94', '#eac086', '#c58c85'],
};
export function swatchesPanel(body) {
  const render = () => {
    body.innerHTML = '';
    const recent = (app.recentColors || []).slice(0, 18);
    if (recent.length) { body.append(el('div', { class: 'sw-group' }, 'Recently used')); const g = el('div', { class: 'swgrid' }); recent.forEach(c => g.append(sw(c))); body.append(g); }
    const custom = app.swatches || [];
    if (custom.length) { body.append(el('div', { class: 'sw-group' }, 'Custom')); const g = el('div', { class: 'swgrid' }); custom.forEach((c, k) => { const s = sw(c); s.oncontextmenu = (e) => { e.preventDefault(); custom.splice(k, 1); saveSw(); render(); }; g.append(s); }); body.append(g); }
    for (const [name, list] of Object.entries(DEFAULT_SWATCHES)) { body.append(el('div', { class: 'sw-group' }, name)); const g = el('div', { class: 'swgrid' }); list.forEach(c => g.append(sw(c))); body.append(g); }
  };
  const sw = (c) => el('div', { class: 'sw', title: c + ' — click: foreground, Alt+click: background', style: { background: c }, onclick: (e) => { if (e.altKey) app.bg = c; else app.fg = c; app.emit('colors'); } });
  const saveSw = () => { try { localStorage.setItem('strata.swatches', JSON.stringify(app.swatches)); } catch {} };
  render();
  body._menu = () => [{ label: 'New Swatch from Foreground', run: () => { app.swatches.push(app.fg); saveSw(); render(); } }];
  const off = app.on('swatches', render); body._cleanup = off;
}
