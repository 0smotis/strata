// Layer style (layer effects) maths and model.
//
// Pure module: no DOM, no canvas, no globals. Runs in Node (tests) and in a
// Web Worker. Images are { data: Uint8ClampedArray RGBA non-premultiplied,
// width, height }. Masks are Float32Array with values 0..1.
//
// The renderer (doc/document.js) cuts the layer's region out of the document,
// calls computeLayerEffects() and composites the returned layers with the
// blend mode and opacity each one carries.
import { CONTOUR_PRESETS, getPattern, findContour } from './fxpresets.js';

// ---------------------------------------------------------------- model

// Effects that Photoshop lets you add more than once (the "+" button in the
// Layer Style dialog). They are stored as arrays, top instance first.
export const MULTI_FX = ['stroke', 'innerShadow', 'colorOverlay', 'gradientOverlay', 'dropShadow'];

// Order of the effect list in the Layer Style dialog. This is also the
// stacking order, top first: Bevel & Emboss is drawn above everything and
// Drop Shadow below the layer.
export const FX_KINDS = ['bevel', 'stroke', 'innerShadow', 'innerGlow', 'satin', 'colorOverlay', 'gradientOverlay', 'patternOverlay', 'outerGlow', 'dropShadow'];

export const FX_NAMES = {
  bevel: 'Bevel & Emboss', stroke: 'Stroke', innerShadow: 'Inner Shadow', innerGlow: 'Inner Glow', satin: 'Satin',
  colorOverlay: 'Color Overlay', gradientOverlay: 'Gradient Overlay', patternOverlay: 'Pattern Overlay', outerGlow: 'Outer Glow', dropShadow: 'Drop Shadow',
};

export const DEFAULT_GLOBAL_LIGHT = () => ({ angle: 120, altitude: 30 });

const linear = () => ({ name: 'Linear', points: [[0, 0], [255, 255]] });
const contourOf = (name) => {
  const c = findContour(name) || linear();
  return { name: c.name, points: c.points.map((p) => [...p]), ...(c.corners ? { corners: [...c.corners] } : {}) };
};

const DEFAULTS = {
  dropShadow: () => ({ enabled: false, blend: 'multiply', color: '#000000', opacity: 75, angle: 120, useGlobalLight: true, distance: 8, spread: 0, size: 10, contour: linear(), antialias: false, noise: 0, knocksOut: true }),
  innerShadow: () => ({ enabled: false, blend: 'multiply', color: '#000000', opacity: 75, angle: 120, useGlobalLight: true, distance: 5, choke: 0, size: 5, contour: linear(), antialias: false, noise: 0 }),
  outerGlow: () => ({ enabled: false, blend: 'screen', opacity: 75, noise: 0, fill: 'color', color: '#ffffbe', gradient: { stops: [{ pos: 0, color: '#ffffbe' }, { pos: 1, color: '#ffffbe', alpha: 0 }], reverse: false }, technique: 'softer', spread: 0, size: 10, contour: linear(), antialias: false, range: 50, jitter: 0 }),
  innerGlow: () => ({ enabled: false, blend: 'screen', opacity: 75, noise: 0, fill: 'color', color: '#ffffbe', gradient: { stops: [{ pos: 0, color: '#ffffbe' }, { pos: 1, color: '#ffffbe', alpha: 0 }], reverse: false }, technique: 'softer', source: 'edge', choke: 0, size: 5, contour: linear(), antialias: false, range: 50, jitter: 0 }),
  bevel: () => ({
    enabled: false, style: 'innerBevel', technique: 'smooth', depth: 100, direction: 'up', size: 5, soften: 0,
    angle: 120, altitude: 30, useGlobalLight: true, gloss: linear(), glossAntialias: false,
    highlightBlend: 'screen', highlightColor: '#ffffff', highlightOpacity: 75, shadowBlend: 'multiply', shadowColor: '#000000', shadowOpacity: 75,
    contourEnabled: false, contour: linear(), contourAntialias: false, contourRange: 50,
    textureEnabled: false, texture: { id: 'strata-grain', name: 'Paper Grain' }, textureScale: 100, textureDepth: 100, textureInvert: false, textureLink: true,
  }),
  satin: () => ({ enabled: false, blend: 'multiply', color: '#000000', opacity: 50, angle: 19, distance: 11, size: 14, contour: contourOf('Gaussian'), antialias: true, invert: true }),
  stroke: () => ({ enabled: false, size: 3, position: 'outside', blend: 'normal', opacity: 100, overprint: false, fill: 'color', color: '#000000', gradient: { stops: [{ pos: 0, color: '#000000' }, { pos: 1, color: '#ffffff' }], reverse: false, type: 'linear', angle: 90, scale: 100, align: true }, pattern: { id: 'strata-checker', name: 'Checker' }, patternScale: 100, patternLink: true }),
  colorOverlay: () => ({ enabled: false, blend: 'normal', color: '#ff0000', opacity: 100 }),
  gradientOverlay: () => ({ enabled: false, blend: 'normal', opacity: 100, stops: [{ pos: 0, color: '#000000' }, { pos: 1, color: '#ffffff' }], reverse: false, dither: false, type: 'linear', align: true, angle: 90, scale: 100, offsetX: 0, offsetY: 0 }),
  patternOverlay: () => ({ enabled: false, blend: 'normal', opacity: 100, pattern: { id: 'strata-checker', name: 'Checker' }, scale: 100, link: true, phaseX: 0, phaseY: 0 }),
};
export const defaultEffect = (kind) => DEFAULTS[kind]();

// A full, empty style: every effect present and switched off.
export function defaultEffects() {
  const fx = {};
  for (const k of FX_KINDS) fx[k] = MULTI_FX.includes(k) ? [defaultEffect(k)] : defaultEffect(k);
  return fx;
}

// Bring any stored style (older single-object format, partial presets, PSD
// imports) to the current shape. Returns a new object.
export function normalizeEffects(src) {
  if (!src) return null;
  const fx = {};
  for (const k of FX_KINDS) {
    const v = src[k];
    if (MULTI_FX.includes(k)) {
      const list = (Array.isArray(v) ? v : v ? [v] : []).map((e) => fillDefaults(k, e));
      fx[k] = list.length ? list : [defaultEffect(k)];
    } else fx[k] = fillDefaults(k, v);
  }
  if (src.hidden) fx.hidden = true;
  return fx;
}
function fillDefaults(kind, e) {
  const d = defaultEffect(kind);
  if (!e) return d;
  const out = { ...d, ...JSON.parse(JSON.stringify(e)) };
  // older stroke/overlay records had no "fill" field
  if (kind === 'gradientOverlay' && !out.type) out.type = 'linear';
  if (kind === 'outerGlow' && out.spread == null) out.spread = 0;
  return out;
}

export const effectList = (fx, kind) => {
  const v = fx?.[kind];
  return Array.isArray(v) ? v : v ? [v] : [];
};
export function hasEnabledEffects(fx) {
  if (!fx) return false;
  return FX_KINDS.some((k) => effectList(fx, k).some((e) => e.enabled));
}
// Effects that would draw anything (the master switch is on).
export const effectsActive = (fx) => !!fx && !fx.hidden && hasEnabledEffects(fx);

// How far the effects reach outside the layer's pixels, in pixels.
export function effectReach(fx) {
  if (!effectsActive(fx)) return 0;
  let r = 0;
  for (const e of effectList(fx, 'dropShadow')) if (e.enabled) r = Math.max(r, e.size + e.distance);
  const og = fx.outerGlow;
  if (og?.enabled) r = Math.max(r, og.size);
  for (const e of effectList(fx, 'stroke')) if (e.enabled && e.position !== 'inside') r = Math.max(r, e.position === 'center' ? e.size / 2 : e.size);
  const bv = fx.bevel;
  if (bv?.enabled) {
    let b = bv.style === 'outerBevel' || bv.style === 'pillowEmboss' ? bv.size : bv.style === 'emboss' ? bv.size / 2 : 0;
    if (bv.style === 'strokeEmboss') b = Math.max(0, ...effectList(fx, 'stroke').filter((s) => s.enabled).map((s) => s.size)) + bv.soften;
    r = Math.max(r, b + bv.soften);
  }
  return Math.ceil(r) + 3;
}

// Multiply every size and distance by `pct` (Layer > Layer Style > Scale Effects).
export function scaleEffects(fx, pct) {
  const f = pct / 100;
  const out = JSON.parse(JSON.stringify(fx));
  const sc = (o, keys) => { for (const k of keys) if (typeof o[k] === 'number') o[k] = Math.round(o[k] * f * 10) / 10; };
  for (const k of FX_KINDS) for (const e of effectList(out, k)) {
    sc(e, ['size', 'distance', 'soften']);
    if (k === 'patternOverlay') e.scale = Math.max(1, Math.min(1000, Math.round(e.scale * f)));
    if (k === 'bevel') e.textureScale = Math.max(1, Math.min(1000, Math.round(e.textureScale * f)));
    if (k === 'gradientOverlay') e.scale = Math.max(10, Math.min(150, Math.round(e.scale * f)));
  }
  return out;
}

// Blending options: everything in the Blending Options pane that is not the
// layer's own blend mode, opacity or fill.
export const defaultBlendOpts = () => ({
  channels: { r: true, g: true, b: true },
  knockout: 'none', // none | shallow | deep
  interiorAsGroup: false,
  clippedAsGroup: true,
  transparencyShapes: true,
  maskHidesEffects: false,
  vmaskHidesEffects: false,
  blendIf: {
    gray: { src: [0, 0, 255, 255], dst: [0, 0, 255, 255] },
    r: { src: [0, 0, 255, 255], dst: [0, 0, 255, 255] },
    g: { src: [0, 0, 255, 255], dst: [0, 0, 255, 255] },
    b: { src: [0, 0, 255, 255], dst: [0, 0, 255, 255] },
  },
});
export function normalizeBlendOpts(o) {
  const d = defaultBlendOpts();
  if (!o) return d;
  const out = { ...d, ...JSON.parse(JSON.stringify(o)) };
  out.channels = { ...d.channels, ...(o.channels || {}) };
  out.blendIf = { ...d.blendIf };
  for (const k of ['gray', 'r', 'g', 'b']) if (o.blendIf?.[k]) out.blendIf[k] = { src: [...(o.blendIf[k].src || d.blendIf[k].src)], dst: [...(o.blendIf[k].dst || d.blendIf[k].dst)] };
  return out;
}
const isDefaultRange = (r) => r[0] === 0 && r[1] === 0 && r[2] === 255 && r[3] === 255;
export const blendIfActive = (o) => !!o && ['gray', 'r', 'g', 'b'].some((k) => o.blendIf?.[k] && (!isDefaultRange(o.blendIf[k].src) || !isDefaultRange(o.blendIf[k].dst)));
export const channelsRestricted = (o) => !!o && (o.channels?.r === false || o.channels?.g === false || o.channels?.b === false);
// null when every option is at its default, so layers without changes stay small.
export function compactBlendOpts(o) {
  if (!o) return null;
  const d = defaultBlendOpts();
  const same = o.knockout === d.knockout && o.interiorAsGroup === d.interiorAsGroup && o.clippedAsGroup === d.clippedAsGroup && o.transparencyShapes === d.transparencyShapes
    && o.maskHidesEffects === d.maskHidesEffects && o.vmaskHidesEffects === d.vmaskHidesEffects && !channelsRestricted(o) && !blendIfActive(o);
  return same ? null : o;
}

// ---------------------------------------------------------------- small helpers

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export function hexRgb(hex) {
  let h = String(hex || '#000000').replace('#', '');
  if (h.length === 3) h = h.split('').map((c) => c + c).join('');
  const n = parseInt(h.slice(0, 6), 16) || 0;
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
export const makeImage = (w, h) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h });

// Deterministic per-pixel noise in [0,1).
function hash(i, seed) {
  let x = (i ^ (seed * 0x9e3779b1)) >>> 0;
  x = Math.imul(x ^ (x >>> 16), 0x85ebca6b) >>> 0;
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35) >>> 0;
  return ((x ^ (x >>> 16)) >>> 0) / 4294967296;
}

export function alphaOf(img) {
  const n = img.width * img.height, a = new Float32Array(n), d = img.data;
  for (let i = 0, j = 3; i < n; i++, j += 4) a[i] = d[j] / 255;
  return a;
}

// ---------------------------------------------------------------- contours

// Contour → Float32Array(256) of outputs 0..1. Points are [x, y] in 0..255.
// Smooth points follow a natural cubic spline; points listed in `corners`
// (indices into the sorted points) break the spline into pieces, which is how
// Photoshop's contour editor treats a "Corner" point.
export function contourLUT(contour, antialias = false) {
  const lut = new Float32Array(256);
  const raw = (contour?.points?.length ? contour.points : [[0, 0], [255, 255]]).map((p, i) => ({ x: clamp(+p[0], 0, 255), y: clamp(+p[1], 0, 255), c: !!contour?.corners?.includes(i) }));
  const pts = raw.sort((a, b) => a.x - b.x).filter((p, i, a) => i === 0 || p.x - a[i - 1].x > 1e-6);
  if (pts.length === 1) { lut.fill(pts[0].y / 255); return lut; }
  // split into runs at corner points
  const runs = [];
  let cur = [pts[0]];
  for (let i = 1; i < pts.length; i++) {
    cur.push(pts[i]);
    if (pts[i].c && i < pts.length - 1) { runs.push(cur); cur = [pts[i]]; }
  }
  runs.push(cur);
  for (const run of runs) {
    const y2 = splineSecond(run);
    const x0 = Math.ceil(run[0].x), x1 = Math.floor(run[run.length - 1].x);
    for (let x = x0; x <= x1; x++) lut[x] = clamp01(splineAt(run, y2, x) / 255);
  }
  for (let x = 0; x < Math.ceil(pts[0].x); x++) lut[x] = pts[0].y / 255;
  for (let x = Math.floor(pts[pts.length - 1].x) + 1; x < 256; x++) lut[x] = pts[pts.length - 1].y / 255;
  if (antialias) {
    const s = Float32Array.from(lut);
    for (let x = 1; x < 255; x++) lut[x] = (s[x - 1] + 2 * s[x] + s[x + 1]) / 4;
  }
  return lut;
}
function splineSecond(p) {
  const n = p.length, y2 = new Float64Array(n), u = new Float64Array(n);
  for (let i = 1; i < n - 1; i++) {
    const sig = (p[i].x - p[i - 1].x) / (p[i + 1].x - p[i - 1].x), q = sig * y2[i - 1] + 2;
    y2[i] = (sig - 1) / q;
    const d = (p[i + 1].y - p[i].y) / (p[i + 1].x - p[i].x) - (p[i].y - p[i - 1].y) / (p[i].x - p[i - 1].x);
    u[i] = ((6 * d) / (p[i + 1].x - p[i - 1].x) - sig * u[i - 1]) / q;
  }
  for (let k = n - 2; k >= 0; k--) y2[k] = y2[k] * y2[k + 1] + u[k];
  return y2;
}
function splineAt(p, y2, x) {
  let k = 0;
  while (k < p.length - 2 && x > p[k + 1].x) k++;
  const h = p[k + 1].x - p[k].x;
  if (h <= 0) return p[k].y;
  const a = (p[k + 1].x - x) / h, b = (x - p[k].x) / h;
  return a * p[k].y + b * p[k + 1].y + ((a * a * a - a) * y2[k] + (b * b * b - b) * y2[k + 1]) * (h * h) / 6;
}
export function isLinearContour(c) {
  const p = c?.points;
  return !p || (p.length === 2 && p[0][0] === 0 && p[0][1] === 0 && p[1][0] === 255 && p[1][1] === 255);
}
// Apply a contour LUT to a mask in place. `range` (0..100, Photoshop's Range
// slider) picks the part of the falloff the contour covers; 50 is neutral.
export function applyContour(mask, lut, range = 50) {
  const r = clamp(range, 1, 100) / 100;
  for (let i = 0; i < mask.length; i++) {
    let t = mask[i];
    if (r !== 0.5) t = clamp01(1 - (1 - t) / (2 * r));
    const f = t * 255, k = f | 0, fr = f - k;
    mask[i] = k >= 255 ? lut[255] : lut[k] + (lut[k + 1] - lut[k]) * fr;
  }
  return mask;
}

// ---------------------------------------------------------------- distance and blur

const INF = 1e20;
function edt1d(f, n, d, v, z) {
  let k = 0;
  v[0] = 0; z[0] = -INF; z[1] = INF;
  for (let q = 1; q < n; q++) {
    let s = ((f[q] + q * q) - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
    while (s <= z[k]) { k--; s = ((f[q] + q * q) - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]); }
    k++; v[k] = q; z[k] = s; z[k + 1] = INF;
  }
  k = 0;
  for (let q = 0; q < n; q++) {
    while (z[k + 1] < q) k++;
    d[q] = (q - v[k]) * (q - v[k]) + f[v[k]];
  }
}
// Squared Euclidean distance to the nearest pixel where feature[i] is true
// (Felzenszwalb and Huttenlocher's linear-time transform).
export function squaredDistance(feature, w, h) {
  const out = new Float64Array(w * h), m = Math.max(w, h);
  const f = new Float64Array(m), d = new Float64Array(m), v = new Int32Array(m), z = new Float64Array(m + 1);
  for (let i = 0; i < w * h; i++) out[i] = feature[i] ? 0 : INF;
  for (let x = 0; x < w; x++) {
    for (let y = 0; y < h; y++) f[y] = out[y * w + x];
    edt1d(f, h, d, v, z);
    for (let y = 0; y < h; y++) out[y * w + x] = d[y];
  }
  for (let y = 0; y < h; y++) {
    const o = y * w;
    for (let x = 0; x < w; x++) f[x] = out[o + x];
    edt1d(f, w, d, v, z);
    for (let x = 0; x < w; x++) out[o + x] = d[x];
  }
  return out;
}
// Signed distance to the shape's edge (alpha = 0.5), negative inside, in
// pixels. Partly covered edge pixels use their coverage for sub-pixel accuracy.
export function signedDistance(alpha, w, h) {
  const n = w * h, inside = new Uint8Array(n), outside = new Uint8Array(n);
  for (let i = 0; i < n; i++) { if (alpha[i] >= 0.5) inside[i] = 1; else outside[i] = 1; }
  const dOut = squaredDistance(inside, w, h), dIn = squaredDistance(outside, w, h);
  const s = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const a = alpha[i];
    if (a > 0 && a < 1) s[i] = 0.5 - a;
    else if (inside[i]) s[i] = dIn[i] >= INF ? -1e6 : 0.5 - Math.sqrt(dIn[i]);
    else s[i] = dOut[i] >= INF ? 1e6 : Math.sqrt(dOut[i]) - 0.5;
  }
  return s;
}

// Box blur with a fractional radius, three passes ≈ Gaussian. Returns a new array.
function boxPass(src, dst, w, h, r, horizontal) {
  const ri = Math.floor(r), fr = r - ri, norm = 1 / (2 * r + 1);
  const len = horizontal ? w : h, lines = horizontal ? h : w;
  const step = horizontal ? 1 : w;
  for (let l = 0; l < lines; l++) {
    const base = horizontal ? l * w : l;
    const at = (i) => src[base + clamp(i, 0, len - 1) * step];
    let acc = 0;
    for (let i = -ri; i <= ri; i++) acc += at(i);
    for (let i = 0; i < len; i++) {
      const edge = fr ? (at(i - ri - 1) + at(i + ri + 1)) * fr : 0;
      dst[base + i * step] = (acc + edge) * norm;
      acc += at(i + ri + 1) - at(i - ri);
    }
  }
}
export function blur(src, w, h, radius) {
  if (radius < 0.25) return Float32Array.from(src);
  const r = radius / Math.sqrt(3); // three passes of radius r have about the same reach as `radius`
  let a = Float32Array.from(src), b = new Float32Array(src.length);
  for (let p = 0; p < 3; p++) { boxPass(a, b, w, h, r, true); boxPass(b, a, w, h, r, false); }
  return a;
}
// Shift a mask by (dx, dy) with bilinear sampling; outside reads `fill`.
export function shift(src, w, h, dx, dy, fill = 0) {
  if (!dx && !dy) return Float32Array.from(src);
  const out = new Float32Array(w * h);
  const ix = Math.floor(dx), iy = Math.floor(dy), fx = dx - ix, fy = dy - iy;
  const at = (x, y) => (x < 0 || y < 0 || x >= w || y >= h ? fill : src[y * w + x]);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const sx = x - ix, sy = y - iy;
    const a = at(sx, sy), b = at(sx - 1, sy), c = at(sx, sy - 1), d = at(sx - 1, sy - 1);
    out[y * w + x] = a * (1 - fx) * (1 - fy) + b * fx * (1 - fy) + c * (1 - fx) * fy + d * fx * fy;
  }
  return out;
}
// Coverage of the shape grown by `px` (negative shrinks), from a signed distance.
export function grown(sdf, px) {
  const out = new Float32Array(sdf.length);
  for (let i = 0; i < sdf.length; i++) out[i] = clamp01(0.5 - (sdf[i] - px));
  return out;
}
function addNoise(mask, amount, seed) {
  if (!amount) return mask;
  const k = amount / 100;
  for (let i = 0; i < mask.length; i++) if (mask[i] > 0) mask[i] *= 1 - k * hash(i, seed);
  return mask;
}
const light = (angleDeg, altDeg) => {
  const a = angleDeg * Math.PI / 180, e = altDeg * Math.PI / 180;
  return [Math.cos(a) * Math.cos(e), -Math.sin(a) * Math.cos(e), Math.sin(e)];
};
const offsetOf = (angleDeg, distance) => {
  const a = angleDeg * Math.PI / 180;
  return [-Math.cos(a) * distance, Math.sin(a) * distance];
};

// ---------------------------------------------------------------- effect masks

// Shape: { alpha, sdf, w, h }. Every function returns a Float32Array mask.

// Drop shadow: spread hardens part of the size, the rest is blurred; the
// contour shapes the falloff; the result is offset away from the light.
export function dropShadowMask(S, e, angle) {
  const { w, h } = S;
  const hard = e.size * clamp(e.spread, 0, 100) / 100;
  let m = blur(grown(S.sdf, hard), w, h, Math.max(0, e.size - hard));
  if (!isLinearContour(e.contour)) applyContour(m, contourLUT(e.contour, e.antialias));
  const [dx, dy] = offsetOf(angle, e.distance);
  m = shift(m, w, h, dx, dy, 0);
  addNoise(m, e.noise, 7);
  if (e.knocksOut !== false) for (let i = 0; i < m.length; i++) m[i] *= 1 - S.alpha[i];
  return m;
}
export function innerShadowMask(S, e, angle) {
  const { w, h } = S;
  const n = w * h, inv = new Float32Array(n);
  for (let i = 0; i < n; i++) inv[i] = 1 - S.alpha[i];
  const [dx, dy] = offsetOf(angle, e.distance);
  let m = shift(inv, w, h, dx, dy, 1);
  const hard = e.size * clamp(e.choke, 0, 100) / 100;
  if (hard > 0) m = grown(signedDistance(m, w, h), hard);
  m = blur(m, w, h, Math.max(0, e.size - hard));
  if (!isLinearContour(e.contour)) applyContour(m, contourLUT(e.contour, e.antialias));
  addNoise(m, e.noise, 11);
  for (let i = 0; i < n; i++) m[i] *= S.alpha[i];
  return m;
}
export function outerGlowMask(S, e) {
  const { w, h } = S;
  const hard = e.size * clamp(e.spread, 0, 100) / 100, soft = Math.max(0.0001, e.size - hard);
  let m;
  if (e.technique === 'precise') {
    m = new Float32Array(w * h);
    for (let i = 0; i < m.length; i++) m[i] = clamp01(1 - (S.sdf[i] - hard) / soft);
  } else m = blur(grown(S.sdf, hard), w, h, soft);
  applyContour(m, contourLUT(e.contour, e.antialias), e.range);
  addNoise(m, e.noise, 13);
  for (let i = 0; i < m.length; i++) m[i] *= 1 - S.alpha[i];
  return m;
}
export function innerGlowMask(S, e) {
  const { w, h } = S, n = w * h;
  const hard = e.size * clamp(e.choke, 0, 100) / 100, soft = Math.max(0.0001, e.size - hard);
  let m;
  if (e.technique === 'precise') {
    m = new Float32Array(n);
    for (let i = 0; i < n; i++) m[i] = clamp01(1 - (-S.sdf[i] - hard) / soft);
  } else {
    const inv = new Float32Array(n);
    for (let i = 0; i < n; i++) inv[i] = clamp01(0.5 - (-S.sdf[i] - hard));
    m = blur(inv, w, h, soft);
  }
  if (e.source === 'center') for (let i = 0; i < n; i++) m[i] = 1 - m[i];
  applyContour(m, contourLUT(e.contour, e.antialias), e.range);
  addNoise(m, e.noise, 17);
  for (let i = 0; i < n; i++) m[i] *= S.alpha[i];
  return m;
}
// Satin: two copies of the shape, offset both ways along the angle and
// blurred, are differenced; the contour shapes the bands.
export function satinMask(S, e) {
  const { w, h } = S, n = w * h;
  const [dx, dy] = offsetOf(e.angle, e.distance);
  const base = blur(S.alpha, w, h, e.size);
  const a = shift(base, w, h, dx, dy, 0), b = shift(base, w, h, -dx, -dy, 0);
  const m = new Float32Array(n);
  for (let i = 0; i < n; i++) m[i] = Math.abs(a[i] - b[i]);
  applyContour(m, contourLUT(e.contour, e.antialias));
  for (let i = 0; i < n; i++) m[i] = (e.invert ? 1 - m[i] : m[i]) * S.alpha[i];
  return m;
}
export function strokeMask(S, e) {
  const n = S.w * S.h, m = new Float32Array(n), s = Math.max(0, e.size);
  for (let i = 0; i < n; i++) {
    const d = S.sdf[i], a = S.alpha[i];
    if (e.position === 'inside') m[i] = clamp01(s + 0.5 + d) * a;
    else if (e.position === 'center') m[i] = clamp01(s / 2 + 0.5 - Math.abs(d));
    else m[i] = clamp01(s + 0.5 - d) * (1 - a);
  }
  return m;
}

// Bevel & Emboss → { highlight, shadow } masks.
// A height field is built from the distance to the edge (the shape of the
// field depends on Style and Technique), optionally reshaped by the Contour
// and roughened by the Texture, then lit from angle/altitude. The Gloss
// Contour remaps the lighting, Soften blurs the result.
export function bevelMasks(S, e, angle, altitude, opts = {}) {
  const { w, h } = S, n = w * h, size = Math.max(1, e.size);
  let t = new Float32Array(n), region = new Float32Array(n);
  const sdf = S.sdf;
  const style = e.style;
  let strokeSdf = null;
  if (style === 'strokeEmboss') {
    if (!opts.stroke) return { highlight: new Float32Array(n), shadow: new Float32Array(n) };
    strokeSdf = signedDistance(opts.stroke, w, h);
  }
  for (let i = 0; i < n; i++) {
    const d = sdf[i];
    let v, r;
    if (style === 'outerBevel') { v = d <= 0 ? 1 : 1 - d / size; r = 1 - S.alpha[i]; }
    else if (style === 'emboss') { v = 0.5 - d / size; r = 1; }
    else if (style === 'pillowEmboss') { v = Math.abs(d) / size; r = 1; }
    else if (style === 'strokeEmboss') { v = -strokeSdf[i] / size; r = opts.stroke[i]; }
    else { v = -d / size; r = S.alpha[i]; }
    t[i] = clamp01(v);
    region[i] = r;
  }
  if (e.technique === 'smooth') {
    for (let i = 0; i < n; i++) { const x = t[i]; t[i] = x * x * (3 - 2 * x); }
    t = blur(t, w, h, Math.max(0.5, size / 4));
  } else if (e.technique === 'chiselSoft') t = blur(t, w, h, 1);
  if (e.contourEnabled && !isLinearContour(e.contour)) applyContour(t, contourLUT(e.contour, e.contourAntialias), e.contourRange);
  const depth = (e.depth / 100) * (e.direction === 'down' ? -1 : 1);
  if (e.textureEnabled && opts.texture) {
    const tex = opts.texture, k = (e.textureDepth / 100) * (e.textureInvert ? -1 : 1) * 0.15;
    for (let i = 0; i < n; i++) if (region[i] > 0) t[i] += (tex[i] - 0.5) * k;
  }
  const [lx, ly, lz] = light(angle, altitude);
  const scale = depth * size;
  const glossLut = isLinearContour(e.gloss) ? null : contourLUT(e.gloss, e.glossAntialias);
  const flat = lz;
  const toU = (s) => {
    let u = (s + 1) / 2;
    if (glossLut) { const f = clamp01(u) * 255, k = f | 0; u = k >= 255 ? glossLut[255] : glossLut[k] + (glossLut[k + 1] - glossLut[k]) * (f - k); }
    return u;
  };
  const flatU = toU(flat);
  let hi = new Float32Array(n), sh = new Float32Array(n);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x;
    if (region[i] <= 0) continue;
    const gx = (t[y * w + Math.min(w - 1, x + 1)] - t[y * w + Math.max(0, x - 1)]) / 2;
    const gy = (t[Math.min(h - 1, y + 1) * w + x] - t[Math.max(0, y - 1) * w + x]) / 2;
    const nx = -gx * scale, ny = -gy * scale, len = Math.sqrt(nx * nx + ny * ny + 1);
    const s = (nx * lx + ny * ly + lz) / len;
    const u = toU(s);
    if (u > flatU) hi[i] = clamp01((u - flatU) / Math.max(1e-6, 1 - flatU)) * region[i];
    else sh[i] = clamp01((flatU - u) / Math.max(1e-6, flatU)) * region[i];
  }
  if (e.soften > 0) { hi = blur(hi, w, h, e.soften); sh = blur(sh, w, h, e.soften); }
  return { highlight: hi, shadow: sh };
}

// ---------------------------------------------------------------- fills

// Colour lookup table (256 × RGBA) from gradient stops [{pos, color, alpha}].
export function stopsLUT(stops, reverse = false) {
  const s = [...(stops || [])].sort((a, b) => a.pos - b.pos).map((x) => ({ pos: x.pos, c: hexRgb(x.color), a: x.alpha ?? 1 }));
  if (!s.length) s.push({ pos: 0, c: [0, 0, 0], a: 1 }, { pos: 1, c: [255, 255, 255], a: 1 });
  const lut = new Uint8ClampedArray(1024);
  for (let i = 0; i < 256; i++) {
    let t = i / 255;
    if (reverse) t = 1 - t;
    let A = s[0], B = s[s.length - 1], q = 0;
    if (t <= s[0].pos) B = A;
    else if (t >= B.pos) A = B;
    else {
      let k = 0;
      while (k < s.length - 1 && s[k + 1].pos < t) k++;
      A = s[k]; B = s[k + 1];
      q = B.pos > A.pos ? (t - A.pos) / (B.pos - A.pos) : 0;
    }
    lut[i * 4] = A.c[0] + (B.c[0] - A.c[0]) * q;
    lut[i * 4 + 1] = A.c[1] + (B.c[1] - A.c[1]) * q;
    lut[i * 4 + 2] = A.c[2] + (B.c[2] - A.c[2]) * q;
    lut[i * 4 + 3] = (A.a + (B.a - A.a) * q) * 255;
  }
  return lut;
}

// Gradient over a region. `frame` is the rectangle the gradient is fitted to
// (the layer bounds when Align with Layer is on, else the document) in
// region coordinates.
export function gradientImage(w, h, g, frame) {
  const out = makeImage(w, h), d = out.data;
  const lut = stopsLUT(g.stops, g.reverse);
  const a = (g.angle ?? 90) * Math.PI / 180, ca = Math.cos(a), sa = -Math.sin(a);
  const cx = frame.x + frame.w / 2 + (g.offsetX || 0) / 100 * frame.w, cy = frame.y + frame.h / 2 + (g.offsetY || 0) / 100 * frame.h;
  const sc = Math.max(0.01, (g.scale ?? 100) / 100);
  const half = (Math.abs(ca) * frame.w + Math.abs(sa) * frame.h) / 2 * sc || 1;
  const radius = Math.sqrt(frame.w * frame.w + frame.h * frame.h) / 2 * sc || 1;
  const type = g.type || 'linear';
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const px = x + 0.5 - cx, py = y + 0.5 - cy;
    const u = (px * ca + py * sa), v = (-px * sa + py * ca);
    let t;
    if (type === 'radial') t = Math.sqrt(px * px + py * py) / radius;
    else if (type === 'angle') { let q = Math.atan2(-py, px) - a; q = ((q % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI); t = q / (2 * Math.PI); }
    else if (type === 'reflected') t = Math.abs(u) / half;
    else if (type === 'diamond') t = (Math.abs(u) + Math.abs(v)) / radius;
    else t = (u / half + 1) / 2;
    let k = clamp01(t) * 255;
    if (g.dither) k += (hash(y * w + x, 3) - 0.5);
    k = clamp(Math.round(k), 0, 255) * 4;
    const o = (y * w + x) * 4;
    d[o] = lut[k]; d[o + 1] = lut[k + 1]; d[o + 2] = lut[k + 2]; d[o + 3] = lut[k + 3];
  }
  return out;
}

// Tile a pattern over a region. (ox, oy) is the document position of the
// region's top-left pixel; (px, py) is the pattern origin in document
// coordinates (the layer's corner when linked, else the document origin).
export function patternImage(w, h, pat, scalePct, ox, oy, px = 0, py = 0) {
  const out = makeImage(w, h), d = out.data, s = pat.data, pw = pat.width, ph = pat.height;
  const sc = Math.max(0.01, scalePct / 100);
  for (let y = 0; y < h; y++) {
    const fy = ((y + oy - py + 0.5) / sc - 0.5);
    const y0 = Math.floor(fy), ty = fy - y0;
    const r0 = (((y0 % ph) + ph) % ph) * pw, r1 = ((((y0 + 1) % ph) + ph) % ph) * pw;
    for (let x = 0; x < w; x++) {
      const fx = ((x + ox - px + 0.5) / sc - 0.5);
      const x0 = Math.floor(fx), tx = fx - x0;
      const c0 = ((x0 % pw) + pw) % pw, c1 = (((x0 + 1) % pw) + pw) % pw;
      const o = (y * w + x) * 4;
      for (let c = 0; c < 4; c++) {
        const a = s[(r0 + c0) * 4 + c], b = s[(r0 + c1) * 4 + c], e = s[(r1 + c0) * 4 + c], f = s[(r1 + c1) * 4 + c];
        d[o + c] = (a * (1 - tx) + b * tx) * (1 - ty) + (e * (1 - tx) + f * tx) * ty;
      }
    }
  }
  return out;
}
const lumOf = (img) => {
  const n = img.width * img.height, m = new Float32Array(n), d = img.data;
  for (let i = 0, j = 0; i < n; i++, j += 4) m[i] = (0.3 * d[j] + 0.59 * d[j + 1] + 0.11 * d[j + 2]) / 255;
  return m;
};

// Turn a mask into an RGBA layer with a flat colour.
export function colorLayer(mask, w, h, hex) {
  const out = makeImage(w, h), d = out.data, [r, g, b] = hexRgb(hex);
  for (let i = 0, j = 0; i < mask.length; i++, j += 4) { d[j] = r; d[j + 1] = g; d[j + 2] = b; d[j + 3] = mask[i] * 255; }
  return out;
}
// Mask × image alpha (overlays: the fill is clipped to the shape).
function clipImage(img, mask) {
  const d = img.data;
  for (let i = 0, j = 3; i < mask.length; i++, j += 4) d[j] = d[j] * mask[i];
  return img;
}
// Glow coloured by a gradient: the glow amount picks the gradient colour.
function gradientGlow(mask, w, h, grad, jitter, seed) {
  const lut = stopsLUT(grad.stops, !grad.reverse);
  const out = makeImage(w, h), d = out.data, jit = (jitter || 0) / 100;
  for (let i = 0, j = 0; i < mask.length; i++, j += 4) {
    let t = mask[i];
    if (jit) t = clamp01(t + (hash(i, seed) - 0.5) * jit);
    const k = Math.round(t * 255) * 4;
    d[j] = lut[k]; d[j + 1] = lut[k + 1]; d[j + 2] = lut[k + 2]; d[j + 3] = lut[k + 3] * (mask[i] > 0 ? 1 : 0);
  }
  return out;
}

// ---------------------------------------------------------------- blend if

// Weight 0..1 for value v (0..255) against a split range [b0, b1, w0, w1].
export function rangeWeight(v, r) {
  const [b0, b1, w0, w1] = r;
  if (v < b0) return 0;
  if (v < b1) return (v - b0) / Math.max(1e-6, b1 - b0);
  if (v <= w0) return 1;
  if (v < w1) return (w1 - v) / Math.max(1e-6, w1 - w0);
  return 0;
}
// Per-pixel opacity for Blend If. src is the layer, dst what is beneath it.
export function blendIfWeights(src, dst, blendIf) {
  const n = src.width * src.height, wts = new Float32Array(n).fill(1);
  const s = src.data, d = dst.data;
  const chans = [['gray', -1], ['r', 0], ['g', 1], ['b', 2]];
  for (const [k, c] of chans) {
    const R = blendIf[k];
    if (!R) continue;
    const sDef = isDefaultRange(R.src), dDef = isDefaultRange(R.dst);
    if (sDef && dDef) continue;
    for (let i = 0, j = 0; i < n; i++, j += 4) {
      if (!wts[i]) continue;
      const sv = c < 0 ? 0.3 * s[j] + 0.59 * s[j + 1] + 0.11 * s[j + 2] : s[j + c];
      const dv = c < 0 ? 0.3 * d[j] + 0.59 * d[j + 1] + 0.11 * d[j + 2] : d[j + c];
      if (!sDef) wts[i] *= rangeWeight(sv, R.src);
      if (!dDef && d[j + 3] > 0) wts[i] *= rangeWeight(dv, R.dst);
    }
  }
  return wts;
}

// ---------------------------------------------------------------- whole style

// Compute the effect layers for one layer.
//   img      the layer's pixels for the region (masks already applied)
//   fx       normalised effects
//   ctx      { globalLight, ox, oy (region origin in document), layerRect
//              (layer bounds in region coords), docRect (document in region
//              coords), transparencyShapes, patterns: (id) => pattern|null }
// Returns { below: [...], interior: [...], above: [...], missing: [names] }.
// Each entry is { kind, image, blend, opacity (0..1) }, listed bottom to top.
export function computeLayerEffects(img, fx, ctx = {}) {
  const w = img.width, h = img.height;
  const res = { below: [], interior: [], above: [], missing: [] };
  if (!effectsActive(fx)) return res;
  const alpha = alphaOf(img);
  const S = { alpha, sdf: signedDistance(alpha, w, h), w, h };
  const gl = ctx.globalLight || DEFAULT_GLOBAL_LIGHT();
  const angleOf = (e) => (e.useGlobalLight ? gl.angle : e.angle);
  const clipMask = ctx.transparencyShapes === false ? new Float32Array(w * h).fill(1) : alpha;
  const layerRect = ctx.layerRect || { x: 0, y: 0, w, h };
  const docRect = ctx.docRect || { x: 0, y: 0, w, h };
  const findPat = (p) => {
    const got = (p && (ctx.patterns ? ctx.patterns(p.id) : getPattern(p.id))) || null;
    if (!got && p) res.missing.push(p.name || p.id);
    return got || getPattern('strata-missing');
  };
  const push = (where, kind, image, blend, opacity) => res[where].push({ kind, image, blend: blend || 'normal', opacity: clamp01(opacity / 100) });
  const on = (k) => effectList(fx, k).filter((e) => e.enabled).reverse(); // bottom instance first

  for (const e of on('dropShadow')) push('below', 'dropShadow', colorLayer(dropShadowMask(S, e, angleOf(e)), w, h, e.color), e.blend, e.opacity);
  if (fx.outerGlow?.enabled) {
    const e = fx.outerGlow, m = outerGlowMask(S, e);
    push('below', 'outerGlow', e.fill === 'gradient' ? gradientGlow(m, w, h, e.gradient, e.jitter, 19) : colorLayer(m, w, h, e.color), e.blend, e.opacity);
  }
  if (fx.patternOverlay?.enabled) {
    const e = fx.patternOverlay, pat = findPat(e.pattern);
    const px = (e.link ? layerRect.x : docRect.x) + ctx.ox + (e.phaseX || 0), py = (e.link ? layerRect.y : docRect.y) + ctx.oy + (e.phaseY || 0);
    push('interior', 'patternOverlay', clipImage(patternImage(w, h, pat, e.scale, ctx.ox || 0, ctx.oy || 0, px, py), clipMask), e.blend, e.opacity);
  }
  for (const e of on('gradientOverlay')) push('interior', 'gradientOverlay', clipImage(gradientImage(w, h, e, e.align ? layerRect : docRect), clipMask), e.blend, e.opacity);
  for (const e of on('colorOverlay')) push('interior', 'colorOverlay', colorLayer(clipMask, w, h, e.color), e.blend, e.opacity);
  if (fx.satin?.enabled) { const e = fx.satin; push('interior', 'satin', colorLayer(satinMask(S, e), w, h, e.color), e.blend, e.opacity); }
  if (fx.innerGlow?.enabled) {
    const e = fx.innerGlow, m = innerGlowMask(S, e);
    push('interior', 'innerGlow', e.fill === 'gradient' ? gradientGlow(m, w, h, e.gradient, e.jitter, 23) : colorLayer(m, w, h, e.color), e.blend, e.opacity);
  }
  for (const e of on('innerShadow')) push('above', 'innerShadow', colorLayer(innerShadowMask(S, e, angleOf(e)), w, h, e.color), e.blend, e.opacity);
  let strokeUnion = null;
  for (const e of on('stroke')) {
    const m = strokeMask(S, e);
    if (!strokeUnion) strokeUnion = Float32Array.from(m); else for (let i = 0; i < m.length; i++) strokeUnion[i] = Math.max(strokeUnion[i], m[i]);
    let image;
    if (e.fill === 'gradient') image = clipImage(gradientImage(w, h, e.gradient, e.gradient.align !== false ? layerRect : docRect), m);
    else if (e.fill === 'pattern') {
      const pat = findPat(e.pattern);
      const px = (e.patternLink ? layerRect.x : docRect.x) + ctx.ox, py = (e.patternLink ? layerRect.y : docRect.y) + ctx.oy;
      image = clipImage(patternImage(w, h, pat, e.patternScale, ctx.ox || 0, ctx.oy || 0, px, py), m);
    } else image = colorLayer(m, w, h, e.color);
    push('above', 'stroke', image, e.blend, e.opacity);
  }
  if (fx.bevel?.enabled) {
    const e = fx.bevel;
    const ang = e.useGlobalLight ? gl.angle : e.angle, alt = e.useGlobalLight ? gl.altitude : e.altitude;
    let texture = null;
    if (e.textureEnabled) {
      const pat = findPat(e.texture);
      const px = (e.textureLink ? layerRect.x : docRect.x) + ctx.ox, py = (e.textureLink ? layerRect.y : docRect.y) + ctx.oy;
      texture = lumOf(patternImage(w, h, pat, e.textureScale, ctx.ox || 0, ctx.oy || 0, px, py));
    }
    const { highlight, shadow } = bevelMasks(S, e, ang, alt, { texture, stroke: strokeUnion });
    push('above', 'bevelShadow', colorLayer(shadow, w, h, e.shadowColor), e.shadowBlend, e.shadowOpacity);
    push('above', 'bevelHighlight', colorLayer(highlight, w, h, e.highlightColor), e.highlightBlend, e.highlightOpacity);
  }
  return res;
}

export { CONTOUR_PRESETS };
