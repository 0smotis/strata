// Image modes, Proof Colors and Gamut Warning.
import { D, hasDoc } from './shared.js';
import { app, cmd, defineCommands } from '../state.js';
import { el, ctx2d, clamp } from '../util.js';
import { toast, modal, confirmBox, withBusy, sliderRow, selectEl, checkEl, alertBox } from '../ui/common.js';
import { desaturate } from '../engine/adjust.js';
import { renderPost } from '../doc/document.js';

// ================= Image Modes / proofing =================
function cmykProof(r, g, b) {
  // naive RGB → CMYK (with GCR + 300% ink limit) → RGB rendering intent approximation (SWOP-like gamut squeeze)
  let c = 1 - r / 255, m = 1 - g / 255, y = 1 - b / 255;
  const k = Math.min(c, m, y) * 0.85;
  c = (c - k) / (1 - k || 1); m = (m - k) / (1 - k || 1); y = (y - k) / (1 - k || 1);
  const tot = c + m + y + k; if (tot > 3) { const f = 3 / tot; c *= f; m *= f; y *= f; }
  // ink impurity: cyan absorbs some red/green, magenta some blue, yellow some green
  const R = (1 - c) * (1 - m * 0.08) * (1 - y * 0.02) * (1 - k), G = (1 - m) * (1 - c * 0.28) * (1 - y * 0.08) * (1 - k), B = (1 - y) * (1 - c * 0.12) * (1 - m * 0.42) * (1 - k);
  const paper = [0.95, 0.95, 0.93], blk = 0.08;
  return [255 * (blk + (paper[0] - blk) * R), 255 * (blk + (paper[1] - blk) * G), 255 * (blk + (paper[2] - blk) * B)];
}
export function postProcessComposite(doc, canvas) {
  const proof = (doc.mode === 'cmyk' || doc.proof) && !doc._noProof, gray = doc.mode === 'grayscale' || doc.mode === 'bitmap', gamut = doc.gamutWarning;
  if (!proof && !gray && !gamut) return canvas;
  const g = ctx2d(canvas), id = g.getImageData(0, 0, canvas.width, canvas.height), px = id.data;
  for (let i = 0; i < px.length; i += 4) {
    const r = px[i], gg = px[i + 1], b = px[i + 2];
    if (gray) { const l = 0.299 * r + 0.587 * gg + 0.114 * b; px[i] = px[i + 1] = px[i + 2] = l; continue; }
    const [R, G, B] = cmykProof(r, gg, b);
    if (gamut && (Math.abs(R - r) + Math.abs(G - gg) + Math.abs(B - b) > 70)) { px[i] = px[i + 1] = px[i + 2] = 128; continue; }
    if (proof) { px[i] = R; px[i + 1] = G; px[i + 2] = B; }
  }
  g.putImageData(id, 0, 0);
  return canvas;
}
function quantizeIndexed(canvas, colors, dither, palette) {
  const g = ctx2d(canvas), id = g.getImageData(0, 0, canvas.width, canvas.height), d = id.data, W = canvas.width;
  let pal;
  if (palette === 'web') { pal = []; for (let r = 0; r < 6; r++) for (let gg = 0; gg < 6; gg++) for (let b = 0; b < 6; b++) pal.push([r * 51, gg * 51, b * 51]); }
  else if (palette === 'uniform') { const n = Math.max(2, Math.round(Math.cbrt(colors))); pal = []; for (let r = 0; r < n; r++) for (let gg = 0; gg < n; gg++) for (let b = 0; b < n; b++) pal.push([r * 255 / (n - 1), gg * 255 / (n - 1), b * 255 / (n - 1)]); }
  else if (palette === 'gray') { pal = []; for (let k = 0; k < colors; k++) { const v = k * 255 / (colors - 1); pal.push([v, v, v]); } }
  else { // median cut
    const pts = []; const step = Math.max(1, Math.floor(d.length / 4 / 60000));
    for (let i = 0; i < d.length; i += 4 * step) pts.push([d[i], d[i + 1], d[i + 2]]);
    let boxes = [pts];
    while (boxes.length < colors) {
      boxes.sort((a, b) => b.length - a.length); const bx = boxes.shift(); if (bx.length < 2) { boxes.push(bx); break; }
      const rng = [0, 1, 2].map(c => { let lo = 255, hi = 0; for (const p of bx) { lo = Math.min(lo, p[c]); hi = Math.max(hi, p[c]); } return hi - lo; });
      const c = rng.indexOf(Math.max(...rng)); bx.sort((a, b) => a[c] - b[c]); const mid = bx.length >> 1; boxes.push(bx.slice(0, mid), bx.slice(mid));
    }
    pal = boxes.filter(b => b.length).map(b => [0, 1, 2].map(c => b.reduce((s, p) => s + p[c], 0) / b.length));
  }
  const near = (r, gg, b) => { let best = 0, bd = 1e9; for (let k = 0; k < pal.length; k++) { const p = pal[k], dd = (p[0] - r) ** 2 + (p[1] - gg) ** 2 + (p[2] - b) ** 2; if (dd < bd) { bd = dd; best = k; } } return pal[best]; };
  const err = dither ? new Float32Array(d.length) : null;
  for (let i = 0; i < d.length; i += 4) {
    const r = clamp(d[i] + (err ? err[i] : 0), 0, 255), gg = clamp(d[i + 1] + (err ? err[i + 1] : 0), 0, 255), b = clamp(d[i + 2] + (err ? err[i + 2] : 0), 0, 255);
    const p = near(r, gg, b); d[i] = p[0]; d[i + 1] = p[1]; d[i + 2] = p[2];
    if (err) { const x = (i / 4) % W, e = [r - p[0], gg - p[1], b - p[2]]; const push = (o, f) => { if (o < 0 || o >= d.length) return; for (let c = 0; c < 3; c++) err[o + c] += e[c] * f; }; if (x < W - 1) push(i + 4, 7 / 16); if (x > 0) push(i + W * 4 - 4, 3 / 16); push(i + W * 4, 5 / 16); if (x < W - 1) push(i + W * 4 + 4, 1 / 16); }
  }
  g.putImageData(id, 0, 0);
  return pal.length;
}
export async function setMode(mode) {
  const d = D(); if (d.mode === mode) return;
  const flattenIfNeeded = async (what) => { if (d.layers.length > 1 || d.layers[0]?.kind !== 'pixel') { if (!(await confirmBox(`Flatten image? ${what} requires a flattened image.`, 'Flatten'))) return false; await cmd('flatten'); } return true; };
  if (mode === 'grayscale') {
    if (!(await confirmBox('Discard color information?', 'Discard'))) return;
    for (const L of d.all()) if (L.kind === 'pixel' && L.canvas) { const id = ctx2d(L.canvas).getImageData(0, 0, L.canvas.width, L.canvas.height); desaturate(id.data); ctx2d(L.canvas).putImageData(id, 0, 0); L.touch(true); }
  } else if (mode === 'indexed') {
    if (!(await flattenIfNeeded('Indexed Color'))) return;
    let colors = 256, palette = 'local', dither = true;
    const r = await modal({ title: 'Indexed Color', body: el('div', {}, el('div', { class: 'row' }, el('label', {}, 'Palette:'), selectEl([['local', 'Local (Adaptive)'], ['web', 'Web'], ['uniform', 'Uniform'], ['gray', 'Grayscale']], palette, (v) => palette = v)), sliderRow({ label: 'Colors:', value: 256, min: 2, max: 256, onInput: (v) => colors = v }), checkEl('Dither (Diffusion)', true, (v) => dither = v)) });
    if (!r) return;
    const L = d.layers[0]; await withBusy('Converting…', async () => quantizeIndexed(L.canvas, colors, dither, palette)); L.touch(true);
  } else if (mode === 'bitmap') {
    if (d.mode !== 'grayscale') { toast('Convert the image to Grayscale first (Image › Mode › Grayscale), as in Photoshop.', 'err'); return; }
    if (!(await flattenIfNeeded('Bitmap'))) return;
    let method = 'diffusion', thr = 128;
    const r = await modal({ title: 'Bitmap', body: el('div', {}, el('div', { class: 'row' }, el('label', {}, 'Method:'), selectEl([['threshold', '50% Threshold'], ['diffusion', 'Diffusion Dither'], ['pattern', 'Pattern Dither']], method, (v) => method = v))) }); if (!r) return;
    const L = d.layers[0], g = ctx2d(L.canvas), id = g.getImageData(0, 0, L.canvas.width, L.canvas.height), px = id.data, W = L.canvas.width, err = new Float32Array(px.length / 4);
    const bayer = [[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]];
    for (let i = 0; i < px.length; i += 4) {
      const k = i / 4, x = k % W, y = (k - x) / W; const v = px[i] + err[k];
      const t = method === 'pattern' ? (bayer[y % 4][x % 4] + 0.5) * 16 : thr;
      const o = v >= t ? 255 : 0; px[i] = px[i + 1] = px[i + 2] = o;
      if (method === 'diffusion') { const e = v - o; if (x < W - 1) err[k + 1] += e * 7 / 16; if (x > 0) err[k + W - 1] += e * 3 / 16; err[k + W] += e * 5 / 16; if (x < W - 1) err[k + W + 1] += e / 16; }
    }
    g.putImageData(id, 0, 0); L.touch(true);
  } else if (mode === 'cmyk') {
    if (!(await confirmBox('Strata edits in RGB. CMYK Color mode shows a soft-proof of how colors will reproduce in print (out-of-gamut colors are muted) and reports CMYK values in the color picker. Files are still saved as RGB. Continue?', 'Use CMYK Preview'))) return;
  }
  d.mode = mode; d.invalidate(); d.commit({ grayscale: 'Grayscale', indexed: 'Indexed Color', bitmap: 'Bitmap', cmyk: 'CMYK Color', rgb: 'RGB Color', lab: 'Lab Color' }[mode] || mode, 'adjust'); app.emit('doc-meta');
}
defineCommands({
  setMode: { enabled: hasDoc, run: (m) => setMode(m) },
  proofColors: { enabled: hasDoc, run: () => { const d = D(); d.proof = !d.proof; d.invalidate(); app.emit('doc-meta'); } },
  gamutWarning: { enabled: hasDoc, run: () => { const d = D(); d.gamutWarning = !d.gamutWarning; d.invalidate(); } },
  bitDepth: { run: (b) => { if (b !== 8) alertBox('Strata currently edits at 8 bits per channel. 16- and 32-bit PSDs and PNGs open fine but are converted to 8-bit (with dithering) when opened.', 'Bit Depth'); } },
});

renderPost.fn = postProcessComposite;
