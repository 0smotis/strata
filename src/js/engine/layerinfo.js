// Layer analysis for Layer Cleanup and the layer size readout in the Layers panel.
// Pure: no DOM, no canvas. Images are { data: Uint8ClampedArray (RGBA, non-premultiplied), width, height }.

// True when every pixel is fully transparent.
export function isEmptyImage(img) {
  const d = img.data;
  for (let i = 3; i < d.length; i += 4) {
    if (d[i] !== 0) return false;
  }
  return true;
}

// Basic colour name for an sRGB colour, used in layer names ("Red Shape").
export function colorName(r, g, b) {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2 / 255;
  const delta = (max - min) / 255;
  const s = delta === 0 ? 0 : delta / (1 - Math.abs(2 * l - 1));
  if (l < 0.12) return 'Black';
  if (l > 0.92 && s < 0.5) return 'White';
  if (s < 0.15 || delta < 0.08) return l < 0.35 ? 'Dark Gray' : l > 0.75 ? 'Light Gray' : 'Gray';
  let h;
  if (max === r) h = ((g - b) / (max - min)) % 6;
  else if (max === g) h = (b - r) / (max - min) + 2;
  else h = (r - g) / (max - min) + 4;
  h = (h * 60 + 360) % 360;
  if (h >= 15 && h < 45 && l < 0.4) return 'Brown';
  if (h < 15 || h >= 345) return l > 0.7 ? 'Pink' : 'Red';
  if (h < 40) return 'Orange';
  if (h < 68) return 'Yellow';
  if (h < 160) return 'Green';
  if (h < 195) return 'Cyan';
  if (h < 255) return 'Blue';
  if (h < 290) return 'Purple';
  return 'Pink';
}

// Measures an image for naming. docWidth/docHeight give the area the layer is judged against
// (the image may be a cropped or downscaled copy; pass scale so its pixels count at document size).
export function analyzeImage(img, { docWidth = img.width, docHeight = img.height, scale = 1 } = {}) {
  const { data: d, width: w, height: h } = img;
  let n = 0;
  let sumA = 0;
  let sr = 0;
  let sg = 0;
  let sb = 0;
  let x0 = w;
  let y0 = h;
  let x1 = -1;
  let y1 = -1;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const o = (y * w + x) * 4;
      const a = d[o + 3];
      if (!a) continue;
      n++;
      sumA += a;
      sr += d[o] * a;
      sg += d[o + 1] * a;
      sb += d[o + 2] * a;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
    }
  }
  if (!n) return { empty: true, coverage: 0, fillRatio: 0, variance: 0, color: null, colorName: null, bbox: null };
  const mr = sr / sumA;
  const mg = sg / sumA;
  const mb = sb / sumA;
  // Colour spread: mean distance from the average colour, weighted by alpha, 0 to about 255.
  let dev = 0;
  for (let i = 0; i < d.length; i += 4) {
    const a = d[i + 3];
    if (!a) continue;
    dev += a * (Math.abs(d[i] - mr) + Math.abs(d[i + 1] - mg) + Math.abs(d[i + 2] - mb)) / 3;
  }
  const bw = x1 - x0 + 1;
  const bh = y1 - y0 + 1;
  const docArea = Math.max(1, docWidth * docHeight);
  return {
    empty: false,
    coverage: Math.min(1, (n * scale * scale) / docArea),
    fillRatio: n / (bw * bh),
    variance: dev / sumA,
    color: [Math.round(mr), Math.round(mg), Math.round(mb)],
    colorName: colorName(mr, mg, mb),
    bbox: { x: x0 * scale, y: y0 * scale, w: bw * scale, h: bh * scale },
  };
}

// Name for a pixel layer from analyzeImage's result.
export function pixelLayerName(a) {
  if (!a || a.empty) return 'Empty';
  const flat = a.variance < 14;
  if (a.coverage > 0.97) return flat ? a.colorName + ' Background' : 'Photo';
  if (flat) return a.fillRatio < 0.35 ? a.colorName + ' Strokes' : a.colorName + ' Shape';
  if (a.fillRatio < 0.35 && a.variance < 40) return a.colorName + ' Strokes';
  if (a.coverage > 0.4) return 'Image';
  return 'Cutout';
}

const SHAPE_NAMES = { rect: 'Rectangle', rectangle: 'Rectangle', roundrect: 'Rounded Rectangle', ellipse: 'Ellipse', polygon: 'Polygon', triangle: 'Triangle', line: 'Line', path: 'Shape', custom: 'Custom Shape', star: 'Star' };

// Name for any layer from a plain description of it:
// { kind, text, shape, sides, fillType, color, adjustmentName, smartName, image (analyzeImage result), childNames }
export function suggestLayerName(info) {
  switch (info.kind) {
    case 'text': {
      const t = String(info.text || '').replace(/\s+/g, ' ').trim();
      return t ? t.slice(0, 40) : null;
    }
    case 'shape': {
      let base = SHAPE_NAMES[info.shape] || 'Shape';
      if (info.shape === 'polygon' && info.sides === 3) base = 'Triangle';
      return info.color ? colorName(...info.color) + ' ' + base : base;
    }
    case 'fill':
      if (info.fillType === 'gradient') return 'Gradient Fill';
      if (info.fillType === 'pattern') return 'Pattern Fill';
      return info.color ? colorName(...info.color) + ' Fill' : 'Color Fill';
    case 'adjustment':
      return info.adjustmentName || null;
    case 'smart':
      return info.smartName || null;
    case 'group': {
      const names = (info.childNames || []).filter(Boolean);
      if (!names.length) return null;
      const words = names.map(s => s.split(' ').pop());
      if (words.every(w => w === words[0])) return words[0] + (/s$/.test(words[0]) ? '' : 's');
      return null;
    }
    case 'pixel':
      return info.image ? pixelLayerName(info.image) : null;
    default:
      return null;
  }
}

// True for names Strata or Photoshop give automatically ("Layer 3", "Shape 1 copy 2", "Group 4"),
// which Layer Cleanup renames by default.
export function isDefaultLayerName(name) {
  return /^(Layer|Shape|Group|Rectangle|Ellipse|Polygon|Triangle|Line|Path|Color Fill|Gradient Fill|Pattern Fill|Artboard|Frame|Smart Object|Generative Layer)( \d+)?( copy( \d+)?)*$/.test(String(name).trim());
}

// Makes names unique the way Photoshop numbers duplicates: the second "Photo" becomes "Photo 2".
export function uniqueNames(names, taken = []) {
  const used = new Map();
  for (const t of taken) used.set(t, 1);
  return names.map(n => {
    if (n == null) return n;
    if (!used.has(n)) { used.set(n, 1); return n; }
    let k = used.get(n) + 1;
    while (used.has(n + ' ' + k)) k++;
    used.set(n, k);
    used.set(n + ' ' + k, 1);
    return n + ' ' + k;
  });
}

// Bytes held by a set of RGBA rectangles ([{ w, h }]), 4 bytes a pixel.
export function rectBytes(rects) {
  let b = 0;
  for (const r of rects) b += Math.max(0, r.w | 0) * Math.max(0, r.h | 0) * 4;
  return b;
}

// "812 bytes", "34.5 KB", "12.0 MB", "1.25 GB" (1 KB = 1024 bytes, as Photoshop counts).
export function formatBytes(n) {
  if (n < 1024) return n + ' bytes';
  if (n < 1024 * 1024) return (n / 1024).toFixed(1) + ' KB';
  if (n < 1024 ** 3) return (n / 1024 / 1024).toFixed(1) + ' MB';
  return (n / 1024 ** 3).toFixed(2) + ' GB';
}
