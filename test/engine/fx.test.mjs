// Node tests for src/js/engine/fx.js (layer styles), fxpresets.js and the
// PSD Blend If patcher in src/js/doc/psdblend.js.
// Run: node test/engine/fx.test.mjs
import { createRequire } from 'node:module';
import * as F from '../../src/js/engine/fx.js';
import { CONTOUR_PRESETS, PATTERN_PRESETS, STYLE_PRESETS, getPattern, matchContour } from '../../src/js/engine/fxpresets.js';
import { readBlendRanges, writeBlendRanges, flattenForRecords, findBlendRangeSections } from '../../src/js/doc/psdblend.js';

const require = createRequire(import.meta.url);
let failures = 0, passes = 0;
const check = (c, msg) => { if (c) passes++; else { failures++; console.log('  FAIL:', msg); } };
const section = (s) => console.log('-', s);
const near = (a, b, e = 1e-6) => Math.abs(a - b) <= e;

// A W×H image with an opaque disc (or square) in the middle.
function shape(w, h, kind = 'disc', r = 20, color = [200, 40, 40]) {
  const im = F.makeImage(w, h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const inside = kind === 'disc' ? (x + 0.5 - w / 2) ** 2 + (y + 0.5 - h / 2) ** 2 < r * r : Math.abs(x + 0.5 - w / 2) < r && Math.abs(y + 0.5 - h / 2) < r;
    if (inside) { const o = (y * w + x) * 4; im.data[o] = color[0]; im.data[o + 1] = color[1]; im.data[o + 2] = color[2]; im.data[o + 3] = 255; }
  }
  return im;
}
const S = (im) => { const a = F.alphaOf(im); return { alpha: a, sdf: F.signedDistance(a, im.width, im.height), w: im.width, h: im.height }; };
const sum = (m) => { let s = 0; for (const v of m) s += v; return s; };
const at = (m, w, x, y) => m[y * w + x];
const alphaSum = (img) => { let s = 0; for (let i = 3; i < img.data.length; i += 4) s += img.data[i]; return s / 255; };
const centroid = (m, w) => { let sx = 0, sy = 0, s = 0; for (let i = 0; i < m.length; i++) { sx += (i % w) * m[i]; sy += Math.floor(i / w) * m[i]; s += m[i]; } return [sx / s, sy / s]; };
const allFinite = (m) => m.every((v) => Number.isFinite(v) && v >= -1e-6 && v <= 1 + 1e-6);

// ------------------------------------------------------------ model
section('model');
{
  const fx = F.defaultEffects();
  check(F.FX_KINDS.every((k) => k in fx), 'defaultEffects has every effect');
  check(F.MULTI_FX.every((k) => Array.isArray(fx[k]) && fx[k].length === 1), 'stackable effects are arrays with one instance');
  check(!F.hasEnabledEffects(fx), 'a default style has nothing enabled');
  // older single-object styles (Strata ≤ 0.3) are upgraded
  const old = { dropShadow: { enabled: true, color: '#000000', opacity: 75, angle: 120, distance: 8, spread: 0, size: 10, blend: 'multiply' }, stroke: { enabled: false, color: '#ff0000', opacity: 100, size: 3, position: 'outside' } };
  const n = F.normalizeEffects(old);
  check(Array.isArray(n.dropShadow) && n.dropShadow[0].enabled && n.dropShadow[0].contour?.points, 'normalizeEffects turns old objects into arrays and fills new fields');
  check(n.bevel && n.bevel.enabled === false && n.satin && n.patternOverlay, 'normalizeEffects adds the new effects switched off');
  check(F.hasEnabledEffects(n) && F.effectsActive(n), 'hasEnabledEffects sees an enabled instance');
  check(!F.effectsActive({ ...n, hidden: true }), 'Hide All Effects switches the style off');
  check(F.effectReach(n) >= 18, 'effectReach covers drop shadow size + distance (got ' + F.effectReach(n) + ')');
  const sc = F.scaleEffects(n, 200);
  check(sc.dropShadow[0].size === 20 && sc.dropShadow[0].distance === 16 && n.dropShadow[0].size === 10, 'Scale Effects doubles sizes and leaves the original alone');
  const bo = F.normalizeBlendOpts(null);
  check(F.compactBlendOpts(bo) === null, 'default blending options compact to null');
  bo.blendIf.gray.src = [0, 40, 255, 255];
  check(F.blendIfActive(bo) && F.compactBlendOpts(bo) === bo, 'a moved Blend If slider is kept');
  const bo2 = F.normalizeBlendOpts({ knockout: 'deep', channels: { g: false } });
  check(bo2.knockout === 'deep' && bo2.channels.r === true && bo2.channels.g === false && F.channelsRestricted(bo2), 'normalizeBlendOpts merges partial options');
}

// ------------------------------------------------------------ contours
section('contours');
{
  const lin = F.contourLUT({ points: [[0, 0], [255, 255]] });
  check(lin.every((v, i) => near(v, i / 255, 1e-4)), 'Linear contour is the identity');
  const cone = F.contourLUT(CONTOUR_PRESETS.find((c) => c.name === 'Cone'));
  check(near(cone[0], 0, 1e-3) && near(cone[128], 1, 1e-3) && near(cone[255], 0, 1e-3), 'Cone peaks in the middle');
  check(near(cone[64], 0.5, 0.02) && near(cone[192], 0.5, 0.02), 'Cone corner keeps both sides straight (got ' + cone[64].toFixed(3) + ', ' + cone[192].toFixed(3) + ')');
  const inv = F.contourLUT(CONTOUR_PRESETS.find((c) => c.name === 'Cone - Inverted'));
  check(inv.every((v, i) => near(v, 1 - cone[i], 0.01)), 'Cone - Inverted mirrors Cone');
  check(CONTOUR_PRESETS.every((c) => F.contourLUT(c).every((v) => v >= 0 && v <= 1)), 'every preset stays within 0..1');
  const aa = F.contourLUT(CONTOUR_PRESETS.find((c) => c.name === 'Sawtooth'), true), raw = F.contourLUT(CONTOUR_PRESETS.find((c) => c.name === 'Sawtooth'));
  check(Math.abs(aa[86] - aa[85]) < Math.abs(raw[86] - raw[85]), 'Anti-aliased softens a hard jump');
  const m = Float32Array.from([0, 0.25, 0.5, 0.75, 1]);
  F.applyContour(m, lin, 50);
  check(near(m[1], 0.25, 1e-3) && near(m[3], 0.75, 1e-3), 'applyContour with Range 50% and Linear changes nothing');
  const m2 = Float32Array.from([0.25]); F.applyContour(m2, lin, 25);
  check(m2[0] < 0.25, 'a smaller Range narrows the falloff');
  check(matchContour({ points: [[0, 0], [128, 255], [255, 0]] })?.name === 'Cone', 'a contour read from a file is matched back to its preset');
  check(F.isLinearContour({ points: [[0, 0], [255, 255]] }) && !F.isLinearContour(CONTOUR_PRESETS[1]), 'isLinearContour');
}

// ------------------------------------------------------------ distance and blur
section('distance and blur');
{
  const im = shape(64, 64, 'square', 10);
  const a = F.alphaOf(im), d = F.signedDistance(a, 64, 64);
  check(d[32 * 64 + 32] < -8 && d[32 * 64 + 32] > -11, 'centre of a 20px square is ~10px inside (got ' + d[32 * 64 + 32].toFixed(2) + ')');
  check(near(d[32 * 64 + 52], 10.5, 0.6), 'a pixel centre 10.5px right of the edge reads ~10.5 (got ' + d[32 * 64 + 52].toFixed(2) + ')');
  check(near(d[32 * 64 + 42], -0.5, 0.6) || near(d[32 * 64 + 41], -0.5, 0.6), 'the edge sits at ~0');
  const sq = F.squaredDistance(Uint8Array.from([1, 0, 0, 0, 0]), 5, 1);
  check(sq[4] === 16 && sq[2] === 4, 'squaredDistance in 1D');
  const imp = new Float32Array(41 * 41); imp[20 * 41 + 20] = 1;
  const b = F.blur(imp, 41, 41, 6);
  check(near(sum(b), 1, 1e-3), 'blur preserves the total');
  check(b[20 * 41 + 20] > b[20 * 41 + 26] && b[20 * 41 + 26] > 0, 'blur spreads but peaks at the centre');
  const sh = F.shift(imp, 41, 41, 3, -2);
  check(near(sh[18 * 41 + 23], 1, 1e-6), 'shift moves by whole pixels exactly');
  const g = F.grown(d, 3);
  check(g[32 * 64 + 44] > 0.9 && g[32 * 64 + 46] < 0.1, 'grown() expands the shape by the given distance');
}

// ------------------------------------------------------------ effect masks
section('effect masks');
{
  const im = shape(96, 96, 'disc', 22), s = S(im), W = 96;
  const ds = { ...F.defaultEffect('dropShadow'), enabled: true, distance: 10, size: 6, angle: 90, useGlobalLight: false };
  const m = F.dropShadowMask(s, ds, 90);
  check(allFinite(m), 'drop shadow mask is finite and in range');
  check(at(m, W, 48, 48 + 22 + 4) > 0.3 && at(m, W, 48, 48 - 22 - 4) < 0.05, 'light from above (90°) puts the shadow below');
  check(at(m, W, 48, 48) === 0, 'Layer Knocks Out Drop Shadow hides it under the layer');
  const m120 = F.dropShadowMask(s, { ...ds, knocksOut: false }, 120);
  const [cx, cy] = centroid(m120, W);
  check(cx > 48 && cy > 48, 'a 120° light pushes the shadow down and right (centroid ' + cx.toFixed(1) + ', ' + cy.toFixed(1) + ')');
  const spread = F.dropShadowMask(s, { ...ds, distance: 0, spread: 100, knocksOut: false }, 90);
  check(at(spread, W, 48 + 22 + 4, 48) > 0.95, 'Spread 100% makes a hard edge out to Size');

  const isd = F.innerShadowMask(s, { ...F.defaultEffect('innerShadow'), distance: 5, size: 3 }, 90);
  check(isd.every((v, i) => v <= s.alpha[i] + 1e-6), 'inner shadow stays inside the shape');
  check(at(isd, W, 48, 48 - 19) > at(isd, W, 48, 48 + 19), 'inner shadow falls on the side facing the light');

  const og = F.outerGlowMask(s, { ...F.defaultEffect('outerGlow'), size: 10 });
  check(at(og, W, 48 + 24, 48) > at(og, W, 48 + 30, 48) && at(og, W, 48 + 30, 48) > 0, 'outer glow fades away from the edge');
  check(at(og, W, 48, 48) === 0, 'outer glow is not drawn inside');
  const ogp = F.outerGlowMask(s, { ...F.defaultEffect('outerGlow'), size: 10, technique: 'precise' });
  check(at(ogp, W, 48 + 34, 48) === 0 && at(ogp, W, 48 + 26, 48) > 0.4, 'Precise glow ends exactly at Size');

  const ig = F.innerGlowMask(s, { ...F.defaultEffect('innerGlow'), size: 8 });
  check(at(ig, W, 48 + 20, 48) > at(ig, W, 48, 48), 'inner glow from the edge is strongest at the edge');
  const igc = F.innerGlowMask(s, { ...F.defaultEffect('innerGlow'), size: 8, source: 'center' });
  check(at(igc, W, 48, 48) > at(igc, W, 48 + 20, 48), 'inner glow from the center is strongest in the middle');

  const sat = F.satinMask(s, F.defaultEffect('satin'));
  check(allFinite(sat) && sat.every((v, i) => v <= s.alpha[i] + 1e-6), 'satin stays inside the shape');
  const satN = F.satinMask(s, { ...F.defaultEffect('satin'), invert: false });
  check(Math.abs(at(sat, W, 48, 48) + at(satN, W, 48, 48) - 1) < 0.02, 'Invert flips the satin');

  const so = F.strokeMask(s, { size: 4, position: 'outside' });
  check(at(so, W, 48 + 24, 48) > 0.9 && at(so, W, 48 + 28, 48) < 0.1 && at(so, W, 48, 48) === 0, 'outside stroke is a ring outside the edge');
  const si = F.strokeMask(s, { size: 4, position: 'inside' });
  check(at(si, W, 48 + 20, 48) > 0.9 && at(si, W, 48 + 24, 48) === 0 && at(si, W, 48, 48) === 0, 'inside stroke is a ring inside the edge');
  const sc = F.strokeMask(s, { size: 4, position: 'center' });
  check(at(sc, W, 48 + 21, 48) > 0.9 && at(sc, W, 48 + 23, 48) > 0.9 && at(sc, W, 48 + 26, 48) < 0.1, 'center stroke straddles the edge');
}

// ------------------------------------------------------------ bevel and emboss
section('bevel and emboss');
{
  const im = shape(96, 96, 'disc', 26), s = S(im), W = 96;
  const bv = { ...F.defaultEffect('bevel'), enabled: true, size: 8, useGlobalLight: false, angle: 90, altitude: 30 };
  const { highlight, shadow } = F.bevelMasks(s, bv, 90, 30);
  check(allFinite(highlight) && allFinite(shadow), 'bevel masks are finite and in range');
  check(at(highlight, W, 48, 48 - 23) > at(highlight, W, 48, 48 + 23), 'light from above lights the top edge');
  check(at(shadow, W, 48, 48 + 23) > at(shadow, W, 48, 48 - 23), 'and shades the bottom edge');
  check(at(highlight, W, 48, 48) < 0.02 && at(shadow, W, 48, 48) < 0.02, 'the flat top is left alone');
  check(at(highlight, W, 48, 48 - 30) === 0 && at(shadow, W, 48, 48 + 30) === 0, 'Inner Bevel stays inside');
  const down = F.bevelMasks(s, { ...bv, direction: 'down' }, 90, 30);
  check(at(down.shadow, W, 48, 48 - 23) > at(down.shadow, W, 48, 48 + 23), 'Direction Down swaps highlight and shadow');
  const outer = F.bevelMasks(s, { ...bv, style: 'outerBevel' }, 90, 30);
  check(sum(outer.highlight) + sum(outer.shadow) > 0 && at(outer.highlight, W, 48, 48 - 20) === 0, 'Outer Bevel is drawn outside the shape');
  for (const style of ['emboss', 'pillowEmboss']) {
    const r = F.bevelMasks(s, { ...bv, style }, 90, 30);
    check(sum(r.highlight) > 10 && sum(r.shadow) > 10, style + ' produces highlights and shadows');
  }
  const noStroke = F.bevelMasks(s, { ...bv, style: 'strokeEmboss' }, 90, 30);
  check(sum(noStroke.highlight) === 0, 'Stroke Emboss without a stroke draws nothing');
  const ring = F.strokeMask(s, { size: 6, position: 'outside' });
  const withStroke = F.bevelMasks(s, { ...bv, style: 'strokeEmboss' }, 90, 30, { stroke: ring });
  check(sum(withStroke.highlight) > 5, 'Stroke Emboss bevels the stroke');
  const deep = F.bevelMasks(s, { ...bv, depth: 300 }, 90, 30);
  check(sum(deep.highlight) > sum(highlight), 'more Depth gives stronger shading');
  const soft = F.bevelMasks(s, { ...bv, soften: 4 }, 90, 30);
  check(Math.max(...soft.highlight) < Math.max(...highlight), 'Soften blurs the shading');
  const chisel = F.bevelMasks(s, { ...bv, technique: 'chiselHard' }, 90, 30);
  check(sum(chisel.highlight) > 0, 'Chisel Hard produces shading');
  const tex = new Float32Array(96 * 96).map((_, i) => ((i % 7) < 3 ? 1 : 0));
  const textured = F.bevelMasks(s, { ...bv, textureEnabled: true }, 90, 30, { texture: tex });
  let flatTop = 0;
  for (let y = 43; y < 53; y++) for (let x = 43; x < 53; x++) flatTop += at(textured.highlight, W, x, y) + at(textured.shadow, W, x, y);
  check(flatTop > 0.5, 'Texture roughens the flat top (got ' + flatTop.toFixed(2) + ')');
  const contoured = F.bevelMasks(s, { ...bv, contourEnabled: true, contour: CONTOUR_PRESETS.find((c) => c.name === 'Ring') }, 90, 30);
  check(sum(contoured.highlight) !== sum(highlight), 'the Contour sub-option reshapes the bevel');
}

// ------------------------------------------------------------ fills
section('fills');
{
  const lut = F.stopsLUT([{ pos: 0, color: '#000000' }, { pos: 1, color: '#ffffff', alpha: 0.5 }]);
  check(lut[0] === 0 && lut[255 * 4] === 255 && lut[255 * 4 + 3] === 128, 'stopsLUT interpolates colour and opacity');
  const g = F.gradientImage(64, 8, { stops: [{ pos: 0, color: '#000000' }, { pos: 1, color: '#ffffff' }], angle: 0, type: 'linear', scale: 100 }, { x: 0, y: 0, w: 64, h: 8 });
  check(g.data[0] < 10 && g.data[63 * 4] > 245, 'linear gradient at 0° runs left to right');
  const g90 = F.gradientImage(8, 64, { stops: [{ pos: 0, color: '#000000' }, { pos: 1, color: '#ffffff' }], angle: 90, type: 'linear', scale: 100 }, { x: 0, y: 0, w: 8, h: 64 });
  check(g90.data[(63 * 8) * 4] < 10 && g90.data[0] > 245, 'linear gradient at 90° runs bottom to top');
  const rad = F.gradientImage(33, 33, { stops: [{ pos: 0, color: '#000000' }, { pos: 1, color: '#ffffff' }], type: 'radial', scale: 100 }, { x: 0, y: 0, w: 33, h: 33 });
  check(rad.data[(16 * 33 + 16) * 4] < 15 && rad.data[0] > 200, 'radial gradient starts at the centre');
  for (const type of ['angle', 'reflected', 'diamond']) {
    const im = F.gradientImage(16, 16, { stops: [{ pos: 0, color: '#000000' }, { pos: 1, color: '#ffffff' }], type, scale: 100, angle: 30 }, { x: 0, y: 0, w: 16, h: 16 });
    check(im.data.some((v, i) => i % 4 === 0 && v > 100) && im.data.some((v, i) => i % 4 === 0 && v < 100), type + ' gradient varies');
  }
  check(PATTERN_PRESETS.length >= 8 && PATTERN_PRESETS.every((p) => { const q = getPattern(p.id); return q && q.data.length === q.width * q.height * 4; }), 'every built-in pattern generates');
  check(getPattern('no-such-pattern') === null, 'unknown pattern ids give null');
  const chk = getPattern('strata-checker');
  const tile = F.patternImage(32, 32, chk, 100, 0, 0);
  check(tile.data[0] === chk.data[0] && tile.data[(16 * 32 + 16) * 4] === chk.data[0], 'pattern tiles from the origin');
  const off = F.patternImage(32, 32, chk, 100, 8, 0);
  check(off.data[0] !== tile.data[0], 'a region offset reads the pattern at document coordinates');
  const big = F.patternImage(64, 64, chk, 200, 0, 0);
  check(big.data[(0 * 64 + 15) * 4] === big.data[0] && big.data[(0 * 64 + 17) * 4] !== big.data[0], 'Scale 200% doubles the tiles');
}

// ------------------------------------------------------------ blend if
section('blend if');
{
  check(F.rangeWeight(100, [0, 0, 255, 255]) === 1, 'default range passes everything');
  check(F.rangeWeight(10, [20, 20, 255, 255]) === 0 && F.rangeWeight(30, [20, 20, 255, 255]) === 1, 'black slider cuts values below it');
  check(near(F.rangeWeight(30, [20, 40, 255, 255]), 0.5), 'a split slider fades between its halves');
  check(F.rangeWeight(250, [0, 0, 200, 200]) === 0 && near(F.rangeWeight(225, [0, 0, 200, 250]), 0.5), 'white slider cuts values above it, split fades');
  const src = F.makeImage(4, 1), dst = F.makeImage(4, 1);
  [0, 64, 192, 255].forEach((v, i) => { src.data.set([v, v, v, 255], i * 4); dst.data.set([255 - v, 255 - v, 255 - v, 255], i * 4); });
  const bi = F.normalizeBlendOpts(null).blendIf;
  bi.gray.src = [100, 100, 255, 255];
  let w = F.blendIfWeights(src, dst, bi);
  check(w[0] === 0 && w[1] === 0 && w[2] === 1 && w[3] === 1, 'This Layer hides dark pixels of the layer');
  bi.gray.src = [0, 0, 255, 255]; bi.gray.dst = [0, 0, 128, 128];
  w = F.blendIfWeights(src, dst, bi);
  check(w[0] === 0 && w[3] === 1, 'Underlying Layer hides the layer over bright pixels beneath');
  const red = F.normalizeBlendOpts(null).blendIf; red.r.src = [0, 0, 100, 100];
  const rs = F.makeImage(1, 1); rs.data.set([200, 0, 0, 255]);
  check(F.blendIfWeights(rs, F.makeImage(1, 1), red)[0] === 0, 'per-channel ranges use that channel');
}

// ------------------------------------------------------------ whole style
section('whole style');
{
  const im = shape(80, 80, 'disc', 18);
  const fx = F.defaultEffects();
  for (const k of F.FX_KINDS) for (const e of F.effectList(fx, k)) e.enabled = true;
  fx.bevel.textureEnabled = true;
  const t0 = Date.now();
  const r = F.computeLayerEffects(im, fx, { ox: 0, oy: 0 });
  const ms = Date.now() - t0;
  const kinds = [...r.below, ...r.interior, ...r.above].map((e) => e.kind);
  check(JSON.stringify(r.below.map((e) => e.kind)) === '["dropShadow","outerGlow"]', 'below the layer: drop shadow then outer glow');
  check(JSON.stringify(r.interior.map((e) => e.kind)) === '["patternOverlay","gradientOverlay","colorOverlay","satin","innerGlow"]', 'interior order follows Photoshop (got ' + r.interior.map((e) => e.kind) + ')');
  check(JSON.stringify(r.above.map((e) => e.kind)) === '["innerShadow","stroke","bevelShadow","bevelHighlight"]', 'above: inner shadow, stroke, then bevel on top');
  check([...r.below, ...r.interior, ...r.above].every((e) => e.image.width === 80 && e.image.data.length === 80 * 80 * 4 && e.opacity >= 0 && e.opacity <= 1), 'every effect layer is region sized with opacity 0..1');
  check(kinds.every((k) => alphaSum([...r.below, ...r.interior, ...r.above].find((e) => e.kind === k).image) > 1), 'every enabled effect draws something');
  check(ms < 4000, 'all effects on 80×80 in ' + ms + ' ms');
  // two drop shadows: the first listed is drawn on top (last)
  const two = F.defaultEffects();
  two.dropShadow = [{ ...F.defaultEffect('dropShadow'), enabled: true, color: '#ff0000' }, { ...F.defaultEffect('dropShadow'), enabled: true, color: '#0000ff' }];
  const r2 = F.computeLayerEffects(im, two, {});
  check(r2.below.length === 2 && r2.below[1].image.data[r2.below[1].image.data.findIndex((v, i) => i % 4 === 3 && v > 0) - 3] === 255, 'stacked drop shadows render bottom instance first');
  // global light drives shadows that use it
  const gl = F.defaultEffects(); gl.dropShadow[0].enabled = true; gl.dropShadow[0].useGlobalLight = true; gl.dropShadow[0].distance = 12;
  const left = F.computeLayerEffects(im, gl, { globalLight: { angle: 0, altitude: 30 } }).below[0].image;
  const right = F.computeLayerEffects(im, gl, { globalLight: { angle: 180, altitude: 30 } }).below[0].image;
  check(left.data[(40 * 80 + 40 - 26) * 4 + 3] > right.data[(40 * 80 + 40 - 26) * 4 + 3], 'Use Global Light follows the document light angle');
  // hidden style draws nothing
  check(F.computeLayerEffects(im, { ...fx, hidden: true }, {}).below.length === 0, 'a hidden style draws nothing');
  // missing pattern is reported and replaced
  const mp = F.defaultEffects(); mp.patternOverlay.enabled = true; mp.patternOverlay.pattern = { id: 'from-photoshop', name: 'Their Pattern' };
  const r3 = F.computeLayerEffects(im, mp, {});
  check(r3.missing.includes('Their Pattern') && r3.interior.length === 1, 'an unknown pattern is reported and drawn with a placeholder');
  // Transparency Shapes Layer off: overlays fill the region
  const co = F.defaultEffects(); co.colorOverlay[0].enabled = true;
  const full = F.computeLayerEffects(im, co, { transparencyShapes: false }).interior[0].image;
  check(alphaSum(full) > 80 * 80 - 1, 'Transparency Shapes Layer off makes overlays ignore transparency');
  // presets apply cleanly
  check(STYLE_PRESETS.length >= 10 && STYLE_PRESETS.every((p) => F.hasEnabledEffects(F.normalizeEffects(p.effects))), 'every style preset has enabled effects');
  check(STYLE_PRESETS.every((p) => { const n = F.normalizeEffects(p.effects); const rr = F.computeLayerEffects(im, n, {}); return rr.below.length + rr.interior.length + rr.above.length > 0; }), 'every style preset renders');
}

// ------------------------------------------------------------ PSD Blend If
section('PSD Blend If');
{
  const P = require('ag-psd');
  const px = (w, h, v) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4).fill(v) });
  const file = {
    width: 16, height: 16, channels: 4,
    children: [
      { name: 'Bottom', imageData: px(16, 16, 200), left: 0, top: 0 },
      { name: 'Group', opened: true, children: [{ name: 'Inside', imageData: px(4, 4, 100), left: 2, top: 2 }] },
      { name: 'Top', imageData: px(8, 8, 50), left: 4, top: 4 },
    ],
  };
  const bytes = new Uint8Array(P.writePsd(file, { noBackground: true }));
  const secs = findBlendRangeSections(bytes);
  const flat = flattenForRecords(file.children);
  check(secs && secs.length === flat.length && flat.length === 5, 'record walker finds every layer record including the group end marker (' + (secs && secs.length) + ')');
  check(secs.every((s) => s.length === 40), 'ag-psd leaves room for gray + four channels when channels = 4');
  const before = readBlendRanges(bytes);
  check(before.every((r) => r.gray.src.join() === '0,0,255,255' && r.b.dst.join() === '0,0,255,255'), 'ag-psd writes default ranges');
  const list = flat.map((l) => (l && l.name === 'Inside' ? { gray: { src: [10, 30, 200, 240], dst: [0, 0, 255, 255] }, r: { src: [0, 0, 255, 255], dst: [5, 5, 250, 250] }, g: { src: [0, 0, 255, 255], dst: [0, 0, 255, 255] }, b: { src: [0, 0, 255, 255], dst: [0, 0, 255, 255] } } : null));
  const len = bytes.length;
  check(writeBlendRanges(bytes, list) === 1 && bytes.length === len, 'writeBlendRanges patches one record in place');
  const after = readBlendRanges(bytes);
  const k = flat.findIndex((l) => l && l.name === 'Inside');
  check(after[k].gray.src.join() === '10,30,200,240' && after[k].r.dst.join() === '5,5,250,250', 'patched ranges read back');
  check(after.every((r, i) => i === k || r.gray.src.join() === '0,0,255,255'), 'other records are untouched');
  let reread = null;
  try { reread = P.readPsd(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), { skipCompositeImageData: true, skipLayerImageData: true }); } catch (e) { console.log('   ', e.message); }
  check(reread && reread.children.length === 3 && reread.children[1].children[0].name === 'Inside', 'the patched file still opens');
  check(writeBlendRanges(bytes, list.slice(1)) === 0, 'a list that does not match the records is refused');
  check(findBlendRangeSections(new Uint8Array(10)) === null, 'non-PSD bytes are rejected');
}

console.log(`\n${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
