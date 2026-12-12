// Panel dock: tabbed panel groups, panel resizing and initPanels.
import { colorPanel } from './color.js';
import { swatchesPanel } from './swatches.js';
import { layersPanel, layerContextMenu } from './layers.js';
import { adjustmentsPanel } from './adjustments.js';
import { propertiesPanel, setPropsRefresh } from './properties.js';
import { channelsPanel } from './channels.js';
import { pathsPanel } from './paths.js';
import { actionsPanel } from './actions.js';
import { historyPanel } from './history.js';
import { timelapsePanel } from './timelapse.js';
import { navigatorPanel } from './navigator.js';
import { infoPanel } from './info.js';
import { histogramPanel } from './histogram.js';
import { brushSettingsPanel } from './brushsettings.js';
import { app } from '../../state.js';
import { el, $, $$, clamp, debounce } from '../../util.js';
import { ICONS } from '../../icons.js';
import { showMenu } from '../common.js';

// ---------- panel framework ----------
function panelGroup(tabs, { flex = false, height } = {}) {
  const g = el('div', { class: 'pgroup' + (flex ? ' flex' : ''), style: height ? { height: height + 'px', flex: 'none' } : {} });
  const tabBar = el('div', { class: 'ptabs' });
  const body = el('div', { class: 'pbody' });
  let cur = 0;
  const show = (k) => {
    cur = k;
    $$('.ptab', tabBar).forEach((t, j) => t.classList.toggle('on', j === k));
    if (body._cleanup) { try { body._cleanup(); } catch {} } body._cleanup = null; body._menu = null;
    body.innerHTML = ''; body.style.display = 'flex'; body.style.flexDirection = 'column';
    tabs[k].mount(body);
    g.dataset.tab = tabs[k].id;
  };
  tabs.forEach((t, k) => tabBar.append(el('div', { class: 'ptab', onclick: () => { if (cur === k && g.classList.contains('collapsed')) g.classList.remove('collapsed'); show(k); }, ondblclick: () => g.classList.toggle('collapsed') }, t.title)));
  tabBar.append(el('button', { class: 'ibtn pmenu', html: ICONS.more, onclick: (e) => { const r = e.currentTarget.getBoundingClientRect(); showMenu(body._menu ? body._menu() : tabs[cur].menu ? tabs[cur].menu() : [{ label: 'Close Tab Group', run: () => g.classList.add('collapsed') }], r.left - 180, r.bottom); } }));
  g.append(tabBar, body);
  if (!flex) {
    const rz = el('div', { class: 'vresize' });
    rz.addEventListener('pointerdown', (e) => { const h0 = g.getBoundingClientRect().height, y0 = e.clientY; const mv = (ev) => { g.style.height = clamp(h0 + ev.clientY - y0, 60, innerHeight - 200) + 'px'; g.style.flex = 'none'; }; const up = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); }; addEventListener('pointermove', mv); addEventListener('pointerup', up); });
    g.append(rz);
  }
  g.show = (id) => { const k = tabs.findIndex(t => t.id === id); if (k >= 0) { g.classList.remove('collapsed'); show(k); } };
  g.current = () => tabs[cur].id;
  show(0);
  return g;
}

// ---------- init ----------
const mountWrap = (fn) => (body) => { fn(body); };
export function initPanels() {
  const root = $('#panels');
  const g1 = panelGroup([{ id: 'color', title: 'Color', mount: colorPanel }, { id: 'swatches', title: 'Swatches', mount: swatchesPanel }, { id: 'navigator', title: 'Navigator', mount: navigatorPanel }, { id: 'info', title: 'Info', mount: infoPanel }, { id: 'histogram', title: 'Histogram', mount: histogramPanel }], { height: 205 });
  const g2 = panelGroup([{ id: 'properties', title: 'Properties', mount: propertiesPanel }, { id: 'adjustments', title: 'Adjustments', mount: adjustmentsPanel }, { id: 'brush', title: 'Brush Settings', mount: brushSettingsPanel }], { height: 300 });
  const g3 = panelGroup([{ id: 'layers', title: 'Layers', mount: layersPanel, menu: () => layerContextMenu(app.doc?.active) }, { id: 'channels', title: 'Channels', mount: channelsPanel }, { id: 'paths', title: 'Paths', mount: pathsPanel }, { id: 'history', title: 'History', mount: historyPanel }, { id: 'actions', title: 'Actions', mount: actionsPanel, menu: () => app._actionsMenu?.() }, { id: 'timelapse', title: 'Timelapse', mount: timelapsePanel }], { flex: true });
  root.append(g1, g2, g3);
  // cleanup previous mounts on tab switch
  app.on('show-panel', (id) => { for (const g of [g1, g2, g3]) g.show(id); });
  // panel width resize
  const rz = $('#panel-resizer');
  rz.addEventListener('pointerdown', (e) => { const w0 = root.getBoundingClientRect().width, x0 = e.clientX; const mv = (ev) => { root.style.width = clamp(w0 - (ev.clientX - x0), 220, 560) + 'px'; }; const up = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); }; addEventListener('pointermove', mv); addEventListener('pointerup', up); });
  try { app.swatches = JSON.parse(localStorage.getItem('strata.swatches') || '[]'); } catch { app.swatches = []; }
  // recent colors
  let lastFg = app.fg;
  app.on('colors', debounce(() => { if (app.fg !== lastFg) { lastFg = app.fg; app.recentColors = [app.fg, ...(app.recentColors || []).filter(c => c !== app.fg)].slice(0, 18); } }, 600));
  setPropsRefresh(() => app.emit('props-refresh'));
  app.on('props-refresh', () => { if (g2.current() === 'properties') g2.show('properties'); });
  app.on('newAdjustment', () => g2.show('properties'));
}
