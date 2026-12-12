// Pixel maths for the Background Eraser, Color Replacement, Art History Brush and Pattern Stamp tools.
//
// Pure ES module: no DOM, no canvas. Runs in Node and in Web Workers.
// Images are { data: Uint8ClampedArray (RGBA, non-premultiplied), width, height }.
//
// Exports:
//   colorMatchWeights(img, sample, opts)         -> Float32Array(w*h) of 0..1 match weights
//   backgroundErase(img, weights, sample)        -> modifies img: removes the sampled colour
//   replaceColor(img, weights, color, mode)      -> modifies img: Hue / Saturation / Color / Luminosity
//   blendNonSeparable(base, src, mode)           -> [r, g, b] (W3C non-separable blend modes)
//   ART_HISTORY_STYLES, artHistoryStrokes(src, opts) -> stroke list for the Art History Brush
//   PATTERN_PRESETS, makePattern(id)             -> original procedural patterns for the Pattern Stamp

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

function rng(seed) {
  let s = (seed >>> 0) || 0x9e3779b9;
  return () => {
    s ^= s << 13;
    s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5;
    s >>>= 0;
    return s / 4294967296;
  };
}

// ---------------------------------------------------------------- colour matching

/**
 * Weights (0..1) of how strongly each pixel matches `sample` ([r, g, b]).
 * opts:
 *   tolerance  0..1 (Photoshop's Tolerance as a fraction)
 *   limits     'discontiguous' | 'contiguous' | 'findEdges'
 *   cx, cy     hot spot (start of the contiguous fill), in image coordinates
 *   tip        Float32Array or Uint8Array(w*h) brush coverage; pixels with 0 coverage are skipped
 *   protect    [r, g, b] colour that must not change (Protect Foreground Color), or null
 *   antiAlias  soft edge at the tolerance boundary (default true)
 * The colour distance is the largest per-channel difference, as a fraction of 255.
 */
export function colorMatchWeights(img, sample, opts = {}) {
  const W = img.width;
  const H = img.height;
  const d = img.data;
  const n = W * H;
  const tol = clamp(opts.tolerance ?? 0.5, 0, 1);
  const limits = opts.limits || 'contiguous';
  const tip = opts.tip || null;
  const protect = opts.protect || null;
  const soft = opts.antiAlias !== false && limits !== 'findEdges';
  const raw = new Float32Array(n);
  const band = Math.max(0.02, tol * 0.25);
  for (let i = 0; i < n; i++) {
    if (tip && !tip[i]) continue;
    if (d[i * 4 + 3] === 0) continue;
    const r = d[i * 4];
    const g = d[i * 4 + 1];
    const b = d[i * 4 + 2];
    if (protect) {
      const pd = Math.max(Math.abs(r - protect[0]), Math.abs(g - protect[1]), Math.abs(b - protect[2])) / 255;
      if (pd <= Math.max(0.04, tol * 0.5)) continue;
    }
    const dist = Math.max(Math.abs(r - sample[0]), Math.abs(g - sample[1]), Math.abs(b - sample[2])) / 255;
    if (dist > tol) continue;
    raw[i] = soft ? clamp((tol - dist) / band, 0, 1) : 1;
    if (raw[i] === 0 && tol === 0 && dist === 0) raw[i] = 1;
  }
  if (limits === 'discontiguous') return raw;
  // contiguous: keep only what connects to the hot spot (4-connected)
  const out = new Float32Array(n);
  let sx = Math.round(opts.cx ?? W / 2);
  let sy = Math.round(opts.cy ?? H / 2);
  sx = clamp(sx, 0, W - 1);
  sy = clamp(sy, 0, H - 1);
  let seed = sy * W + sx;
  if (!raw[seed]) {
    // start from the nearest matching pixel within 2 px, if any
    seed = -1;
    for (let r = 1; r <= 2 && seed < 0; r++) {
      for (let yy = sy - r; yy <= sy + r && seed < 0; yy++) {
        for (let xx = sx - r; xx <= sx + r; xx++) {
          if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue;
          if (raw[yy * W + xx]) {
            seed = yy * W + xx;
            break;
          }
        }
      }
    }
    if (seed < 0) return out;
  }
  // Find Edges: also stop at strong colour edges, so the result follows edges more sharply
  let edgeStop = null;
  if (limits === 'findEdges') {
    edgeStop = new Uint8Array(n);
    const thr = Math.max(24, tol * 255 * 0.6);
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const i = y * W + x;
        if (!raw[i]) continue;
        let m = 0;
        if (x < W - 1) m = Math.max(m, Math.abs(d[i * 4] - d[i * 4 + 4]) + Math.abs(d[i * 4 + 1] - d[i * 4 + 5]) + Math.abs(d[i * 4 + 2] - d[i * 4 + 6]));
        if (y < H - 1) {
          const j = (i + W) * 4;
          m = Math.max(m, Math.abs(d[i * 4] - d[j]) + Math.abs(d[i * 4 + 1] - d[j + 1]) + Math.abs(d[i * 4 + 2] - d[j + 2]));
        }
        if (m > thr * 3) edgeStop[i] = 1;
      }
    }
  }
  const stack = [seed];
  const seen = new Uint8Array(n);
  seen[seed] = 1;
  while (stack.length) {
    const i = stack.pop();
    out[i] = raw[i];
    if (edgeStop && edgeStop[i] && i !== seed) continue;
    const x = i % W;
    const y = (i - x) / W;
    if (x > 0 && !seen[i - 1] && raw[i - 1]) {
      seen[i - 1] = 1;
      stack.push(i - 1);
    }
    if (x < W - 1 && !seen[i + 1] && raw[i + 1]) {
      seen[i + 1] = 1;
      stack.push(i + 1);
    }
    if (y > 0 && !seen[i - W] && raw[i - W]) {
      seen[i - W] = 1;
      stack.push(i - W);
    }
    if (y < H - 1 && !seen[i + W] && raw[i + W]) {
      seen[i + W] = 1;
      stack.push(i + W);
    }
  }
  return out;
}

/**
 * Background Eraser: lowers alpha by weight and removes the sampled colour from what remains
 * (colour decontamination), so soft edges do not keep a halo of the erased background.
 */
export function backgroundErase(img, weights, sample) {
  const d = img.data;
  for (let i = 0; i < weights.length; i++) {
    const w = weights[i];
    if (!w) continue;
    const k = i * 4;
    const na = d[k + 3] * (1 - w);
    if (w < 1 && na > 0) {
      for (let c = 0; c < 3; c++) d[k + c] = clamp((d[k + c] - sample[c] * w) / (1 - w), 0, 255);
    }
    d[k + 3] = na;
  }
  return img;
}

// ---------------------------------------------------------------- non-separable blend modes (W3C Compositing)

const lumOf = (c) => 0.3 * c[0] + 0.59 * c[1] + 0.11 * c[2];
function clipColor(c) {
  const l = lumOf(c);
  const n = Math.min(c[0], c[1], c[2]);
  const x = Math.max(c[0], c[1], c[2]);
  const out = [c[0], c[1], c[2]];
  if (n < 0) for (let k = 0; k < 3; k++) out[k] = l + ((out[k] - l) * l) / (l - n);
  if (x > 1) for (let k = 0; k < 3; k++) out[k] = l + ((out[k] - l) * (1 - l)) / (x - l);
  return out;
}
function setLum(c, l) {
  const dl = l - lumOf(c);
  return clipColor([c[0] + dl, c[1] + dl, c[2] + dl]);
}
const satOf = (c) => Math.max(c[0], c[1], c[2]) - Math.min(c[0], c[1], c[2]);
function setSat(c, s) {
  const idx = [0, 1, 2].sort((a, b) => c[a] - c[b]);
  const [mn, md, mx] = idx;
  const out = [0, 0, 0];
  if (c[mx] > c[mn]) {
    out[md] = ((c[md] - c[mn]) * s) / (c[mx] - c[mn]);
    out[mx] = s;
  }
  out[mn] = 0;
  return out;
}

/** base, src: [r, g, b] in 0..255. mode: 'hue' | 'saturation' | 'color' | 'luminosity'. */
export function blendNonSeparable(base, src, mode) {
  const b = [base[0] / 255, base[1] / 255, base[2] / 255];
  const s = [src[0] / 255, src[1] / 255, src[2] / 255];
  let r;
  if (mode === 'hue') r = setLum(setSat(s, satOf(b)), lumOf(b));
  else if (mode === 'saturation') r = setLum(setSat(b, satOf(s)), lumOf(b));
  else if (mode === 'luminosity') r = setLum(b, lumOf(s));
  else r = setLum(s, lumOf(b));
  return [r[0] * 255, r[1] * 255, r[2] * 255];
}

/** Color Replacement: blends `color` ([r, g, b]) into matching pixels by weight; alpha is kept. */
export function replaceColor(img, weights, color, mode = 'color') {
  const d = img.data;
  for (let i = 0; i < weights.length; i++) {
    const w = weights[i];
    if (!w) continue;
    const k = i * 4;
    const r = blendNonSeparable([d[k], d[k + 1], d[k + 2]], color, mode);
    for (let c = 0; c < 3; c++) d[k + c] = d[k + c] + (r[c] - d[k + c]) * w;
  }
  return img;
}

// ---------------------------------------------------------------- Art History Brush

// steps: stroke length in brush-size steps; loose: random direction spread (radians);
// curl: turn per step (radians); dab: draw single dots
export const ART_HISTORY_STYLES = [
  ['tightShort', 'Tight Short', { steps: 3, loose: 0.15, curl: 0 }],
  ['tightMedium', 'Tight Medium', { steps: 6, loose: 0.15, curl: 0 }],
  ['tightLong', 'Tight Long', { steps: 12, loose: 0.15, curl: 0 }],
  ['looseMedium', 'Loose Medium', { steps: 6, loose: 0.9, curl: 0 }],
  ['looseLong', 'Loose Long', { steps: 12, loose: 0.9, curl: 0 }],
  ['dab', 'Dab', { steps: 0, loose: 0, curl: 0, dab: true }],
  ['tightCurl', 'Tight Curl', { steps: 6, loose: 0.15, curl: 0.55 }],
  ['tightCurlLong', 'Tight Curl Long', { steps: 12, loose: 0.15, curl: 0.35 }],
  ['looseCurl', 'Loose Curl', { steps: 6, loose: 0.9, curl: 0.55 }],
  ['looseCurlLong', 'Loose Curl Long', { steps: 12, loose: 0.9, curl: 0.35 }],
];

function pixelAt(img, x, y) {
  const xi = clamp(Math.round(x), 0, img.width - 1);
  const yi = clamp(Math.round(y), 0, img.height - 1);
  const k = (yi * img.width + xi) * 4;
  return [img.data[k], img.data[k + 1], img.data[k + 2], img.data[k + 3]];
}
function lumAt(img, x, y) {
  const p = pixelAt(img, x, y);
  return 0.299 * p[0] + 0.587 * p[1] + 0.114 * p[2];
}

/**
 * Stylised strokes sampled from a history state, for one dab of the Art History Brush.
 * src: the history state image (same coordinates as x, y). cur: the current image, for Tolerance.
 * opts: { x, y, area, size, style, tolerance (0..1), seed, cur }
 * Returns [{ points: [{x, y}], color: [r, g, b, a], width }].
 * Strokes start at random points within Area and follow the source's contours (perpendicular to
 * its luminance gradient). Each stroke takes the source colour at its start.
 */
export function artHistoryStrokes(src, opts = {}) {
  const style = (ART_HISTORY_STYLES.find((s) => s[0] === opts.style) || ART_HISTORY_STYLES[0])[2];
  const R = rng(opts.seed ?? 1);
  const area = Math.max(1, opts.area ?? 50);
  const size = Math.max(1, opts.size ?? 8);
  const tol = clamp(opts.tolerance ?? 0, 0, 1);
  const cur = opts.cur || null;
  const count = clamp(Math.round((area / size) * 1.5), 2, 40);
  const step = Math.max(1, size * 0.75);
  const strokes = [];
  for (let s = 0; s < count; s++) {
    const a = R() * Math.PI * 2;
    const rr = Math.sqrt(R()) * area / 2;
    let x = (opts.x ?? 0) + Math.cos(a) * rr;
    let y = (opts.y ?? 0) + Math.sin(a) * rr;
    if (x < 0 || y < 0 || x >= src.width || y >= src.height) continue;
    const color = pixelAt(src, x, y);
    if (color[3] === 0) continue;
    if (cur && tol > 0) {
      const c = pixelAt(cur, x, y);
      const diff = Math.max(Math.abs(c[0] - color[0]), Math.abs(c[1] - color[1]), Math.abs(c[2] - color[2])) / 255;
      if (diff < tol) continue;
    }
    const pts = [{ x, y }];
    if (!style.dab) {
      let dir = null;
      const curlSign = R() < 0.5 ? -1 : 1;
      for (let k = 0; k < style.steps; k++) {
        const gx = lumAt(src, x + 1, y) - lumAt(src, x - 1, y);
        const gy = lumAt(src, x, y + 1) - lumAt(src, x, y - 1);
        let ang = Math.hypot(gx, gy) > 2 ? Math.atan2(gy, gx) + Math.PI / 2 : (dir ?? R() * Math.PI * 2);
        if (dir != null) {
          // keep going the same way along the contour
          let dd = ang - dir;
          dd = Math.atan2(Math.sin(dd), Math.cos(dd));
          if (Math.abs(dd) > Math.PI / 2) ang += Math.PI;
        }
        ang += (R() * 2 - 1) * style.loose + curlSign * style.curl * k;
        dir = ang;
        x += Math.cos(ang) * step;
        y += Math.sin(ang) * step;
        if (x < 0 || y < 0 || x >= src.width || y >= src.height) break;
        pts.push({ x, y });
      }
    }
    strokes.push({ points: pts, color, width: style.dab ? size : Math.max(1, size * 0.6) });
  }
  return strokes;
}

// ---------------------------------------------------------------- Pattern Stamp presets (original, procedural)

export const PATTERN_PRESETS = [
  ['checker', 'Checkerboard'],
  ['stripes', 'Diagonal Stripes'],
  ['dots', 'Dots'],
  ['grid', 'Grid'],
  ['bricks', 'Bricks'],
  ['weave', 'Weave'],
  ['noise', 'Noise'],
  ['waves', 'Waves'],
];

/** Returns a seamless tile for a preset id. */
export function makePattern(id) {
  const S = id === 'bricks' ? 48 : id === 'noise' ? 64 : 32;
  const W = S;
  const H = id === 'bricks' ? S / 2 * 2 : S;
  const data = new Uint8ClampedArray(W * H * 4);
  const R = rng(7);
  const put = (x, y, v) => {
    const k = (y * W + x) * 4;
    data[k] = data[k + 1] = data[k + 2] = clamp(Math.round(v), 0, 255);
    data[k + 3] = 255;
  };
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      let v = 128;
      switch (id) {
        case 'checker':
          v = ((x < S / 2) !== (y < S / 2)) ? 60 : 200;
          break;
        case 'stripes':
          v = ((x + y) % 16) < 8 ? 70 : 210;
          break;
        case 'dots': {
          const dx = (x % 16) - 7.5;
          const dy = (y % 16) - 7.5;
          v = clamp(220 - 160 * clamp(5 - Math.hypot(dx, dy), 0, 1), 0, 255);
          break;
        }
        case 'grid':
          v = (x % 16 === 0 || y % 16 === 0) ? 70 : 215;
          break;
        case 'bricks': {
          const row = Math.floor(y / 12);
          const off = row % 2 ? 12 : 0;
          const mortar = y % 12 === 0 || ((x + off) % 24) === 0;
          v = mortar ? 210 : 110 + ((row * 7 + Math.floor((x + off) / 24) * 13) % 5) * 8;
          break;
        }
        case 'weave': {
          const cx = Math.floor(x / 8);
          const cy = Math.floor(y / 8);
          const horiz = (cx + cy) % 2 === 0;
          const t = horiz ? (y % 8) : (x % 8);
          v = 90 + 110 * Math.sin((t + 0.5) / 8 * Math.PI);
          break;
        }
        case 'noise':
          v = 70 + R() * 150;
          break;
        case 'waves':
          v = 140 + 90 * Math.sin((x / W) * Math.PI * 2 * 2 + Math.sin((y / H) * Math.PI * 2) * 1.5);
          break;
        default:
          v = 128;
      }
      put(x, y, v);
    }
  }
  return { data, width: W, height: H };
}
