// Node test for the Camera Raw based adjustment layers (P1.12): Light, Color and Vibrance,
// Clarity and Dehaze, Grain, and their PSD mapping in src/js/doc/adjpsd.js.
// Run: node test/engine/adjust_layers.test.mjs
import { applyAdjustment, defaultParams, ADJUSTMENT_TYPES, LIGHT_VERSIONS, rawSettingsFor } from '../../src/js/engine/adjust.js';
import { applyCameraRaw } from '../../src/js/engine/raw.js';
import { fallbackAdjustment, strataAdjWriter, strataAdjReader, isStrataAdjustment } from '../../src/js/doc/adjpsd.js';

let failures = 0, passes = 0;
function check(cond, msg) {
  if (cond) passes++;
  else { failures++; console.log('  FAIL:', msg); }
}

function makeImage(w, h, fn) {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const c = fn(x, y);
      const o = (y * w + x) * 4;
      data[o] = c[0];
      data[o + 1] = c[1];
      data[o + 2] = c[2];
      data[o + 3] = c.length > 3 ? c[3] : 255;
    }
  }
  return { data, width: w, height: h };
}
let seed = 9876;
const rnd = () => ((seed = (seed * 1103515245 + 12345) >>> 0) / 4294967296);

// A photo-like test image: gradient sky, a soft bright disc, textured ground, a few colours.
const W = 96, H = 64;
const photo = makeImage(W, H, (x, y) => {
  if (y < 28) return [90 + y * 3, 140 + y * 2, 220, 255];
  const d = Math.hypot(x - 60, y - 44);
  if (d < 10) return [235 - d * 3, 120, 60, 255];
  const n = rnd() * 40;
  return [50 + n + (x % 8) * 4, 90 + n, 40 + n * 0.5, 255];
});
const gray = (v) => makeImage(W, H, () => [v, v, v, 255]);

function run(img, type, params) {
  const d = new Uint8ClampedArray(img.data);
  applyAdjustment(d, type, params, img.width, img.height);
  return d;
}
function mean(d, c = -1) {
  let s = 0, n = 0;
  for (let i = 0; i < d.length; i += 4) {
    s += c < 0 ? (d[i] + d[i + 1] + d[i + 2]) / 3 : d[i + c];
    n++;
  }
  return s / n;
}
function std(d) {
  const m = mean(d);
  let s = 0, n = 0;
  for (let i = 0; i < d.length; i += 4) {
    const v = (d[i] + d[i + 1] + d[i + 2]) / 3;
    s += (v - m) * (v - m);
    n++;
  }
  return Math.sqrt(s / n);
}
// mean colourfulness (max - min channel)
function chroma(d) {
  let s = 0, n = 0;
  for (let i = 0; i < d.length; i += 4) {
    s += Math.max(d[i], d[i + 1], d[i + 2]) - Math.min(d[i], d[i + 1], d[i + 2]);
    n++;
  }
  return s / n;
}
// energy of the difference from a 5x5 box blur (local contrast)
function localContrast(d, w, h) {
  let s = 0, n = 0;
  for (let y = 2; y < h - 2; y++) {
    for (let x = 2; x < w - 2; x++) {
      let acc = 0;
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) acc += d[((y + dy) * w + x + dx) * 4 + 1];
      const v = d[(y * w + x) * 4 + 1] - acc / 25;
      s += v * v;
      n++;
    }
  }
  return Math.sqrt(s / n);
}
const same = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
const alphaKept = (src, out) => { for (let i = 3; i < src.length; i += 4) if (src[i] !== out[i]) return false; return true; };

const NEW = ['light', 'colorVibrance', 'clarityDehaze', 'grain'];

// ---------------------------------------------------------------- registry and defaults
console.log('registry');
for (const t of NEW) {
  const e = ADJUSTMENT_TYPES.find((a) => a.type === t);
  check(!!e, t + ' is in ADJUSTMENT_TYPES');
  check(e && e.layerOnly === true, t + ' is a layer-only adjustment');
  check(isStrataAdjustment(t), t + ' is mapped by adjpsd');
}
check(ADJUSTMENT_TYPES.find((a) => a.type === 'light').name === 'Light', 'Light name');
check(ADJUSTMENT_TYPES.find((a) => a.type === 'colorVibrance').name === 'Color and Vibrance', 'Color and Vibrance name');
check(ADJUSTMENT_TYPES.find((a) => a.type === 'clarityDehaze').name === 'Clarity and Dehaze', 'Clarity and Dehaze name');
check(ADJUSTMENT_TYPES.find((a) => a.type === 'grain').name === 'Grain', 'Grain name');
check(!ADJUSTMENT_TYPES.find((a) => a.type === 'brightnessContrast').layerOnly, 'Brightness/Contrast stays in Image > Adjustments');
check(LIGHT_VERSIONS.map((v) => v[1]).join('|') === 'Latest|Legacy (pre-2026)|Legacy (pre-2007)', 'Light versions');
{
  const l = defaultParams('light');
  check(l.version === 'latest' && l.exposure === 0 && l.contrast === 0 && l.highlights === 0 && l.shadows === 0 && l.whites === 0 && l.blacks === 0, 'Light defaults');
  const c = defaultParams('colorVibrance');
  check(c.temperature === 0 && c.tint === 0 && c.vibrance === 0 && c.saturation === 0, 'Color and Vibrance defaults');
  const cd = defaultParams('clarityDehaze');
  check(cd.clarity === 0 && cd.dehaze === 0, 'Clarity and Dehaze defaults');
  const g = defaultParams('grain');
  check(g.amount === 0 && g.size === 25 && g.roughness === 50, 'Grain defaults match Camera Raw (0, 25, 50)');
}
for (const t of NEW) {
  check(same(run(photo, t, defaultParams(t)), photo.data), t + ' at defaults changes nothing');
  check(same(run(photo, t, {}), photo.data), t + ' with empty params changes nothing');
}

// ---------------------------------------------------------------- Light
console.log('light');
{
  const base = mean(photo.data);
  check(mean(run(photo, 'light', { exposure: 1 })) > base + 15, 'Exposure +1 brightens');
  check(mean(run(photo, 'light', { exposure: -1 })) < base - 15, 'Exposure -1 darkens');
  check(std(run(photo, 'light', { contrast: 60 })) > std(photo.data) + 2, 'Contrast + raises contrast');
  check(std(run(photo, 'light', { contrast: -60 })) < std(photo.data) - 2, 'Contrast - lowers contrast');
  const g200 = gray(200), g50 = gray(50);
  check(mean(run(g200, 'light', { highlights: -80 })) < 195, 'Highlights - darkens bright areas');
  check(mean(run(g50, 'light', { shadows: 80 })) > 55, 'Shadows + lifts dark areas');
  check(mean(run(g200, 'light', { whites: 60 })) > 202, 'Whites + brightens the top end');
  check(mean(run(g50, 'light', { blacks: -60 })) < 48, 'Blacks - deepens the bottom end');
  const exact = applyCameraRaw(photo, rawSettingsFor('light', { exposure: 0.5, contrast: 20 }));
  check(same(run(photo, 'light', { exposure: 0.5, contrast: 20 }), exact.data), 'Light uses the Camera Raw maths');
  // legacy versions are Brightness/Contrast
  const bc = run(photo, 'brightnessContrast', { brightness: 40, contrast: 30, legacy: false });
  check(same(run(photo, 'light', { version: 'legacy2026', brightness: 40, legacyContrast: 30 }), bc), 'Legacy (pre-2026) equals Brightness/Contrast');
  const bcl = run(photo, 'brightnessContrast', { brightness: 40, contrast: 30, legacy: true });
  check(same(run(photo, 'light', { version: 'legacy2007', brightness: 40, legacyContrast: 30 }), bcl), 'Legacy (pre-2007) equals Brightness/Contrast with Use Legacy');
  check(same(run(photo, 'light', { version: 'legacy2026', exposure: 2 }), photo.data), 'legacy version ignores the Latest sliders');
  check(alphaKept(photo.data, run(photo, 'light', { exposure: 1, shadows: 40 })), 'Light keeps alpha');
}

// ---------------------------------------------------------------- Color and Vibrance
console.log('color and vibrance');
{
  const g = gray(128);
  const warm = run(g, 'colorVibrance', { temperature: 50 });
  check(mean(warm, 0) > mean(warm, 2) + 10, 'Temperature + warms (red over blue)');
  const cool = run(g, 'colorVibrance', { temperature: -50 });
  check(mean(cool, 2) > mean(cool, 0) + 10, 'Temperature - cools (blue over red)');
  const mag = run(g, 'colorVibrance', { tint: 50 });
  check(mean(mag, 1) < Math.min(mean(mag, 0), mean(mag, 2)) - 5, 'Tint + adds magenta');
  const grn = run(g, 'colorVibrance', { tint: -50 });
  check(mean(grn, 1) > Math.max(mean(grn, 0), mean(grn, 2)) + 5, 'Tint - adds green');
  check(chroma(run(photo, 'colorVibrance', { vibrance: 60 })) > chroma(photo.data) + 3, 'Vibrance + adds colour');
  check(chroma(run(photo, 'colorVibrance', { saturation: 60 })) > chroma(photo.data) + 3, 'Saturation + adds colour');
  check(chroma(run(photo, 'colorVibrance', { saturation: -100 })) < 2, 'Saturation -100 removes colour');
  check(alphaKept(photo.data, run(photo, 'colorVibrance', { temperature: 30, vibrance: 30 })), 'Color and Vibrance keeps alpha');
}

// ---------------------------------------------------------------- Clarity and Dehaze
console.log('clarity and dehaze');
{
  const soft = makeImage(W, H, (x, y) => {
    const v = 110 + 30 * Math.sin(x / 4) * Math.cos(y / 5);
    return [v, v + 5, v - 5, 255];
  });
  const lc = localContrast(soft.data, W, H);
  check(localContrast(run(soft, 'clarityDehaze', { clarity: 80 }), W, H) > lc * 1.05, 'Clarity + raises midtone local contrast');
  check(localContrast(run(soft, 'clarityDehaze', { clarity: -80 }), W, H) < lc * 0.95, 'Clarity - softens');
  const hazy = makeImage(W, H, (x, y) => {
    const v = 150 + 25 * Math.sin(x / 7) + 10 * Math.cos(y / 3);
    return [v + 10, v + 15, v + 25, 255];
  });
  const dh = run(hazy, 'clarityDehaze', { dehaze: 70 });
  check(std(dh) > std(hazy.data) * 1.1, 'Dehaze + raises contrast in a hazy image');
  check(mean(dh) < mean(hazy.data), 'Dehaze + removes the haze veil (darker)');
  const hz = run(hazy, 'clarityDehaze', { dehaze: -70 });
  check(std(hz) < std(hazy.data), 'Dehaze - adds haze (flatter)');
  const exact = applyCameraRaw(hazy, { clarity: 30, dehaze: 20 });
  check(same(run(hazy, 'clarityDehaze', { clarity: 30, dehaze: 20 }), exact.data), 'Clarity and Dehaze use the Camera Raw maths');
  check(alphaKept(photo.data, run(photo, 'clarityDehaze', { clarity: 50, dehaze: 50 })), 'Clarity and Dehaze keep alpha');
}

// ---------------------------------------------------------------- Grain
console.log('grain');
{
  const g = gray(128);
  const a = run(g, 'grain', { amount: 50 });
  check(std(a) > 2, 'Grain adds noise to a flat grey');
  check(Math.abs(mean(a) - 128) < 6, 'Grain keeps the average brightness');
  check(same(a, run(g, 'grain', { amount: 50 })), 'Grain is the same each time (stable while editing)');
  check(std(run(g, 'grain', { amount: 90 })) > std(run(g, 'grain', { amount: 20 })), 'more Amount, stronger grain');
  // neighbour correlation: bigger grain is smoother between neighbouring pixels
  const nd = (d) => { let s = 0, n = 0; for (let i = 4; i < d.length; i += 4) { if ((i / 4) % W === 0) continue; s += Math.abs(d[i] - d[i - 4]); n++; } return s / n; };
  const small = run(g, 'grain', { amount: 60, size: 0 }), big = run(g, 'grain', { amount: 60, size: 100 });
  check(nd(big) / std(big) < nd(small) / std(small), 'bigger Size gives coarser grain');
  const half = makeImage(W, H, (x) => [128, 128, 128, x < W / 2 ? 255 : 100]);
  check(alphaKept(half.data, run(half, 'grain', { amount: 60 })), 'Grain keeps alpha');
  const exact = applyCameraRaw(g, { effects: { grainAmount: 40, grainSize: 30, grainRoughness: 70 } });
  check(same(run(g, 'grain', { amount: 40, size: 30, roughness: 70 }), exact.data), 'Grain uses the Camera Raw maths');
}

// ---------------------------------------------------------------- no size given
console.log('robustness');
{
  for (const t of NEW) {
    const d = new Uint8ClampedArray(photo.data);
    let ok = true;
    try { applyAdjustment(d, t, { exposure: 1, temperature: 20, clarity: 40, amount: 30 }); } catch (e) { ok = false; }
    check(ok, t + ' does not throw without a size');
    const e = new Uint8ClampedArray(0);
    try { applyAdjustment(e, t, { exposure: 1, clarity: 40, amount: 30 }, 0, 0); } catch (err) { ok = false; }
    check(ok, t + ' handles an empty image');
  }
  check(rawSettingsFor('levels', {}) === null, 'rawSettingsFor ignores other types');
}

// ---------------------------------------------------------------- PSD mapping
console.log('psd mapping');
{
  const fb = fallbackAdjustment('light', { exposure: 1 });
  check(fb.type === 'curves' && fb.red.length === 16, 'Light (Latest) falls back to 16-point Curves');
  check(fb.red[8].output > fb.red[8].input && fb.green[8].output > fb.green[8].input, 'Light fallback curve brightens like Exposure +1');
  check(fb.red.every((p, i) => i === 0 || p.output >= fb.red[i - 1].output), 'fallback curve is monotonic');
  const fw = fallbackAdjustment('colorVibrance', { temperature: 50 });
  check(fw.type === 'curves' && fw.red[8].output > fw.blue[8].output, 'Color and Vibrance fallback curves keep the white balance');
  const fl = fallbackAdjustment('light', { version: 'legacy2007', brightness: 20, legacyContrast: -10 });
  check(fl.type === 'brightness/contrast' && fl.brightness === 20 && fl.contrast === -10 && fl.useLegacy === true, 'legacy Light falls back to Brightness/Contrast');
  const fc = fallbackAdjustment('clarityDehaze', { clarity: 50 });
  check(fc.type === 'brightness/contrast' && fc.brightness === 0 && fc.contrast === 0, 'Clarity and Dehaze fall back to a no-change layer');
  check(fallbackAdjustment('grain', { amount: 50 }).type === 'brightness/contrast', 'Grain falls back to a no-change layer');

  const w = strataAdjWriter();
  check(w.xmp() === null, 'no XMP when there are no Strata adjustment layers');
  const a = w.add('Light 1', { type: 'light', params: { ...defaultParams('light'), exposure: 0.7, shadows: 25 } });
  const b = w.add('Grain & <noise>', { type: 'grain', params: { amount: 33, size: 40, roughness: 60 } });
  check(a.id !== b.id, 'each layer gets its own ID');
  const xmp = w.xmp();
  check(typeof xmp === 'string' && xmp.includes('x:xmpmeta') && !xmp.includes('<noise>'), 'XMP packet is well formed and escaped');
  const read = strataAdjReader(xmp);
  const ra = read({ id: a.id, name: 'Light 1', adjustment: a.adjustment });
  check(ra && ra.type === 'light' && ra.params.exposure === 0.7 && ra.params.shadows === 25 && ra.params.version === 'latest', 'Light settings round trip');
  const rb = read({ id: b.id, name: 'Grain & <noise>', adjustment: b.adjustment });
  check(rb && rb.type === 'grain' && rb.params.amount === 33 && rb.params.size === 40 && rb.params.roughness === 60, 'Grain settings round trip');
  check(read({ id: a.id, name: 'Renamed', adjustment: a.adjustment }) === null, 'renamed layer keeps what the other app saved');
  check(read({ id: a.id, name: 'Light 1', adjustment: { type: 'levels' } }) === null, 'changed layer type keeps what the other app saved');
  check(read({ id: 1, name: 'Light 1', adjustment: a.adjustment }) === null, 'unknown ID is ignored');
  check(strataAdjReader(undefined)({ id: a.id, name: 'Light 1', adjustment: a.adjustment }) === null, 'no XMP, no Strata data');
  check(strataAdjReader('<strata:adjustmentLayers>{bad json</strata:adjustmentLayers>')({ id: a.id, name: 'x', adjustment: {} }) === null, 'bad metadata is ignored');
}

console.log(`\n${passes} passed, ${failures} failed`);
if (failures) process.exit(1);
