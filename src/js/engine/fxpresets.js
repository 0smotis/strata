// Original contour, pattern and layer style presets for layer styles.
// Pure module: no DOM. Every preset here was made for Strata; none are copied
// from Adobe's preset files.

// ---------------------------------------------------------------- contours
// Points are [input, output] in 0..255. `corners` lists the indices of points
// that are corners (the curve bends sharply there instead of smoothly).
export const CONTOUR_PRESETS = [
  { name: 'Linear', points: [[0, 0], [255, 255]] },
  { name: 'Cone', points: [[0, 0], [128, 255], [255, 0]], corners: [1] },
  { name: 'Cone - Inverted', points: [[0, 255], [128, 0], [255, 255]], corners: [1] },
  { name: 'Cove - Deep', points: [[0, 0], [150, 40], [255, 255]] },
  { name: 'Cove - Shallow', points: [[0, 0], [110, 70], [255, 255]] },
  { name: 'Gaussian', points: [[0, 0], [64, 24], [128, 128], [192, 232], [255, 255]] },
  { name: 'Half Round', points: [[0, 0], [40, 130], [128, 230], [255, 255]] },
  { name: 'Ring', points: [[0, 0], [70, 30], [128, 255], [186, 30], [255, 0]] },
  { name: 'Ring - Double', points: [[0, 0], [48, 255], [96, 20], [160, 20], [208, 255], [255, 0]] },
  { name: 'Rolling Slope - Descending', points: [[0, 255], [90, 200], [160, 120], [255, 0]] },
  { name: 'Rounded Steps', points: [[0, 0], [60, 10], [85, 128], [170, 128], [195, 245], [255, 255]] },
  { name: 'Sawtooth', points: [[0, 0], [85, 255], [86, 0], [170, 255], [171, 0], [255, 255]], corners: [1, 2, 3, 4] },
];
export const findContour = (name) => CONTOUR_PRESETS.find((c) => c.name === name) || null;
// Match a contour read from a file (which carries no corner flags) to a preset.
export function matchContour(c) {
  if (!c?.points) return null;
  for (const p of CONTOUR_PRESETS) {
    if (p.points.length !== c.points.length) continue;
    if (p.points.every((q, i) => Math.abs(q[0] - c.points[i][0]) <= 1 && Math.abs(q[1] - c.points[i][1]) <= 1)) return p;
  }
  return null;
}

// ---------------------------------------------------------------- patterns
// Generated on first use and cached. Each is { id, name, width, height, data }.
function rng(seed) {
  let s = seed >>> 0;
  return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
}
function make(w, h, fn) {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const c = fn(x, y), o = (y * w + x) * 4;
    data[o] = c[0]; data[o + 1] = c[1]; data[o + 2] = c[2]; data[o + 3] = c[3] ?? 255;
  }
  return { width: w, height: h, data };
}
const smooth = (t) => t * t * (3 - 2 * t);
const GENERATORS = {
  'strata-checker': { name: 'Checker', make: () => make(16, 16, (x, y) => ((x >> 3) + (y >> 3)) & 1 ? [204, 204, 204] : [255, 255, 255]) },
  'strata-dots': { name: 'Dots', make: () => make(12, 12, (x, y) => { const d = Math.hypot(x - 5.5, y - 5.5); const v = d < 3 ? 60 : d < 4 ? 60 + (d - 3) * 195 : 255; return [v, v, v]; }) },
  'strata-stripes': { name: 'Diagonal Stripes', make: () => make(16, 16, (x, y) => (((x + y) & 15) < 6 ? [70, 70, 70] : [235, 235, 235])) },
  'strata-grid': { name: 'Grid', make: () => make(20, 20, (x, y) => (x === 0 || y === 0 ? [120, 140, 170] : [250, 250, 250])) },
  'strata-grain': {
    name: 'Paper Grain', make: () => {
      const r = rng(9137), n = 64, base = new Float32Array(n * n);
      for (let i = 0; i < base.length; i++) base[i] = r();
      // two octaves of wrapped smoothing give a soft, tileable grain
      const at = (x, y) => base[(((y % n) + n) % n) * n + (((x % n) + n) % n)];
      return make(n, n, (x, y) => { const v = (at(x, y) * 4 + at(x + 1, y) + at(x - 1, y) + at(x, y + 1) + at(x, y - 1)) / 8; const g = 150 + v * 105; return [g, g, g * 0.97]; });
    },
  },
  'strata-weave': { name: 'Canvas Weave', make: () => make(8, 8, (x, y) => { const over = ((x >> 2) + (y >> 2)) & 1; const t = over ? (y % 4) / 3 : (x % 4) / 3; const v = 170 + smooth(1 - Math.abs(t - 0.5) * 2) * 70; return [v, v * 0.96, v * 0.88]; }) },
  'strata-bricks': { name: 'Bricks', make: () => make(32, 16, (x, y) => { const row = y >> 3, xo = (x + (row & 1) * 16) % 32; const mortar = (y & 7) === 0 || xo === 0; return mortar ? [205, 200, 190] : [150 + ((xo * 7 + row * 13) % 20), 70, 55]; }) },
  'strata-crosshatch': { name: 'Crosshatch', make: () => make(12, 12, (x, y) => ((x + y) % 12 === 0 || (x - y + 12) % 12 === 0 ? [50, 50, 50] : [245, 245, 245])) },
  'strata-waves': { name: 'Waves', make: () => make(32, 16, (x, y) => { const c = 8 + Math.sin(x / 32 * Math.PI * 2) * 4; const d = Math.abs(y - c); const v = d < 1.5 ? 40 : 240; return [v, v + 5, 255]; }) },
  'strata-missing': { name: 'Missing Pattern', make: () => make(8, 8, (x, y) => ((x + y) & 4 ? [128, 128, 128] : [176, 176, 176])) },
};
const cache = new Map();
export function getPattern(id) {
  if (!GENERATORS[id]) return null;
  if (!cache.has(id)) cache.set(id, { id, name: GENERATORS[id].name, ...GENERATORS[id].make() });
  return cache.get(id);
}
export const PATTERN_PRESETS = Object.keys(GENERATORS).filter((k) => k !== 'strata-missing').map((id) => ({ id, name: GENERATORS[id].name }));

// ---------------------------------------------------------------- styles
// Partial styles: missing values are filled from the effect defaults when a
// preset is applied. `blending` may set fillOpacity.
const on = (o) => ({ enabled: true, ...o });
export const STYLE_PRESETS = [
  { name: 'Soft Shadow', effects: { dropShadow: [on({ opacity: 45, distance: 6, size: 14 })] } },
  { name: 'Hard Outline', effects: { stroke: [on({ size: 4, color: '#111111', position: 'outside' })] } },
  { name: 'Double Outline', effects: { stroke: [on({ size: 3, color: '#ffffff', position: 'outside' }), on({ size: 7, color: '#1d1d1d', position: 'outside' })] } },
  { name: 'Neon Tube', effects: { outerGlow: on({ color: '#36f2ff', size: 18, spread: 10, opacity: 90 }), innerGlow: on({ color: '#e8fdff', size: 6, opacity: 80 }), colorOverlay: [on({ color: '#18c9e6' })] } },
  { name: 'Glossy Button', effects: { bevel: on({ size: 12, soften: 4, depth: 140, highlightOpacity: 90 }), gradientOverlay: [on({ stops: [{ pos: 0, color: '#1b5fc4' }, { pos: 1, color: '#6db3ff' }] })], dropShadow: [on({ opacity: 40, distance: 4, size: 8 })] } },
  { name: 'Chiseled Stone', effects: { bevel: on({ technique: 'chiselHard', size: 8, depth: 220 }), patternOverlay: on({ pattern: { id: 'strata-grain', name: 'Paper Grain' }, blend: 'multiply' }), colorOverlay: [on({ color: '#8a8780', blend: 'multiply', opacity: 60 })] } },
  { name: 'Pressed Paper', effects: { bevel: on({ style: 'emboss', size: 4, soften: 1, depth: 80 }) }, blending: { fillOpacity: 0 } },
  { name: 'Pillow', effects: { bevel: on({ style: 'pillowEmboss', size: 10, soften: 3 }) } },
  { name: 'Satin Ribbon', effects: { satin: on({ color: '#5a0f2e', opacity: 60 }), colorOverlay: [on({ color: '#c2185b' })] } },
  { name: 'Brushed Gold', effects: { bevel: on({ size: 6, depth: 180, gloss: { name: 'Ring', points: [[0, 0], [70, 30], [128, 255], [186, 30], [255, 0]] } }), gradientOverlay: [on({ stops: [{ pos: 0, color: '#7a5312' }, { pos: 0.5, color: '#f6d77a' }, { pos: 1, color: '#9b6b1c' }], angle: 75 })] } },
  { name: 'Inset Letterpress', effects: { innerShadow: [on({ opacity: 65, distance: 2, size: 3 })], dropShadow: [on({ color: '#ffffff', blend: 'screen', opacity: 60, distance: 1, size: 0 })] } },
  { name: 'Woven Fill', effects: { patternOverlay: on({ pattern: { id: 'strata-weave', name: 'Canvas Weave' }, scale: 200 }), bevel: on({ textureEnabled: true, texture: { id: 'strata-weave', name: 'Canvas Weave' }, textureScale: 200, size: 3 }) } },
];
