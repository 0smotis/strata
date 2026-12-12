// Image menu commands: adjustments, auto corrections, image and canvas size, rotation, crop, trim.
import { D, hasDoc, hasLayer, hasSel, addDoc, record, cloneLayer, aiProgressRunner, ensureNonBackground, runAdjustment, runAuto } from './shared.js';
import { app, defineCommands } from '../state.js';
import { createCanvas, ctx2d, alphaBounds } from '../util.js';
import { toast, withBusy } from '../ui/common.js';
import { Document } from '../doc/document.js';
import { selFromMask } from '../doc/selection.js';
import { fitOnScreen } from '../view/viewport.js';
import { cropDocument } from '../tools/misc.js';
import { imageSizeDialog } from '../ui/dialogs/imagesize.js';
import { canvasSizeDialog } from '../ui/dialogs/canvassize.js';
import { autoTone, autoContrast, autoColor, equalize, desaturate } from '../engine/adjust.js';

defineCommands({
  // Image
  adjustment: { enabled: hasLayer, run: (t) => runAdjustment(t) },
  autoTone: { enabled: hasLayer, run: () => runAuto(autoTone, 'Auto Tone') },
  autoContrast: { enabled: hasLayer, run: () => runAuto(autoContrast, 'Auto Contrast') },
  autoColor: { enabled: hasLayer, run: () => runAuto(autoColor, 'Auto Color') },
  desaturate: { enabled: hasLayer, run: () => runAuto(desaturate, 'Desaturate') },
  equalize: { enabled: hasLayer, run: () => runAuto(equalize, 'Equalize') },
  imageSizeDirect: { enabled: hasDoc, run: (o) => { const d = D(); if (o.fit) { const s = Math.min(1, o.fit / Math.max(d.width, d.height)); o = { width: Math.round(d.width * s), height: Math.round(d.height * s), resolution: d.resolution, method: 'auto' }; } return doImageSize(d, o); } },
  imageSize: { enabled: hasDoc, run: async () => {
    const d = D(), o = await imageSizeDialog(d); if (!o) return;
    record('imageSizeApply', o);
    return doImageSize(d, o);
  } },
  _imageSizeOld: { run: async (d, o) => {
    d.resolution = o.resolution;
    if (o.method === 'none' || (o.width === d.width && o.height === d.height)) { d.commit('Image Size', 'crop'); return; }
    const sx = o.width / d.width, sy = o.height / d.height;
    await withBusy('Resizing…', async () => {
      const resample = (c, x, y) => { const nw = Math.max(1, Math.round(c.width * sx)), nh = Math.max(1, Math.round(c.height * sy)); const n = createCanvas(nw, nh), g = ctx2d(n); g.imageSmoothingEnabled = o.method !== 'nearest'; g.imageSmoothingQuality = o.method === 'bilinear' ? 'low' : 'high'; stepDown(g, c, nw, nh, o.method); return { canvas: n, x: Math.round(x * sx), y: Math.round(y * sy) }; };
      d.transformAll(resample, [sx, 0, 0, sy, 0, 0], o.width, o.height);
      for (const L of d.all()) if (L.kind === 'text') { L.tx = [L.tx[0], L.tx[1], L.tx[2], L.tx[3], L.tx[4], L.tx[5]]; L.touch(); }
    });
    d.commit('Image Size', 'crop'); fitOnScreen(d);
  } },
  canvasSize: { enabled: hasDoc, run: async () => { const d = D(), o = await canvasSizeDialog(d); if (!o) return; d.resizeCanvas(o.width, o.height, o.ox, o.oy, o.color); d.commit('Canvas Size', 'crop'); fitOnScreen(d); } },
  rotateCanvas: { enabled: hasDoc, run: (op) => {
    const d = D(), W = d.width, H = d.height;
    const m = { cw: [0, 1, -1, 0, H, 0], ccw: [0, -1, 1, 0, 0, W], r180: [-1, 0, 0, -1, W, H], flipH: [-1, 0, 0, 1, W, 0], flipV: [1, 0, 0, -1, 0, H] }[op];
    const swap = op === 'cw' || op === 'ccw';
    const fn = (c, x, y) => {
      const pts = [[x, y], [x + c.width, y], [x, y + c.height], [x + c.width, y + c.height]].map(([px, py]) => [m[0] * px + m[2] * py + m[4], m[1] * px + m[3] * py + m[5]]);
      const nx = Math.min(...pts.map(p => p[0])), ny = Math.min(...pts.map(p => p[1]));
      const n = createCanvas(swap ? c.height : c.width, swap ? c.width : c.height), g = ctx2d(n);
      g.setTransform(m[0], m[1], m[2], m[3], m[4] + m[0] * x + m[2] * y - nx, m[5] + m[1] * x + m[3] * y - ny); g.drawImage(c, 0, 0);
      return { canvas: n, x: Math.round(nx), y: Math.round(ny) };
    };
    d.transformAll(fn, m, swap ? H : W, swap ? W : H);
    d.commit({ cw: 'Rotate Canvas 90° CW', ccw: 'Rotate Canvas 90° CCW', r180: 'Rotate Canvas 180°', flipH: 'Flip Canvas Horizontal', flipV: 'Flip Canvas Vertical' }[op], 'rotate');
    fitOnScreen(d);
  } },
  cropToSelection: { enabled: hasSel, run: () => { const d = D(), b = d.selBounds || alphaBounds(d.selection); cropDocument(d, b, true); d.setSelection(null); fitOnScreen(d); } },
  trim: { enabled: hasDoc, run: () => { const d = D(); const b = alphaBounds(d.render(true), 0); if (!b) return; cropDocument(d, b, true); fitOnScreen(d); } },
  duplicateDoc: { enabled: hasDoc, run: () => { const d = D(), n = new Document(d.width, d.height, { name: d.name.replace(/\.[^.]+$/, '') + ' copy', resolution: d.resolution, globalLight: { ...d.globalLight } }); n.layers = d.layers.map(l => cloneLayer(d, l)); n.layers.forEach(l => l.name = l.name.replace(/ copy$/, '')); if (d.layers[0]?.locks.background) n.layers[0].locks = { ...d.layers[0].locks }; n.activeId = n.layers[n.layers.length - 1]?.id; n.commit('Duplicate', 'new'); addDoc(n); } },
  removeBackground: { enabled: hasLayer, run: async () => {
    const d = D(), L = d.active;
    if (!(L.kind === 'pixel' || L.isVector)) { toast('Select a pixel layer to remove its background.', 'err'); return; }
    if (L.mask) { toast('This layer already has a layer mask. Delete or apply it first.', 'err'); return; }
    await aiProgressRunner('Removing background…', async (prog) => {
      const m = await app.ai.selectSubject(d, { sampleAll: false, onProgress: prog }); if (!m) return;
      await ensureNonBackground(d, L);
      const c = selFromMask(d, m);
      L.mask = { canvas: c, x: 0, y: 0, def: 0, enabled: true, linked: true }; L.maskRev++; L.touch();
      d.commit('Remove Background', 'removeBg');
    });
  } },

});

function doImageSize(d, o) { return app.commands._imageSizeOld.run(d, o); }
function stepDown(g, src, nw, nh, method) {
  // progressive downscale for quality when shrinking a lot
  let c = src, w = src.width, h = src.height;
  if (method !== 'nearest') while (w / 2 > nw && h / 2 > nh) { w = Math.round(w / 2); h = Math.round(h / 2); const t = createCanvas(w, h), tg = ctx2d(t); tg.imageSmoothingQuality = 'high'; tg.drawImage(c, 0, 0, w, h); c = t; }
  g.drawImage(c, 0, 0, nw, nh);
}
