// Layers panel, layer context menu and the new fill/adjustment layer menu.
import { ADJ_ICON } from './adjustments.js';
import { app, cmd } from '../../state.js';
import { el, $$, createCanvas, ctx2d, debounce, rafThrottle } from '../../util.js';
import { ICONS } from '../../icons.js';
import { showMenu, numField, toast } from '../common.js';
import { BLEND_MODES } from '../../doc/blend.js';
import { ADJUSTMENT_TYPES, ADJUSTMENT_TYPES as __A } from '../../engine/adjust.js';
import { buildPath2D } from '../../doc/paths.js';
import { FILTERS as __F } from '../../engine/filters.js';
import { formatBytes, rectBytes } from '../../engine/layerinfo.js';

// Original broom icon for the Layer Cleanup button (24×24 line style, like icons.js).
const BROOM_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M19 3l-7.5 7.5"/><path d="M10.2 9.4l4.4 4.4-1.6 1.6c-1.7 1.7-4.6 2.6-7.5 2.3l-1.5-.2 3.3-3.3-3.6.9.5-1.5c.6-1.8 1.6-3.4 2.9-4.7z"/><path d="M5 21h6"/></svg>';

// ---------- layer size (memory) ----------
// Bytes a layer holds in memory: its pixels or render cache, mask, generative variants and,
// for a Smart Object, its contents document. Rough by design: RGBA canvases at 4 bytes a pixel.
function canvasRects(cs) { return cs.filter(c => c && c.width && c.height).map(c => ({ w: c.width, h: c.height })); }
export function layerBytes(L, seen = new Set()) {
  if (L.children) return L.children.reduce((n, c) => n + layerBytes(c, seen), 0);
  const cs = [L.canvas, L.mask?.canvas, L.filterMask?.canvas, ...(L.generative?.variants || [])];
  let n = rectBytes(canvasRects(cs));
  if (L.kind === 'smart' && L.smart) {
    n += rectBytes(canvasRects([L.smart.cache]));
    const nd = L.smart.doc;
    if (nd && !seen.has(nd)) { seen.add(nd); n += nd.layers.reduce((k, c) => k + layerBytes(c, seen), 0); }
  }
  return n;
}
export const showLayerSizes = () => app.settings?.layersShowSize === true;
async function setShowLayerSizes(v) {
  app.settings = { ...(app.settings || {}), layersShowSize: !!v };
  try { await window.host.setSettings(app.settings); } catch { /* not saved: still applies to this session */ }
  app.emit('layers-changed');
}


// ---------- Layers ----------
const thumbCache = new WeakMap();
function layerThumb(doc, L, w = 32, h = 28) {
  const key = L.v + ':' + L.rev + ':' + (doc.preview?.layerId === L.id ? doc.preview.ver : 0) + ':' + doc.width + 'x' + doc.height;
  const cached = thumbCache.get(L);
  if (cached && cached.key === key) return cached.canvas;
  const s = Math.min(w / doc.width, h / doc.height), tw = Math.max(1, Math.round(doc.width * s)), th = Math.max(1, Math.round(doc.height * s));
  const c = createCanvas(tw, th), g = ctx2d(c);
  g.fillStyle = '#fff'; g.fillRect(0, 0, tw, th);
  g.fillStyle = '#ddd'; for (let y = 0; y < th; y += 4) for (let x = (y / 4 % 2) * 4; x < tw; x += 8) g.fillRect(x, y, 4, 4);
  const ct = doc.layerContent(L);
  if (ct.canvas) { g.imageSmoothingQuality = 'medium'; g.drawImage(ct.canvas, ct.x * s, ct.y * s, ct.canvas.width * s, ct.canvas.height * s); }
  thumbCache.set(L, { key, canvas: c });
  return c;
}
function maskThumb(doc, L, w = 32, h = 28) {
  const key = 'm' + L.maskRev + ':' + doc.width;
  const cached = thumbCache.get(L.mask);
  if (cached && cached.key === key) return cached.canvas;
  const s = Math.min(w / doc.width, h / doc.height), tw = Math.max(1, Math.round(doc.width * s)), th = Math.max(1, Math.round(doc.height * s));
  const c = createCanvas(tw, th), g = ctx2d(c);
  g.fillStyle = '#000'; g.fillRect(0, 0, tw, th);
  const a = doc.maskAlpha(L, doc.width, doc.height); g.drawImage(a, 0, 0, tw, th);
  thumbCache.set(L.mask, { key, canvas: c });
  return c;
}

export function layersPanel(body) {
  const head = el('div', { class: 'lyr-head' });
  const list = el('div', { class: 'lyr-list' });
  const foot = el('div', { class: 'pfoot' });
  body.append(head, list, foot);
  const doc = () => app.doc;
  let dragId = null;

  const blendSel = el('select', { style: { flex: 1 } });
  for (const m of [['passThrough', 'Pass Through'], ...BLEND_MODES]) { if (!m) { blendSel.append(el('option', { disabled: true }, '─────────')); continue; } blendSel.append(el('option', { value: m[0] }, m[1])); }
  blendSel.onchange = () => { const L = doc()?.active; if (!L) return; for (const id of doc().selectedIds) { const l = doc().find(id); if (l) { l.blend = blendSel.value === 'passThrough' && !l.children ? 'normal' : blendSel.value; l.touch(); } } doc().commit('Blending Change', 'layers'); };
  blendSel.onkeydown = (e) => e.stopPropagation();
  const opacity = numField({ label: 'Opacity:', value: 100, min: 0, max: 100, unit: '%', width: 44, onInput: (v) => { const L = doc()?.active; if (L) { L.opacity = v / 100; L.touch(); doc().invalidate(); } }, onChange: (v) => { const L = doc()?.active; if (L) { L.opacity = v / 100; L.touch(); doc().commit('Opacity Change', 'layers'); } } });
  const fill = numField({ label: 'Fill:', value: 100, min: 0, max: 100, unit: '%', width: 44, onInput: (v) => { const L = doc()?.active; if (L) { L.fillOpacity = v / 100; L.touch(); doc().invalidate(); } }, onChange: (v) => { const L = doc()?.active; if (L) { L.fillOpacity = v / 100; L.touch(); doc().commit('Fill Opacity Change', 'layers'); } } });
  const lockBtn = (k, icon, title) => el('button', { class: 'ibtn', title, html: ICONS[icon], onclick: () => { const L = doc()?.active; if (!L || L.locks.background) return; L.locks[k] = !L.locks[k]; doc().commit('Lock Change', 'lock'); } });
  const locks = el('div', { class: 'locks' }, lockBtn('transparency', 'lockTransparent', 'Lock transparent pixels'), lockBtn('pixels', 'lockPixels', 'Lock image pixels'), lockBtn('position', 'lockPosition', 'Lock position'), lockBtn('all', 'lock', 'Lock all'));
  const filterIn = el('input', { type: 'search', placeholder: 'Filter layers', style: { flex: 1, height: '20px' } });
  filterIn.oninput = () => render(); filterIn.onkeydown = (e) => e.stopPropagation();
  head.append(el('div', { class: 'row' }, el('span', { class: 'ico', style: { width: '14px', color: 'var(--text3)' }, html: ICONS.search }), filterIn), el('div', { class: 'row' }, blendSel, opacity), el('div', { class: 'row' }, el('label', {}, 'Lock:'), locks, el('span', { class: 'grow' }), fill));

  const fbtn = (icon, title, fn) => el('button', { class: 'ibtn' + (icon === 'broom' ? ' lyr-cleanup' : ''), title, html: icon === 'broom' ? BROOM_ICON : ICONS[icon], onclick: fn });
  foot.append(
    fbtn('broom', 'Layer Cleanup: delete empty layers and rename layers by their content', () => cmd('layerCleanup')),
    fbtn('link', 'Link layers', () => toast('Layer linking: select multiple layers with Ctrl/Shift-click to move them together.')),
    fbtn('fx', 'Add a layer style', (e) => { const r = e.currentTarget.getBoundingClientRect(); showMenu(['dropShadow', 'innerShadow', 'outerGlow', 'stroke', 'colorOverlay', 'gradientOverlay'].map(k => ({ label: { dropShadow: 'Drop Shadow…', innerShadow: 'Inner Shadow…', outerGlow: 'Outer Glow…', stroke: 'Stroke…', colorOverlay: 'Color Overlay…', gradientOverlay: 'Gradient Overlay…' }[k], run: () => cmd('layerStyle', k) })).concat(['-', { label: 'Blending Options…', run: () => cmd('layerStyle', 'blending') }]), r.left, r.top - 200); }),
    fbtn('mask', 'Add layer mask', () => cmd('addMask')),
    fbtn('adjust', 'Create new fill or adjustment layer', (e) => { const r = e.currentTarget.getBoundingClientRect(); showMenu(adjMenuItems(), r.left, r.top - 420); }),
    fbtn('folder', 'Create a new group', () => cmd('newGroup')),
    fbtn('plus', 'Create a new layer', () => cmd('newLayer')),
    fbtn('trash', 'Delete layer', () => cmd('deleteLayer')),
  );

  const syncHead = () => {
    const L = doc()?.active;
    blendSel.disabled = !L; blendSel.value = L ? L.blend : 'normal';
    opacity.set(L ? Math.round(L.opacity * 100) : 100); fill.set(L ? Math.round(L.fillOpacity * 100) : 100);
    const ks = ['transparency', 'pixels', 'position', 'all'];
    $$('button', locks).forEach((b, k) => b.classList.toggle('on', !!(L && (L.locks[ks[k]] || (L.locks.background && k !== 1)))));
  };

  const render = rafThrottle(() => {
    const d = doc();
    list.innerHTML = '';
    syncHead();
    if (!d) return;
    const q = filterIn.value.trim().toLowerCase();
    const rows = [];
    const walk = (ls, depth) => {
      for (let k = ls.length - 1; k >= 0; k--) {
        const L = ls[k];
        if (!q || L.name.toLowerCase().includes(q) || L.children) rows.push([L, depth]);
        if (L.children && !L.collapsed) walk(L.children, depth + 1);
      }
    };
    walk(d.layers, 0);
    for (const [L, depth] of rows) list.append(row(d, L, depth), ...fxRows(d, L, depth), ...sfRows(d, L, depth));
  });

  function row(d, L, depth) {
    const r = el('div', { class: 'lyr' + (d.selectedIds.has(L.id) ? ' sel' : '') + (d.activeId === L.id ? ' act' : ''), draggable: true });
    r.dataset.id = L.id;
    const vis = el('div', { class: 'vis' + (L.visible ? '' : ' off'), html: ICONS.eye, title: 'Indicates layer visibility (Alt-click to show only this layer)' });
    vis.onclick = (e) => {
      e.stopPropagation();
      if (e.altKey) { const others = d.all().filter(x => x !== L && !x.children); const anyOn = others.some(x => x.visible); others.forEach(x => { x.visible = !anyOn; x.touch(); }); L.visible = true; }
      else L.visible = !L.visible;
      L.touch(); d.commit(L.visible ? 'Show Layer' : 'Hide Layer', 'eye');
    };
    r.append(vis);
    r.append(el('div', { style: { width: (depth * 16 + (L.clipped ? 14 : 0)) + 'px', flex: 'none' } }));
    if (L.clipped) r.append(el('div', { class: 'clipmark', style: { marginLeft: '-14px' }, html: '<svg viewBox="0 0 12 12" width="11" height="11" fill="none" stroke="currentColor" stroke-width="1.4"><path d="M3 1v6h6M7 5l2 2-2 2"/></svg>' }));
    if (L.children) {
      const tw = el('div', { class: 'tw', html: L.collapsed ? ICONS.chevronRight : ICONS.chevronDown });
      tw.onclick = (e) => { e.stopPropagation(); L.collapsed = !L.collapsed; render(); };
      r.append(tw);
    }
    const thumb = el('div', { class: 'thumb' + (!app.maskEdit && d.activeId === L.id && L.mask ? ' on' : '') });
    if (L.children) { thumb.classList.add('ico'); thumb.innerHTML = ICONS.folder; }
    else if (L.kind === 'adjustment') { thumb.classList.add('ico'); thumb.innerHTML = ADJ_ICON[L.data.type] || ICONS.adjust; thumb.title = 'Double-click to edit adjustment'; }
    else if (L.kind === 'fill' && L.data.fillType === 'solid') { thumb.style.background = L.data.color; }
    else if (L.kind === 'smart') { thumb.append(layerThumb(d, L)); thumb.append(el('span', { style: { position: 'absolute', right: '0', bottom: '0', width: '11px', height: '11px', background: '#2b2b2b', color: '#ddd', display: 'grid', placeItems: 'center' }, html: '<svg viewBox="0 0 12 12" width="9" height="9" fill="none" stroke="currentColor" stroke-width="1.4"><rect x="1" y="1" width="10" height="10"/><path d="M7 11V7h4"/></svg>' })); thumb.title = 'Smart Object — double-click to edit contents'; }
    else if (L.artboard) { thumb.classList.add('ico'); thumb.innerHTML = ICONS.artboard; }
    else if (L.kind === 'text') { thumb.classList.add('ico'); thumb.innerHTML = '<span style="font:600 18px Georgia,serif;color:#ddd">T</span>'; }
    else thumb.append(layerThumb(d, L));
    thumb.onclick = (e) => { if (L.mask && d.activeId === L.id) { app.maskEdit = false; app.emit('maskedit'); render(); } };
    thumb.ondblclick = (e) => { e.stopPropagation(); if (L.kind === 'smart') { cmd('editContents'); return; } if (L.kind === 'adjustment' || L.kind === 'fill' || L.kind === 'shape' || L.kind === 'text') app.emit('show-panel', 'properties'); else if (L.kind === 'pixel') cmd('layerStyle', 'blending'); };
    r.append(thumb);
    if (L.mask) {
      r.append(el('div', { class: 'chain', html: L.mask.linked !== false ? ICONS.link : '', title: 'Link layer and mask', onclick: (e) => { e.stopPropagation(); L.mask.linked = L.mask.linked === false; render(); } }));
      const mt = el('div', { class: 'thumb' + (app.maskEdit && d.activeId === L.id ? ' on' : ''), title: 'Layer mask — Alt-click to view, Shift-click to disable', style: { background: '#000' } });
      mt.append(maskThumb(d, L));
      if (L.mask.enabled === false) mt.append(el('div', { style: { position: 'absolute', inset: 0, background: 'linear-gradient(to top right, transparent 46%, #e33 47%, #e33 53%, transparent 54%)' } }));
      mt.onclick = (e) => {
        e.stopPropagation();
        if (e.shiftKey) { L.mask.enabled = L.mask.enabled === false; L.touch(); d.commit(L.mask.enabled ? 'Enable Layer Mask' : 'Disable Layer Mask', 'mask'); return; }
        if (e.altKey) { d.showMaskOf = d.showMaskOf === L.id ? null : L.id; d.invalidate(); return; }
        d.setActive(L.id); app.maskEdit = true; app.emit('maskedit'); render();
      };
      mt.ondblclick = (e) => { e.stopPropagation(); app.emit('show-panel', 'properties'); };
      r.append(mt);
    }
    if (L.vmask) {
      const vt = el('div', { class: 'thumb' + (app.vmaskEdit && d.activeId === L.id ? ' on' : ''), title: 'Vector mask — click to edit with the path tools, Shift-click to disable', style: { background: '#888' } });
      const c = createCanvas(32, 28), g = ctx2d(c), sc = Math.min(32 / d.width, 28 / d.height); g.fillStyle = '#555'; g.fillRect(0, 0, 32, 28); g.save(); g.translate((32 - d.width * sc) / 2, (28 - d.height * sc) / 2); g.scale(sc, sc); g.fillStyle = '#fff'; g.fill(buildPath2D(L.vmask.subpaths)); g.restore(); vt.append(c);
      if (L.vmask.enabled === false) vt.append(el('div', { style: { position: 'absolute', inset: 0, background: 'linear-gradient(to top right, transparent 46%, #e33 47%, #e33 53%, transparent 54%)' } }));
      vt.onclick = (e) => { e.stopPropagation(); if (e.shiftKey) { cmd('toggleVectorMask'); return; } d.setActive(L.id); app.vmaskEdit = !app.vmaskEdit; app.maskEdit = false; app.emit('maskedit'); render(); };
      r.append(vt);
    }
    const nm = el('div', { class: 'nm', style: L.kind === 'group' ? {} : {} }, L.name);
    nm.ondblclick = (e) => {
      e.stopPropagation();
      if (L.locks.background) { cmd('convertBackground'); return; }
      const inp = el('input', { type: 'text', value: L.name });
      nm.innerHTML = ''; nm.append(inp); inp.focus(); inp.select();
      const fin = (ok) => { if (ok && inp.value.trim() && inp.value !== L.name) { if (L.kind === 'smart') { cmd('renameSmartObject', L.id, inp.value.trim()); return; } L.name = inp.value.trim(); L.userNamed = true; d.commit('Rename Layer', 'layers'); } else render(); };
      inp.onkeydown = (ev) => { ev.stopPropagation(); if (ev.key === 'Enter') fin(true); if (ev.key === 'Escape') fin(false); };
      inp.onblur = () => fin(true);
    };
    r.append(nm);
    const badges = el('div', { class: 'badges' });
    if (L.effects && Object.values(L.effects).some(f => f.enabled)) badges.append(el('span', { html: ICONS.fx, style: { width: '16px', display: 'inline-flex' } }));
    if (L.locks.all || L.locks.background || L.locks.pixels || L.locks.position || L.locks.transparency) badges.append(el('span', { html: ICONS.lock, style: { display: 'inline-flex', opacity: L.locks.all || L.locks.background ? 1 : .5 } }));
    if (L.generative) badges.append(el('span', { html: ICONS.sparkle, title: 'Generative layer', style: { display: 'inline-flex' } }));
    r.append(badges);
    if (showLayerSizes()) { const b = layerBytes(L); r.append(el('div', { class: 'lyr-size', title: 'Layer size in memory', style: { flex: 'none', fontSize: '10px', color: 'var(--text3)', marginRight: '6px', whiteSpace: 'nowrap' } }, formatBytes(b))); }
    r.onclick = (e) => {
      if (e.ctrlKey || e.metaKey) { if (d.selectedIds.has(L.id) && d.selectedIds.size > 1) { d.selectedIds.delete(L.id); if (d.activeId === L.id) d.activeId = [...d.selectedIds][0]; d.emit('layers'); } else d.setActive(L.id, true); }
      else if (e.shiftKey && d.activeId) { const flat = d.all(); const a = flat.findIndex(x => x.id === d.activeId), b = flat.findIndex(x => x.id === L.id); const [lo, hi] = a < b ? [a, b] : [b, a]; for (let k = lo; k <= hi; k++) d.selectedIds.add(flat[k].id); d.activeId = L.id; d.emit('layers'); }
      else { if (app.maskEdit && !L.mask) app.maskEdit = false; d.setActive(L.id); }
      app.emit('layers-sel');
    };
    r.ondblclick = (e) => { if (e.target === r || e.target.classList.contains('badges')) cmd('layerStyle', 'blending'); };
    r.oncontextmenu = (e) => { e.preventDefault(); if (!d.selectedIds.has(L.id)) d.setActive(L.id); showMenu(layerContextMenu(L), e.clientX, e.clientY); };
    // drag & drop
    r.ondragstart = (e) => { dragId = L.id; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', L.id); };
    r.ondragover = (e) => {
      if (!dragId || dragId === L.id) return; e.preventDefault();
      const rr = r.getBoundingClientRect(), f = (e.clientY - rr.top) / rr.height;
      r.classList.remove('drop-above', 'drop-below', 'drop-into');
      r.classList.add(L.children && f > 0.3 && f < 0.7 ? 'drop-into' : f < 0.5 ? 'drop-above' : 'drop-below');
    };
    r.ondragleave = () => r.classList.remove('drop-above', 'drop-below', 'drop-into');
    r.ondrop = (e) => {
      e.preventDefault();
      const where = r.classList.contains('drop-into') ? 'into' : r.classList.contains('drop-above') ? 'above' : 'below';
      r.classList.remove('drop-above', 'drop-below', 'drop-into');
      const ids = d.selectedIds.has(dragId) ? [...d.selectedIds] : [dragId]; dragId = null;
      cmd('moveLayersTo', ids, L.id, where);
    };
    r.ondragend = () => { dragId = null; };
    return r;
  }
  function sfRows(d, L, depth) {
    if (!L.smartFilters || !L.smartFilters.length) return [];
    const names = (f) => f.type === 'filter' ? (FILTER_NAMES[f.key] || f.key).replace('…', '') : f.type === 'adjustment' ? ADJ_NAMES[f.adjType] || f.adjType : 'Camera Raw Filter';
    const head = el('div', { class: 'lyr-fx', style: { paddingLeft: (64 + depth * 16) + 'px' } }, el('div', { class: 'vis', html: L.smartFiltersVisible === false ? '' : ICONS.eye, onclick: (e) => { e.stopPropagation(); cmd('toggleSmartFilters'); } }), 'Smart Filters');
    const out = [head];
    L.smartFilters.slice().reverse().forEach((f, rk) => {
      const k = L.smartFilters.length - 1 - rk;
      const row = el('div', { class: 'lyr-fx', style: { paddingLeft: (72 + depth * 16) + 'px' }, title: 'Double-click to edit', ondblclick: () => { d.setActive(L.id); cmd('editSmartFilter', L.id, k); } },
        el('div', { class: 'vis', html: f.enabled === false ? '' : ICONS.eye, onclick: (e) => { e.stopPropagation(); cmd('toggleSmartFilter', L.id, k); } }), names(f),
        el('span', { class: 'grow' }), el('span', { class: 'ico', style: { width: '13px', height: '13px', marginRight: '8px', opacity: .7 }, title: 'Blending options', html: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 7h16M4 12h10M4 17h6"/></svg>', onclick: (e) => { e.stopPropagation(); cmd('smartFilterBlending', L.id, k); } }));
      row.oncontextmenu = (e) => { e.preventDefault(); showMenu([{ label: 'Edit Smart Filter…', run: () => cmd('editSmartFilter', L.id, k) }, { label: 'Edit Smart Filter Blending Options…', run: () => cmd('smartFilterBlending', L.id, k) }, { label: f.enabled === false ? 'Enable Smart Filter' : 'Disable Smart Filter', run: () => cmd('toggleSmartFilter', L.id, k) }, '-', { label: 'Delete Smart Filter', run: () => cmd('deleteSmartFilter', L.id, k) }, { label: 'Clear Smart Filters', run: () => { d.setActive(L.id); cmd('clearSmartFilters'); } }], e.clientX, e.clientY); };
      out.push(row);
    });
    return out;
  }
  function fxRows(d, L, depth) {
    if (!L.effects) return [];
    const names = { dropShadow: 'Drop Shadow', innerShadow: 'Inner Shadow', outerGlow: 'Outer Glow', stroke: 'Stroke', colorOverlay: 'Color Overlay', gradientOverlay: 'Gradient Overlay' };
    const on = Object.entries(L.effects).filter(([, v]) => v.enabled || v._shown);
    if (!on.length) return [];
    const out = [el('div', { class: 'lyr-fx', style: { paddingLeft: (64 + depth * 16) + 'px' } }, 'Effects')];
    for (const [k, v] of on) {
      const vis = el('div', { class: 'vis', html: v.enabled ? ICONS.eye : '' });
      vis.onclick = (e) => { e.stopPropagation(); v.enabled = !v.enabled; v._shown = true; L.touch(); d.commit('Layer Style', 'fx'); };
      out.push(el('div', { class: 'lyr-fx', style: { paddingLeft: (72 + depth * 16) + 'px' }, ondblclick: () => cmd('layerStyle', k) }, vis, names[k]));
    }
    return out;
  }
  render();
  const offs = [app.on('doc', render), app.on('layers-changed', render), app.on('maskedit', render)];
  let docOff = null;
  const bindDoc = () => { if (docOff) docOff(); const d = doc(); if (!d) return; const a = d.on('layers', render), b = d.on('history', render); const c = d.on('render', debounce(render, 250)); docOff = () => { a(); b(); c(); }; };
  bindDoc(); offs.push(app.on('doc', bindDoc));
  body._cleanup = () => { offs.forEach(f => f()); docOff && docOff(); };
  body._menu = () => {
    const items = [];
    const contentsOf = doc()?.parentLink;
    if (contentsOf) items.push({ label: 'Rename Smart Object…', cmd: 'renameSmartObject' }, '-');
    items.push(...layerContextMenu(doc()?.active), '-',
      { label: 'Layer Cleanup…', cmd: 'layerCleanup' },
      { label: 'Show Layer Size', check: showLayerSizes(), run: () => setShowLayerSizes(!showLayerSizes()) });
    return items;
  };
}

export function adjMenuItems() {
  return [
    { label: 'Solid Color…', cmd: 'newFillLayer', args: ['solid'] }, { label: 'Gradient…', cmd: 'newFillLayer', args: ['gradient'] }, '-',
    ...ADJUSTMENT_TYPES.map((a, k) => ({ label: a.name.replace(/…?$/, '…'), cmd: 'newAdjustmentLayer', args: [a.type] })),
  ];
}
export function layerContextMenu(L) {
  if (!L) return [{ label: 'New Layer', cmd: 'newLayer' }];
  return [
    { label: 'Blending Options…', run: () => cmd('layerStyle', 'blending') }, '-',
    { label: 'Duplicate Layer…', cmd: 'duplicateLayer' }, { label: 'Delete Layer', cmd: 'deleteLayer' }, '-',
    { label: 'Group from Layers…', cmd: 'groupLayers' }, ...(L.children ? [{ label: 'Ungroup Layers', cmd: 'ungroup' }] : []),
    ...(L.locks.background ? [{ label: 'Layer from Background…', cmd: 'convertBackground' }] : []),
    { label: 'Convert to Smart Object', cmd: 'convertToSmart' }, ...(L.kind === 'smart' ? [{ label: 'Rename Smart Object…', run: () => cmd('renameSmartObject', L.id) }, { label: 'Edit Contents', cmd: 'editContents' }, { label: 'New Smart Object via Copy', cmd: 'newSmartViaCopy' }, { label: 'Replace Contents…', cmd: 'replaceContents' }, { label: 'Export Contents…', cmd: 'exportContents' }, { label: 'Reset Transform', cmd: 'resetTransform' }] : []), '-',
    { label: 'Artboard from Layers…', cmd: 'artboardFromLayers' },
    ...(L.isVector ? [{ label: L.kind === 'text' ? 'Rasterize Type' : 'Rasterize Layer', cmd: 'rasterize' }] : []),
    ...(L.effects ? [{ label: 'Rasterize Layer Style', cmd: 'rasterizeStyle' }] : []),
    L.mask ? { label: 'Disable Layer Mask', cmd: 'toggleMask' } : { label: 'Add Layer Mask', cmd: 'addMask' },
    L.vmask ? { label: 'Rasterize Vector Mask', cmd: 'rasterizeVectorMask' } : { label: 'Add Vector Mask', cmd: 'addVectorMask' }, ...(L.vmask ? [{ label: 'Delete Vector Mask', cmd: 'deleteVectorMask' }, { label: L.vmask.enabled === false ? 'Enable Vector Mask' : 'Disable Vector Mask', cmd: 'toggleVectorMask' }] : []),
    ...(L.mask ? [{ label: 'Apply Layer Mask', cmd: 'applyMask' }, { label: 'Delete Layer Mask', cmd: 'deleteMask' }] : []),
    { label: L.clipped ? 'Release Clipping Mask' : 'Create Clipping Mask', cmd: 'toggleClip' }, '-',
    ...(L.effects ? [{ label: 'Copy Layer Style', cmd: 'copyStyle' }] : []), { label: 'Paste Layer Style', cmd: 'pasteStyle' }, ...(L.effects ? [{ label: 'Clear Layer Style', cmd: 'clearStyle' }] : []), '-',
    { label: 'Merge Down', cmd: 'mergeDown' }, { label: 'Merge Visible', cmd: 'mergeVisible' }, { label: 'Flatten Image', cmd: 'flatten' }, '-',
    { label: 'Color', sub: [['none', 'No Color'], ['#e04a4a', 'Red'], ['#e8913a', 'Orange'], ['#e7d23d', 'Yellow'], ['#5fbf4a', 'Green'], ['#4a8be0', 'Blue'], ['#9a5ce0', 'Violet'], ['#8a8a8a', 'Gray']].map(([c, n]) => ({ label: n, run: () => { L.colorTag = c === 'none' ? null : c; app.doc.commit('Layer Color', 'layers'); } })) },
    '-', { label: 'Remove Background', cmd: 'removeBackground' }, { label: 'Select Subject', cmd: 'selectSubject' },
  ];
}

const FILTER_NAMES = Object.fromEntries(Object.entries(__F).map(([k, f]) => [k, f.name]));
const ADJ_NAMES = Object.fromEntries(__A.map(a => [a.type, a.name.replace('…', '')]));
