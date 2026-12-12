// Tests for the P1.2 engine code: livewire.js (Magnetic Lasso), retarget.js (Content-Aware Scale),
// painttools.js (Background Eraser, Color Replacement, Art History Brush, Pattern Stamp) and the
// Patch / Content-Aware Move / Content-Aware Fill workspace functions in inpaint.js.
//   run: node test/engine/p12tools.test.mjs
import { edgeMap, snapToEdge, tracePath, pathLength } from '../../src/js/engine/livewire.js';
import { contentAwareScale, seamCarve, skinMask, resample } from '../../src/js/engine/retarget.js';
import {
  colorMatchWeights, backgroundErase, replaceColor, blendNonSeparable,
  ART_HISTORY_STYLES, artHistoryStrokes, PATTERN_PRESETS, makePattern,
} from '../../src/js/engine/painttools.js';
import { patchHeal, contentAwarePatch, contentAwareFill } from '../../src/js/engine/inpaint.js';

let failures = 0;
let passes = 0;
function check(cond, msg) {
  if (cond) {
    passes++;
    console.log('  ok   ' + msg);
  } else {
    failures++;
    console.log('  FAIL ' + msg);
  }
}
function section(name) {
  console.log('\n' + name);
}
function mkImg(w, h, fn) {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const p = fn(x, y);
      const k = (y * w + x) * 4;
      data[k] = p[0];
      data[k + 1] = p[1];
      data[k + 2] = p[2];
      data[k + 3] = p[3] ?? 255;
    }
  }
  return { data, width: w, height: h };
}
const px = (img, x, y) => {
  const k = (y * img.width + x) * 4;
  return [img.data[k], img.data[k + 1], img.data[k + 2], img.data[k + 3]];
};
function rng(seed) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5;
    s >>>= 0;
    return s / 4294967296;
  };
}

// ---------------------------------------------------------------- livewire
section('livewire: edge map, snapping, path tracing');
{
  // dark disc on light background
  const img = mkImg(80, 80, (x, y) => (Math.hypot(x - 40, y - 40) < 20 ? [30, 30, 30] : [220, 220, 220]));
  const map = edgeMap(img, { contrast: 0.1 });
  check(map.width === 80 && map.height === 80 && map.edge.length === 6400, 'edge map has one value per pixel');
  check(map.edge[40 * 80 + 20] > 0.5, 'strong edge on the disc boundary');
  check(map.edge[40 * 80 + 40] === 0 && map.edge[5 * 80 + 5] === 0, 'no edge in flat areas');
  check(map.cost[40 * 80 + 20] < map.cost[40 * 80 + 40], 'edges are cheaper to follow than flat areas');
  const hi = edgeMap(img, { contrast: 0.95 });
  check(hi.edge[40 * 80 + 20] < map.edge[40 * 80 + 20], 'higher Contrast weakens edges');
  const s = snapToEdge(map, 14, 40, 10);
  check(Math.abs(Math.hypot(s.x - 40, s.y - 40) - 20) <= 2 && s.strength > 0.3, 'pointer snaps to the nearby disc edge within Width');
  const flat = snapToEdge(map, 6, 6, 4);
  check(flat.x === 6 && flat.y === 6 && flat.strength === 0, 'no snapping when there is no edge within Width');
  // trace from left of the circle to the top: the path should hug the circle, not cut across
  const a = { x: 20, y: 40 };
  const b = { x: 40, y: 20 };
  const p = tracePath(map, a, b, { margin: 12 });
  check(p[0].x === 20 && p[0].y === 40 && p[p.length - 1].x === 40 && p[p.length - 1].y === 20, 'path runs from start to end');
  const maxOff = Math.max(...p.map((q) => Math.abs(Math.hypot(q.x - 40, q.y - 40) - 20)));
  check(maxOff <= 2.5, 'traced path follows the edge (max ' + maxOff.toFixed(2) + ' px off)');
  let conn = true;
  for (let k = 1; k < p.length; k++) if (Math.max(Math.abs(p[k].x - p[k - 1].x), Math.abs(p[k].y - p[k - 1].y)) > 1) conn = false;
  check(conn, 'path is 8-connected');
  check(pathLength(p) > Math.hypot(20, 20), 'path along the arc is longer than the chord');
  const line = tracePath(map, { x: 0, y: 0 }, { x: 79, y: 79 }, { margin: 4, maxPixels: 100 });
  check(line.length === 80 && line[40].x === 40, 'falls back to a straight line when the window is too large');
  const one = tracePath(map, { x: 5, y: 5 }, { x: 5, y: 5 });
  check(one.length === 1, 'same start and end gives one point');
}

// ---------------------------------------------------------------- retarget
section('retarget: Content-Aware Scale');
{
  // two red squares on a noisy-free grey background; carving should keep the squares intact
  const W = 120;
  const H = 60;
  // textured red squares (real objects have detail; flat areas carry no energy)
  const Rs = rng(9);
  const img = mkImg(W, H, (x, y) => ((x >= 10 && x < 30 && y >= 20 && y < 40) || (x >= 90 && x < 110 && y >= 20 && y < 40) ? [200 + Math.round(Rs() * 55), Math.round(Rs() * 30), Math.round(Rs() * 30)] : [128, 128, 128]));
  const out = seamCarve(img, 80, H);
  check(out.width === 80 && out.height === H && out.data.length === 80 * H * 4, 'seam carving reaches the exact width');
  const isRed = (d, i) => d[i * 4] >= 200 && d[i * 4 + 1] < 40;
  let red = 0;
  for (let i = 0; i < out.width * out.height; i++) if (isRed(out.data, i)) red++;
  check(red === 800, 'both squares survive carving untouched (' + red + ' of 800 red pixels)');
  const plain = resample(img, 80, H);
  let pred = 0;
  for (let i = 0; i < 80 * H; i++) if (isRed(plain.data, i)) pred++;
  check(pred < red, 'normal scaling squashes the squares, carving does not');
  const big = seamCarve(img, 170, 75);
  check(big.width === 170 && big.height === 75, 'enlarging past half the width works in steps');
  const ca = contentAwareScale(img, 90, 50, { amount: 1 });
  check(ca.width === 90 && ca.height === 50, 'contentAwareScale returns the requested size');
  const half = contentAwareScale(img, 90, 60, { amount: 0.5 });
  check(half.width === 90, 'Amount 50% still reaches the requested size');
  const zero = contentAwareScale(img, 90, 60, { amount: 0 });
  const plain90 = resample(img, 90, 60);
  check(zero.data.every((v, i) => v === plain90.data[i]), 'Amount 0% equals normal scaling');
  // protection: a smooth gradient with a protected stripe in the middle; the stripe keeps its width
  const g = mkImg(100, 20, (x) => [x * 2, x * 2, x * 2]);
  const prot = new Uint8Array(100 * 20);
  for (let y = 0; y < 20; y++) for (let x = 40; x < 60; x++) prot[y * 100 + x] = 255;
  const gp = seamCarve(g, 60, 20, { protect: prot });
  let kept = 0;
  for (let x = 0; x < 60; x++) {
    const v = gp.data[(10 * 60 + x) * 4];
    if (v >= 80 && v < 120) kept++;
  }
  check(kept >= 19, 'protected area keeps its width (' + kept + ' of 20 columns)');
  const skin = skinMask(mkImg(2, 1, (x) => (x ? [224, 172, 140] : [40, 90, 200])));
  check(skin[1] === 255 && skin[0] === 0, 'skin tone detector finds skin and ignores blue');
  let prog = 0;
  seamCarve(img, 110, 55, { onProgress: (f) => (prog = f) });
  check(prog === 1, 'progress reaches 1');
}

// ---------------------------------------------------------------- painttools
section('painttools: colour matching, Background Eraser, Color Replacement');
{
  // left half blue sky, right half green, with a blue island on the right
  const img = mkImg(40, 20, (x, y) => (x < 20 || (x >= 32 && x < 36 && y >= 8 && y < 12) ? [40, 90, 210] : [40, 160, 60]));
  const sample = [40, 90, 210];
  const disc = colorMatchWeights(img, sample, { tolerance: 0.3, limits: 'discontiguous' });
  check(disc[10 * 40 + 5] === 1 && disc[10 * 40 + 33] === 1 && disc[10 * 40 + 25] === 0, 'discontiguous matches every similar pixel');
  const cont = colorMatchWeights(img, sample, { tolerance: 0.3, limits: 'contiguous', cx: 5, cy: 10 });
  check(cont[10 * 40 + 5] === 1 && cont[10 * 40 + 33] === 0, 'contiguous matches only what connects to the hot spot');
  const fe = colorMatchWeights(img, sample, { tolerance: 0.3, limits: 'findEdges', cx: 5, cy: 10 });
  check(fe[10 * 40 + 5] === 1 && fe[10 * 40 + 33] === 0 && fe[10 * 40 + 25] === 0, 'Find Edges stays inside the region');
  const tip = new Uint8Array(40 * 20);
  for (let y = 0; y < 20; y++) for (let x = 0; x < 10; x++) tip[y * 40 + x] = 255;
  const tw = colorMatchWeights(img, sample, { tolerance: 0.3, limits: 'discontiguous', tip });
  check(tw[10 * 40 + 5] === 1 && tw[10 * 40 + 15] === 0, 'brush tip limits the affected pixels');
  const prot = colorMatchWeights(img, sample, { tolerance: 0.9, limits: 'discontiguous', protect: [40, 160, 60] });
  check(prot[10 * 40 + 25] === 0 && prot[10 * 40 + 5] === 1, 'Protect Foreground Color keeps the protected colour');
  const near = colorMatchWeights(mkImg(1, 1, () => [60, 90, 210]), sample, { tolerance: 0.1, limits: 'discontiguous' });
  check(near[0] > 0 && near[0] < 1, 'anti-aliased edge gives partial weight near the tolerance');
  const e = mkImg(40, 20, (x, y) => px(img, x, y));
  backgroundErase(e, cont, sample);
  check(px(e, 5, 10)[3] === 0 && px(e, 25, 10)[3] === 255, 'Background Eraser clears the sampled colour only');
  // decontamination: 50% blend of sample and white, half erased -> remaining colour is white
  const mix = mkImg(1, 1, () => [(40 + 255) / 2, (90 + 255) / 2, (210 + 255) / 2]);
  backgroundErase(mix, new Float32Array([0.5]), sample);
  const m = px(mix, 0, 0);
  check(m[3] === 128 && m[0] >= 252 && m[1] >= 252, 'partial erase removes the background colour from the remainder');
  // colour replacement
  const r = mkImg(40, 20, (x, y) => px(img, x, y));
  replaceColor(r, cont, [220, 30, 30], 'color');
  const rp = px(r, 5, 10);
  check(rp[0] > rp[2] && rp[0] > rp[1], 'Color mode turns the blue area red');
  const lumBefore = 0.3 * 40 + 0.59 * 90 + 0.11 * 210;
  const lumAfter = 0.3 * rp[0] + 0.59 * rp[1] + 0.11 * rp[2];
  check(Math.abs(lumAfter - lumBefore) < 2, 'Color mode keeps luminosity');
  check(px(r, 25, 10)[1] === 160, 'non-matching pixels are unchanged');
  const lu = blendNonSeparable([100, 100, 100], [255, 255, 255], 'luminosity');
  check(lu[0] > 250, 'Luminosity mode takes the source luminosity');
  const sat = blendNonSeparable([200, 100, 100], [128, 128, 128], 'saturation');
  check(Math.abs(sat[0] - sat[1]) < 1, 'Saturation mode with a grey source desaturates');
  const hue = blendNonSeparable([200, 100, 100], [30, 30, 220], 'hue');
  check(hue[2] > hue[0], 'Hue mode takes the source hue');
}

section('painttools: Art History Brush and patterns');
{
  const src = mkImg(100, 100, (x, y) => [x * 2, y * 2, 128]);
  check(ART_HISTORY_STYLES.length === 10 && ART_HISTORY_STYLES[0][1] === 'Tight Short', 'ten styles, Tight Short first');
  const a = artHistoryStrokes(src, { x: 50, y: 50, area: 50, size: 6, style: 'tightLong', seed: 3 });
  const b = artHistoryStrokes(src, { x: 50, y: 50, area: 50, size: 6, style: 'tightLong', seed: 3 });
  check(a.length > 2 && JSON.stringify(a) === JSON.stringify(b), 'strokes are deterministic for a seed');
  check(a.every((s) => s.points.every((p) => Math.hypot(p.x - 50, p.y - 50) < 25 + 6 * 0.75 * 13)), 'strokes stay near the Area');
  const st = a[0];
  const c = px(src, Math.round(st.points[0].x), Math.round(st.points[0].y));
  check(st.color[0] === c[0] && st.color[1] === c[1], 'stroke colour comes from the source at its start');
  const d = artHistoryStrokes(src, { x: 50, y: 50, area: 50, size: 6, style: 'dab', seed: 3 });
  check(d.every((s) => s.points.length === 1), 'Dab style paints single dots');
  const sh = artHistoryStrokes(src, { x: 50, y: 50, area: 50, size: 6, style: 'tightShort', seed: 3 });
  const lg = artHistoryStrokes(src, { x: 50, y: 50, area: 50, size: 6, style: 'tightLong', seed: 3 });
  const avg = (l) => l.reduce((s, q) => s + pathLength(q.points), 0) / l.length;
  check(avg(lg) > avg(sh), 'Long strokes are longer than Short strokes');
  const same = artHistoryStrokes(src, { x: 50, y: 50, area: 50, size: 6, seed: 3, tolerance: 0.5, cur: src });
  check(same.length === 0, 'Tolerance skips areas that match the source');
  check(PATTERN_PRESETS.length >= 6, 'pattern presets are listed');
  for (const [id] of PATTERN_PRESETS) {
    const p = makePattern(id);
    check(p.width > 0 && p.height > 0 && p.data.length === p.width * p.height * 4 && p.data[3] === 255, 'pattern ' + id + ' builds an opaque tile');
  }
}

// ---------------------------------------------------------------- inpaint: patch / move / workspace
section('inpaint: Patch, Content-Aware Move, Content-Aware Fill workspace');
{
  const R = rng(5);
  // textured grey background with a dark blemish square at (20..30, 20..30)
  const W = 80;
  const H = 60;
  const img = mkImg(W, H, (x, y) => {
    const v = 140 + Math.round((R() - 0.5) * 20);
    return x >= 20 && x < 30 && y >= 20 && y < 30 ? [20, 20, 20] : [v, v, v];
  });
  const mask = new Uint8Array(W * H);
  for (let y = 18; y < 32; y++) for (let x = 18; x < 32; x++) mask[y * W + x] = 255;
  const out = patchHeal(img, mask, 30, 0, { diffusion: 5 });
  const mean = (data, x0, y0, x1, y1) => {
    let s = 0;
    let n = 0;
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
      s += data[(y * W + x) * 4];
      n++;
    }
    return s / n;
  };
  check(Math.abs(mean(out, 20, 20, 30, 30) - 140) < 15, 'Patch (Normal) replaces the blemish with the dragged-to texture');
  check(out[(5 * W + 5) * 4] === img.data[(5 * W + 5) * 4], 'Patch leaves pixels outside the selection');
  const tr = patchHeal(img, mask, 30, 0, { transparent: true });
  const tm = mean(tr, 20, 20, 30, 30);
  check(tm > 40 && tm < 120, 'Transparent blends source and target');
  // content-aware patch: same job
  const cap = contentAwarePatch(img, mask, 30, 0, { structure: 4, color: 0, seed: 1 });
  check(Math.abs(mean(cap, 20, 20, 30, 30) - 140) < 20, 'Patch (Content-Aware) removes the blemish');
  // content-aware move: move the blemish 40 px right, hole is filled
  const dst = new Uint8Array(W * H);
  for (let y = 18; y < 32; y++) for (let x = 58; x < 72; x++) dst[y * W + x] = 255;
  const mv = contentAwarePatch(img, dst, -40, 0, { structure: 7, color: 0, fillMask: mask, seed: 1 });
  check(mean(mv, 62, 22, 68, 28) < 60, 'Content-Aware Move places the object at the drop point');
  check(Math.abs(mean(mv, 20, 20, 30, 30) - 140) < 20, 'Move mode fills where the object was');
  const ex = contentAwarePatch(img, dst, -40, 0, { structure: 7, color: 0, seed: 1 });
  check(mean(ex, 62, 22, 68, 28) < 60 && mean(ex, 22, 22, 28, 28) < 60, 'Extend mode keeps the original as well');
  // colour adaptation: move a dark object from a dim area into a bright one
  const lit = mkImg(W, H, (x, y) => (x >= 20 && x < 30 && y >= 20 && y < 30 ? [30, 30, 30] : x < 40 ? [90, 90, 90] : [210, 210, 210]));
  const plain = contentAwarePatch(lit, dst, -40, 0, { structure: 7, color: 0, seed: 1 });
  const col = contentAwarePatch(lit, dst, -40, 0, { structure: 7, color: 10, seed: 1 });
  check(mean(col, 62, 22, 68, 28) > mean(plain, 62, 22, 68, 28) + 30, 'Color adaptation pulls the patch towards its surroundings');
  // workspace fill: sampling area restricted to the right half (bright), left half dark
  const two = mkImg(W, H, (x) => (x < 40 ? [40, 40, 40] : [200, 200, 200]));
  const hole = new Uint8Array(W * H);
  for (let y = 25; y < 35; y++) for (let x = 30; x < 38; x++) hole[y * W + x] = 255;
  const samp = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 45; x < W; x++) samp[y * W + x] = 255;
  const f1 = contentAwareFill(two, hole, { sourceMask: samp, colorAdaptation: 'none', seed: 2 });
  check(mean(f1, 31, 26, 37, 34) > 100, 'sampling area decides where the fill comes from');
  const f2 = contentAwareFill(two, hole, { colorAdaptation: 'default', seed: 2 });
  check(mean(f2, 31, 26, 37, 34) < 120, 'without a sampling area the fill matches its surroundings');
  // rotation / mirror atlas: diagonal stripes, only the mirrored copy matches
  const stripes = mkImg(64, 64, (x, y) => (((x + y) >> 2) & 1 ? [230, 230, 230] : [30, 30, 30]));
  const sh = new Uint8Array(64 * 64);
  for (let y = 28; y < 36; y++) for (let x = 28; x < 36; x++) sh[y * 64 + x] = 255;
  const rot = contentAwareFill(stripes, sh, { rotation: 'medium', scale: true, mirror: true, seed: 4 });
  check(rot.length === 64 * 64 * 4, 'rotation, scale and mirror adaptation return the image size');
  let changed = 0;
  for (let i = 0; i < 64 * 64; i++) if (!sh[i] && rot[i * 4] !== stripes.data[i * 4]) changed++;
  check(changed === 0, 'adaptation only changes the hole');
}

console.log(`\n${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
