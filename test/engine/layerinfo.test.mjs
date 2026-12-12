// Node tests for src/js/engine/layerinfo.js (Layer Cleanup naming and layer sizes)
// Run: node test/engine/layerinfo.test.mjs
import {
  isEmptyImage, colorName, analyzeImage, pixelLayerName, suggestLayerName, isDefaultLayerName,
  uniqueNames, rectBytes, formatBytes,
} from '../../src/js/engine/layerinfo.js';

let failures = 0;
let passes = 0;
const check = (c, msg) => {
  if (c) passes++;
  else {
    failures++;
    console.log('  FAIL:', msg);
  }
};
const section = (s) => console.log('-', s);

function img(w, h, fn) {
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
const clear = (w, h) => img(w, h, () => [0, 0, 0, 0]);

section('isEmptyImage');
check(isEmptyImage(clear(16, 16)), 'fully transparent image is empty');
check(isEmptyImage({ data: new Uint8ClampedArray(0), width: 0, height: 0 }), 'zero-size image is empty');
const onePixel = clear(16, 16);
onePixel.data[(5 * 16 + 7) * 4 + 3] = 1;
check(!isEmptyImage(onePixel), 'one pixel at alpha 1 is not empty');
check(isEmptyImage(img(4, 4, () => [255, 255, 255, 0])), 'white with alpha 0 is still empty');

section('colorName');
const names = [
  [[0, 0, 0], 'Black'], [[255, 255, 255], 'White'], [[128, 128, 128], 'Gray'], [[20, 20, 20], 'Black'],
  [[70, 70, 70], 'Dark Gray'], [[210, 210, 210], 'Light Gray'], [[220, 30, 30], 'Red'], [[255, 140, 0], 'Orange'],
  [[240, 220, 40], 'Yellow'], [[40, 180, 60], 'Green'], [[30, 200, 210], 'Cyan'], [[40, 80, 220], 'Blue'],
  [[130, 50, 200], 'Purple'], [[240, 120, 200], 'Pink'], [[255, 180, 190], 'Pink'], [[120, 70, 30], 'Brown'],
];
for (const [rgb, want] of names) check(colorName(...rgb) === want, `colorName(${rgb}) = ${colorName(...rgb)}, want ${want}`);

section('analyzeImage');
const e = analyzeImage(clear(10, 10));
check(e.empty && e.coverage === 0 && e.colorName === null, 'empty analysis');
const fullRed = analyzeImage(img(20, 10, () => [220, 30, 30]));
check(!fullRed.empty && Math.abs(fullRed.coverage - 1) < 1e-9, 'solid image covers the whole area');
check(fullRed.variance < 1 && fullRed.colorName === 'Red', 'solid red: flat, named Red');
check(fullRed.bbox.x === 0 && fullRed.bbox.w === 20 && fullRed.bbox.h === 10, 'bounding box of a full image');
const square = analyzeImage(img(100, 100, (x, y) => (x >= 20 && x < 60 && y >= 30 && y < 50 ? [40, 80, 220] : [0, 0, 0, 0])));
check(Math.abs(square.coverage - 0.08) < 1e-9, `square coverage 0.08 (got ${square.coverage})`);
check(Math.abs(square.fillRatio - 1) < 1e-9, 'square fills its bounding box');
check(square.bbox.x === 20 && square.bbox.y === 30 && square.bbox.w === 40 && square.bbox.h === 20, 'square bounding box');
const scaled = analyzeImage(img(10, 10, (x, y) => (x < 5 ? [0, 0, 0] : [0, 0, 0, 0])), { docWidth: 100, docHeight: 100, scale: 10 });
check(Math.abs(scaled.coverage - 0.5) < 1e-9, 'scale counts downscaled pixels at document size');
check(scaled.bbox.w === 50 && scaled.bbox.h === 100, 'scale applies to the bounding box');
const halfAlpha = analyzeImage(img(4, 4, (x) => (x < 2 ? [255, 0, 0, 255] : [0, 0, 255, 1])));
check(halfAlpha.color[0] > 240 && halfAlpha.color[2] < 10, 'average colour is weighted by alpha');
const noisy = analyzeImage(img(64, 64, (x, y) => [(x * 37 + y * 11) % 256, (x * 13 + y * 29) % 256, (x * y) % 256]));
check(noisy.variance > 40, `noisy image has high variance (${noisy.variance.toFixed(1)})`);

section('pixelLayerName');
check(pixelLayerName(e) === 'Empty', 'empty');
check(pixelLayerName(null) === 'Empty', 'missing analysis');
check(pixelLayerName(fullRed) === 'Red Background', 'flat full layer is a background');
check(pixelLayerName(noisy) === 'Photo', 'varied full layer is a photo');
check(pixelLayerName(square) === 'Blue Shape', 'flat filled region is a shape');
const ring = analyzeImage(img(100, 100, (x, y) => { const r = Math.hypot(x - 50, y - 50); return r > 38 && r < 41 ? [20, 20, 20] : [0, 0, 0, 0]; }));
check(pixelLayerName(ring) === 'Black Strokes', `thin ring is strokes (got ${pixelLayerName(ring)}, fill ${ring.fillRatio.toFixed(2)})`);
const cut = analyzeImage(img(100, 100, (x, y) => (x < 40 && y < 40 ? [(x * 37) % 256, (y * 53) % 256, 90] : [0, 0, 0, 0])));
check(pixelLayerName(cut) === 'Cutout', `small varied region is a cutout (got ${pixelLayerName(cut)})`);
const big = analyzeImage(img(100, 100, (x, y) => (x < 80 && y < 80 ? [(x * 37) % 256, (y * 53) % 256, 90] : [0, 0, 0, 0])));
check(pixelLayerName(big) === 'Image', `large varied region is an image (got ${pixelLayerName(big)})`);

section('suggestLayerName');
check(suggestLayerName({ kind: 'text', text: '  Hello\n  world  ' }) === 'Hello world', 'text: whitespace collapsed');
check(suggestLayerName({ kind: 'text', text: 'x'.repeat(80) }).length === 40, 'text: cut to 40 characters');
check(suggestLayerName({ kind: 'text', text: '   ' }) === null, 'text: blank gives no name');
check(suggestLayerName({ kind: 'shape', shape: 'ellipse', color: [220, 30, 30] }) === 'Red Ellipse', 'shape with colour');
check(suggestLayerName({ kind: 'shape', shape: 'rect' }) === 'Rectangle', 'shape without colour');
check(suggestLayerName({ kind: 'shape', shape: 'polygon', sides: 3, color: [40, 80, 220] }) === 'Blue Triangle', 'three-sided polygon is a triangle');
check(suggestLayerName({ kind: 'shape', shape: 'path', color: [0, 0, 0] }) === 'Black Shape', 'path shape');
check(suggestLayerName({ kind: 'fill', fillType: 'solid', color: [40, 180, 60] }) === 'Green Fill', 'solid fill');
check(suggestLayerName({ kind: 'fill', fillType: 'gradient' }) === 'Gradient Fill', 'gradient fill');
check(suggestLayerName({ kind: 'adjustment', adjustmentName: 'Curves' }) === 'Curves', 'adjustment');
check(suggestLayerName({ kind: 'smart', smartName: 'Logo' }) === 'Logo', 'smart object uses its contents name');
check(suggestLayerName({ kind: 'group', childNames: ['Red Shape', 'Blue Shape'] }) === 'Shapes', 'group of shapes');
check(suggestLayerName({ kind: 'group', childNames: ['Photo', 'Red Shape'] }) === null, 'mixed group keeps its name');
check(suggestLayerName({ kind: 'group', childNames: [] }) === null, 'empty group');
check(suggestLayerName({ kind: 'pixel', image: square }) === 'Blue Shape', 'pixel layer from analysis');
check(suggestLayerName({ kind: 'unknown' }) === null, 'unknown kind');

section('isDefaultLayerName');
for (const n of ['Layer 1', 'Layer 0', 'Layer 12 copy', 'Layer 3 copy 2', 'Shape 4', 'Group 1', 'Color Fill 2', 'Gradient Fill 1', 'Rectangle 1', 'Layer']) check(isDefaultLayerName(n), `default: ${n}`);
for (const n of ['Background', 'Sky', 'Hello world', 'Layer one', 'My Layer 1', 'Curves 1']) check(!isDefaultLayerName(n), `not default: ${n}`);

section('uniqueNames');
const u = uniqueNames(['Photo', 'Photo', null, 'Red Shape', 'Photo']);
check(JSON.stringify(u) === JSON.stringify(['Photo', 'Photo 2', null, 'Red Shape', 'Photo 3']), `numbered duplicates (${JSON.stringify(u)})`);
const t = uniqueNames(['Photo', 'Photo'], ['Photo', 'Photo 2']);
check(JSON.stringify(t) === JSON.stringify(['Photo 3', 'Photo 4']), `avoids names already taken (${JSON.stringify(t)})`);

section('rectBytes and formatBytes');
check(rectBytes([{ w: 100, h: 50 }, { w: 10, h: 10 }]) === 20400, 'RGBA bytes');
check(rectBytes([{ w: -5, h: 10 }, { w: 0, h: 9 }]) === 0, 'empty rects count zero');
check(formatBytes(0) === '0 bytes' && formatBytes(1023) === '1023 bytes', 'bytes');
check(formatBytes(1536) === '1.5 KB', 'kilobytes');
check(formatBytes(1920 * 1080 * 4) === '7.9 MB', `megabytes (${formatBytes(1920 * 1080 * 4)})`);
check(formatBytes(3 * 1024 ** 3) === '3.00 GB', 'gigabytes');

console.log(`layerinfo: ${passes} passed, ${failures} failed`);
if (failures) process.exit(1);
