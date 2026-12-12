// Edit menu commands: clipboard, fill and stroke, Content-Aware and Generative Fill, Prompt to Edit, transforms.
import { D, hasDoc, hasLayer, hasSel, addDoc, activePixelTarget, handleGenErr } from './shared.js';
import { SHORTCUT_HELP } from './menus.js';
import { app, cmd, defineCommands } from '../state.js';
import { el, $, createCanvas, ctx2d, cloneCanvas, alphaBounds, clamp, canvasToBlob, bytesToImage, hexToRgb } from '../util.js';
import { toast, modal, promptBox, withBusy, sliderRow, selectEl } from '../ui/common.js';
import { Layer, newDocument } from '../doc/document.js';
import { featherCanvas, growSel } from '../doc/selection.js';
import { fitOnScreen } from '../view/viewport.js';
import { Surface } from '../tools/base.js';
import { startTransform, instantTransform } from '../tools/transform.js';
import { canvasSizeDialog } from '../ui/dialogs/canvassize.js';
import { colorPickerDialog } from '../ui/dialogs/colorpicker.js';
import { preferencesDialog } from '../ui/dialogs/preferences.js';
import { shortcutsDialog } from '../ui/dialogs/shortcuts.js';
import { retouch } from '../engine/client.js';
import { contentAwareFillWorkspace, autoSamplingMask, CAF_DEFAULTS } from '../ui/contentaware.js';
import { contentAwareScaleDialog } from '../ui/dialogs/contentawarescale.js';
import { promptToEdit, convertToDynamic, setDynamicAmount, pickEditVariant, moreEditVariations, isEditLayer } from '../ui/promptedit.js';

defineCommands({
  // Edit
  undo: { enabled: () => D()?.hIndex > 0, run: () => { if (app.transform) { app.transform.cancel(); return; } D().undo(); } },
  redo: { enabled: () => D() && D().hIndex < D().history.length - 1, run: () => D().redo() },
  cut: { enabled: hasSel, run: () => copySel(true) },
  copy: { enabled: hasDoc, run: () => copySel(false) },
  copyMerged: { enabled: hasDoc, run: () => copySel(false, true) },
  paste: { run: () => pasteClip(false) },
  pasteInPlace: { run: () => pasteClip(true) },
  clear: { enabled: hasLayer, run: async () => {
    const d = D();
    if (!d.selection) { cmd('deleteLayer'); return; }
    const t = await activePixelTarget('clear'); if (!t) return;
    const s = new Surface(d, t), g = ctx2d(s.canvas);
    if (t.kind === 'layer' && t.layer.locks.background) { const f = createCanvas(d.width, d.height), fg = ctx2d(f); fg.fillStyle = app.bg; fg.fillRect(0, 0, d.width, d.height); fg.globalCompositeOperation = 'destination-in'; fg.drawImage(d.selection, 0, 0); g.drawImage(f, -s.ox, -s.oy); }
    else { g.globalCompositeOperation = 'destination-out'; g.drawImage(d.selection, -s.ox, -s.oy); g.globalCompositeOperation = 'source-over'; }
    s.commit('Clear', 'eraser');
  } },
  fill: { enabled: hasLayer, run: (preset) => fillDialog(preset) },
  fillFg: { enabled: hasLayer, run: () => fillWith(app.fg, 100, 'normal', 'Fill') },
  fillBg: { enabled: hasLayer, run: () => fillWith(app.bg, 100, 'normal', 'Fill') },
  stroke: { enabled: hasSel, run: () => strokeDialog() },
  contentAwareFill: { enabled: hasSel, run: (settings) => contentAwareFillCmd(settings) },
  contentAwareScale: { enabled: hasLayer, run: (params) => contentAwareScaleCmd(params) },
  generativeFill: { enabled: hasSel, run: (prompt) => generativeFillCmd(prompt) },
  generativeExpand: { enabled: hasDoc, run: async () => {
    const d = D(), o = await canvasSizeDialog(d); if (!o) return;
    if (o.width <= d.width && o.height <= d.height) { toast('Choose a larger canvas size to expand into.', 'err'); return; }
    const ow = d.width, oh = d.height;
    d.resizeCanvas(o.width, o.height, o.ox, o.oy);
    d.commit('Canvas Size', 'crop');
    const c = createCanvas(d.width, d.height), g = ctx2d(c); g.fillStyle = '#fff'; g.fillRect(0, 0, d.width, d.height); g.clearRect(o.ox + 2, o.oy + 2, ow - 4, oh - 4);
    d.setSelection(c);
    fitOnScreen(d);
    const prompt = await promptBox('Prompt (optional):', '', 'Generative Expand');
    if (prompt == null) return;
    await generativeFillCmd(prompt);
  } },
  // Prompt to Edit (P4.6): the bodies live in ui/promptedit.js.
  promptToEdit: { enabled: hasDoc, run: (prompt, opts) => promptToEdit(prompt, opts) },
  dynamicLayer: { enabled: () => isEditLayer(D()?.active), run: (id) => convertToDynamic(id ?? D().active.id) },
  dynamicLayerAmount: { run: (id, v, final) => setDynamicAmount(id, v, final) },
  promptEditVariant: { run: (id, k) => pickEditVariant(id, k) },
  promptEditMore: { run: (id, prompt) => moreEditVariations(id, prompt) },
  freeTransform: { enabled: hasLayer, run: () => { if (app.tools.type.editing) app.tools.type.commitEdit(); startTransform(D()); } },
  transformOp: { enabled: hasLayer, run: (op) => instantTransform(D(), op) },
  transformSelection: { enabled: hasSel, run: () => startTransform(D(), { selectionOnly: true }) },
  preferences: { run: () => preferencesDialog() },
  shortcuts: { run: () => shortcutsDialog(SHORTCUT_HELP) },
  searchCommands: { run: () => { $('#cmd-search').focus(); } },

});

async function copySel(cut, merged = false) {
  const d = D(); let src;
  if (merged) src = d.render(true);
  else { const L = d.active; if (!L) return; const ct = d.layerContent(L); src = createCanvas(d.width, d.height); if (ct.canvas) ctx2d(src).drawImage(ct.canvas, ct.x, ct.y); }
  let b = { x: 0, y: 0, w: d.width, h: d.height };
  const c = cloneCanvas(src);
  if (d.selection) { const g = ctx2d(c); g.globalCompositeOperation = 'destination-in'; g.drawImage(d.selection, 0, 0); b = d.selBounds || alphaBounds(d.selection); }
  const out = createCanvas(b.w, b.h); ctx2d(out).drawImage(c, -b.x, -b.y);
  app.clipboard = { canvas: out, x: b.x, y: b.y };
  try { const blob = await canvasToBlob(out); await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]); } catch (e) { console.warn('system clipboard write failed', e); }
  if (cut) cmd('clear');
}
async function pasteClip(inPlace) {
  let canvas = null, pos = null;
  try {
    const items = await navigator.clipboard.read();
    for (const it of items) { const t = it.types.find(x => x.startsWith('image/')); if (t) { const blob = await it.getType(t); const im = await bytesToImage(new Uint8Array(await blob.arrayBuffer()), t); canvas = createCanvas(im.width, im.height); ctx2d(canvas).drawImage(im, 0, 0); break; } }
  } catch (e) { console.warn('clipboard read failed', e); }
  if (app.clipboard && (!canvas || (canvas.width === app.clipboard.canvas.width && canvas.height === app.clipboard.canvas.height))) { canvas = app.clipboard.canvas; pos = { x: app.clipboard.x, y: app.clipboard.y }; }
  if (!canvas) { toast('There is no image on the clipboard.', 'err'); return; }
  if (!app.doc) { const d = newDocument({ width: canvas.width, height: canvas.height, name: 'Untitled-' + (app.docs.length + 1), background: '#ffffff' }); addDoc(d); }
  const d = D();
  const L = new Layer('pixel', { name: d.nextName('Layer'), canvas: cloneCanvas(canvas) });
  if (inPlace && pos) { L.x = pos.x; L.y = pos.y; }
  else { const vc = d.view; const cx = d.selection ? (d.selBounds.x + d.selBounds.w / 2) : clamp(vc.cx, 0, d.width), cy = d.selection ? (d.selBounds.y + d.selBounds.h / 2) : clamp(vc.cy, 0, d.height); L.x = Math.round(cx - canvas.width / 2); L.y = Math.round(cy - canvas.height / 2); }
  d.addLayer(L); d.setSelection(null); d.commit('Paste', 'layers');
}
async function fillWith(color, opacity, mode, name) {
  const d = D(); const t = await activePixelTarget('fill'); if (!t) return;
  const s = new Surface(d, t), g = ctx2d(s.canvas);
  const f = createCanvas(d.width, d.height), fg = ctx2d(f);
  fg.fillStyle = s.isMaskLike ? '#fff' : color; fg.fillRect(0, 0, d.width, d.height);
  if (d.selection) { fg.globalCompositeOperation = 'destination-in'; fg.drawImage(d.selection, 0, 0); }
  const lockT = t.kind === 'layer' && (t.layer.locks.transparency);
  const modes = { normal: 'source-over', multiply: 'multiply', screen: 'screen', overlay: 'overlay', darken: 'darken', lighten: 'lighten', color: 'color', luminosity: 'luminosity', behind: 'destination-over' };
  if (s.isMaskLike) { const gv = (0.299 * hexToRgb(color).r + 0.587 * hexToRgb(color).g + 0.114 * hexToRgb(color).b) / 255; g.globalAlpha = opacity / 100; g.globalCompositeOperation = 'destination-out'; g.drawImage(f, -s.ox, -s.oy); g.globalAlpha = opacity / 100 * gv; g.globalCompositeOperation = 'lighter'; g.drawImage(f, -s.ox, -s.oy); }
  else { g.globalAlpha = opacity / 100; g.globalCompositeOperation = lockT ? 'source-atop' : (modes[mode] || 'source-over'); g.drawImage(f, -s.ox, -s.oy); }
  g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
  s.commit(name, 'bucket');
}
async function fillDialog(preset) {
  let contents = preset || 'fg', opacity = 100, mode = 'normal';
  const body = el('div', {}, el('div', { class: 'row' }, el('label', {}, 'Contents:'), selectEl([['fg', 'Foreground Color'], ['bg', 'Background Color'], ['color', 'Color…'], ['content-aware', 'Content-Aware'], ['black', 'Black'], ['gray', '50% Gray'], ['white', 'White']], contents, (v) => contents = v)),
    el('div', { class: 'row' }, el('label', {}, 'Mode:'), selectEl([['normal', 'Normal'], ['multiply', 'Multiply'], ['screen', 'Screen'], ['overlay', 'Overlay'], ['darken', 'Darken'], ['lighten', 'Lighten'], ['color', 'Color'], ['luminosity', 'Luminosity'], ['behind', 'Behind']], mode, (v) => mode = v)),
    sliderRow({ label: 'Opacity:', value: 100, min: 0, max: 100, unit: '%', onInput: (v) => opacity = v }));
  const r = await modal({ title: 'Fill', body }); if (!r) return;
  if (contents === 'content-aware') { if (!D().selection) { toast('Content-Aware fill needs a selection.', 'err'); return; } return contentAware(); }
  let color = { fg: app.fg, bg: app.bg, black: '#000000', gray: '#808080', white: '#ffffff' }[contents];
  if (contents === 'color') { color = await colorPickerDialog(app.fg, 'Choose a fill color:'); if (!color) return; }
  fillWith(color, opacity, mode, 'Fill');
}
async function strokeDialog() {
  let width = 3, color = app.fg, loc = 'center', opacity = 100;
  const body = el('div', {}, sliderRow({ label: 'Width:', value: 3, min: 1, max: 250, unit: 'px', onInput: (v) => width = v }), el('div', { class: 'row' }, el('label', {}, 'Color:'), Object.assign(el('input', { type: 'color', value: app.fg }), { oninput: (e) => color = e.target.value })),
    el('div', { class: 'row' }, el('label', {}, 'Location:'), selectEl([['inside', 'Inside'], ['center', 'Center'], ['outside', 'Outside']], loc, (v) => loc = v)), sliderRow({ label: 'Opacity:', value: 100, min: 0, max: 100, unit: '%', onInput: (v) => opacity = v }));
  if (!(await modal({ title: 'Stroke', body }))) return;
  const d = D(); const t = await activePixelTarget('stroke'); if (!t) return;
  const outer = growSel(d, loc === 'inside' ? 0.01 : loc === 'center' ? width / 2 : width) || d.selection;
  const inner = growSel(d, loc === 'inside' ? -width : loc === 'center' ? -width / 2 : 0.01) || createCanvas(1, 1);
  const ring = cloneCanvas(loc === 'inside' ? d.selection : outer), rg = ctx2d(ring); rg.globalCompositeOperation = 'destination-out'; rg.drawImage(loc === 'outside' ? d.selection : inner, 0, 0);
  rg.globalCompositeOperation = 'source-in'; rg.fillStyle = color; rg.fillRect(0, 0, ring.width, ring.height);
  const s = new Surface(d, t), g = ctx2d(s.canvas); g.globalAlpha = opacity / 100; g.drawImage(ring, -s.ox, -s.oy); g.globalAlpha = 1;
  s.commit('Stroke', 'brush');
}
async function contentAware() {
  const d = D(); const t = await activePixelTarget('content-aware fill', { allowMask: false }); if (!t) return;
  const s = new Surface(d, t);
  const b = d.selBounds || alphaBounds(d.selection);
  const W = s.canvas.width, H = s.canvas.height;
  const pad = Math.round(Math.max(64, Math.max(b.w, b.h) * 1.2));
  const r = { x: clamp(b.x - s.ox - pad, 0, W), y: clamp(b.y - s.oy - pad, 0, H) }; r.w = clamp(b.x - s.ox + b.w + pad, 0, W) - r.x; r.h = clamp(b.y - s.oy + b.h + pad, 0, H) - r.y;
  const img = ctx2d(s.orig).getImageData(r.x, r.y, r.w, r.h);
  const sc = createCanvas(r.w, r.h); ctx2d(sc).drawImage(d.selection, -(r.x + s.ox), -(r.y + s.oy));
  const sd = ctx2d(sc).getImageData(0, 0, r.w, r.h).data, mask = new Uint8Array(r.w * r.h); for (let i = 0; i < mask.length; i++) mask[i] = sd[i * 4 + 3];
  try {
    await withBusy('Content-Aware Fill…', async (prog) => {
      const res = await retouch('inpaint', { img: { data: img.data, width: r.w, height: r.h }, mask, opts: {} }, (f) => prog(f));
      ctx2d(s.canvas).putImageData(new ImageData(new Uint8ClampedArray(res), r.w, r.h), r.x, r.y);
    });
  } catch (e) { s.cancel(); throw e; }
  s.commit('Content-Aware Fill', 'patch');
}
// Edit › Content-Aware Fill…: the workspace (no arguments) or a direct fill with the given settings
// (Actions playback and tests pass a settings object).
async function contentAwareFillCmd(settings) {
  const d = D(); if (!d.selection) { toast('Content-Aware Fill needs a selection.', 'err'); return; }
  const t = await activePixelTarget('content-aware fill', { allowMask: false }); if (!t) return;
  const L = t.layer, s = new Surface(d, t);
  const b = d.selBounds || alphaBounds(d.selection);
  const W = s.canvas.width, H = s.canvas.height;
  const pad = Math.round(Math.max(96, Math.max(b.w, b.h) * 1.5));
  const r = { x: clamp(b.x - s.ox - pad, 0, W), y: clamp(b.y - s.oy - pad, 0, H) }; r.w = clamp(b.x - s.ox + b.w + pad, 0, W) - r.x; r.h = clamp(b.y - s.oy + b.h + pad, 0, H) - r.y;
  if (r.w < 2 || r.h < 2) { s.cancel(); return; }
  const img = ctx2d(s.orig).getImageData(r.x, r.y, r.w, r.h);
  const sc = createCanvas(r.w, r.h); ctx2d(sc).drawImage(d.selection, -(r.x + s.ox), -(r.y + s.oy));
  const sd = ctx2d(sc).getImageData(0, 0, r.w, r.h).data;
  let mask = new Uint8Array(r.w * r.h); for (let i = 0; i < mask.length; i++) mask[i] = sd[i * 4 + 3];
  let res, S;
  try {
    if (settings && typeof settings === 'object') {
      S = { ...CAF_DEFAULTS, ...settings };
      const sourceMask = autoSamplingMask(mask, r.w, r.h, S.sampling === 'rect' ? 'rect' : 'auto');
      await withBusy('Content-Aware Fill…', async (prog) => {
        res = await retouch('contentAwareFill', { img: { data: img.data, width: r.w, height: r.h }, mask, opts: { sourceMask, colorAdaptation: S.colorAdaptation, rotation: S.rotation, scale: S.scale, mirror: S.mirror } }, (f) => prog(f));
      });
    } else {
      const out = await contentAwareFillWorkspace({ image: img, mask, settings: app.cafSettings });
      if (!out) { s.cancel(); return; }
      res = out.result; mask = out.mask; S = out.settings; app.cafSettings = S;
    }
  } catch (e) { s.cancel(); throw e; }
  const out = new ImageData(new Uint8ClampedArray(res), r.w, r.h);
  if (S.output === 'new' || S.output === 'duplicate') {
    s.cancel();
    if (S.output === 'new') {
      // only the filled pixels, on a new layer above
      for (let i = 0; i < mask.length; i++) out.data[i * 4 + 3] = Math.round(out.data[i * 4 + 3] * mask[i] / 255);
      const N = new Layer('pixel', { name: d.nextName('Layer') });
      N.canvas = createCanvas(r.w, r.h); ctx2d(N.canvas).putImageData(out, 0, 0); N.x = r.x + s.ox; N.y = r.y + s.oy;
      d.addLayer(N);
    } else {
      const dup = cmd('duplicateLayerObj', L);
      dup.ensureCovers({ x: s.ox, y: s.oy, w: W, h: H });
      ctx2d(dup.canvas).putImageData(out, r.x + s.ox - dup.x, r.y + s.oy - dup.y); dup.touch(true);
    }
    d.emit('layers'); d.invalidate();
    d.commit('Content-Aware Fill', 'patch');
    return;
  }
  ctx2d(s.canvas).putImageData(out, r.x, r.y);
  s.commit('Content-Aware Fill', 'patch');
}

// Edit › Content-Aware Scale: seam-carving resize of the active layer's content around its centre.
async function contentAwareScaleCmd(params) {
  const d = D(); const t = await activePixelTarget('content-aware scale', { allowMask: false }); if (!t) return;
  const L = t.layer;
  const b = alphaBounds(L.canvas);
  if (!b || b.w < 2 || b.h < 2) { toast('Could not complete the Content-Aware Scale command because the layer is empty.', 'err'); return; }
  const img = ctx2d(L.canvas).getImageData(b.x, b.y, b.w, b.h);
  let protect = null;
  if (d.selection) {
    const c = createCanvas(b.w, b.h); ctx2d(c).drawImage(d.selection, -(b.x + L.x), -(b.y + L.y));
    const sd = ctx2d(c).getImageData(0, 0, b.w, b.h).data; protect = new Uint8Array(b.w * b.h);
    for (let i = 0; i < protect.length; i++) protect[i] = sd[i * 4 + 3];
  }
  let p = params;
  if (!p) {
    p = await contentAwareScaleDialog({ image: img, protectMask: protect, hasSelection: !!protect, settings: app.casSettings });
    if (!p) return;
    app.casSettings = p.settings;
  }
  if (p.width === b.w && p.height === b.h) return;
  let res;
  await withBusy('Content-Aware Scale…', async (prog) => {
    res = await retouch('contentAwareScale', { img: { data: img.data, width: b.w, height: b.h }, width: p.width, height: p.height, opts: { amount: p.amount ?? 1, protect: p.protect === 'selection' ? protect : null, protectSkin: !!p.protectSkin } }, (f) => prog(f));
  });
  if (L.locks.background) { L.locks.background = false; L.locks.position = false; L.name = 'Layer 0'; }
  // new canvas covering the old layer and the scaled content, centred on the old content
  const cx = L.x + b.x + b.w / 2, cy = L.y + b.y + b.h / 2;
  const nx = Math.round(cx - res.width / 2), ny = Math.round(cy - res.height / 2);
  const x0 = Math.min(L.x, nx), y0 = Math.min(L.y, ny), x1 = Math.max(L.x + L.canvas.width, nx + res.width), y1 = Math.max(L.y + L.canvas.height, ny + res.height);
  const c = createCanvas(x1 - x0, y1 - y0), g = ctx2d(c);
  g.drawImage(L.canvas, L.x - x0, L.y - y0);
  g.clearRect(L.x + b.x - x0, L.y + b.y - y0, b.w, b.h);
  const rc = createCanvas(res.width, res.height); ctx2d(rc).putImageData(new ImageData(new Uint8ClampedArray(res.data), res.width, res.height), 0, 0);
  g.drawImage(rc, nx - x0, ny - y0);
  L.canvas = c; L.x = x0; L.y = y0; L.touch(true);
  d.emit('layers'); d.invalidate();
  d.commit('Content-Aware Scale', 'transform');
}

async function generativeFillCmd(prompt) {
  const d = D(); if (!d.selection) { toast('Make a selection first.', 'err'); return; }
  if (prompt == null) { prompt = await promptBox('Prompt (leave empty to remove/fill with surroundings):', '', 'Generative Fill'); if (prompt == null) return; }
  try {
    await withBusy('Generating…', async (prog) => {
      const r = await app.ai.generativeFill(d, prompt, { count: 3, onProgress: prog });
      const L = new Layer('pixel', { name: prompt ? prompt.slice(0, 40) : 'Generative Layer' });
      L.canvas = cloneCanvas(r.variants[0]); L.x = r.rect.x; L.y = r.rect.y;
      const m = featherCanvas(cloneCanvas(d.selection), 2);
      L.mask = { canvas: m, x: 0, y: 0, def: 0, enabled: true, linked: true };
      L.generative = { prompt, variants: r.variants, index: 0 };
      d.addLayer(L); d.setSelection(null);
      d.commit('Generative Fill', 'sparkle'); app.emit('show-panel', 'properties');
    });
  } catch (e) { handleGenErr(e); }
}
