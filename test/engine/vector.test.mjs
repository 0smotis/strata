// Node tests for src/js/engine/vector.js and src/js/engine/customshapes.js
// Run: node test/engine/vector.test.mjs (after `npm run vendor`, which `npm test` does for you)
import {
  rectRadii, liveToSubpath, liveFromData, shapeDataSubpaths, polygonVertices, roundPolygon, components, isCompound,
  flattenSubpath, componentGeometry, booleanGeometry, geometryToSubpaths, mergeComponents, geometryArea, subpathsBounds,
  mapSubpaths, translateSubpaths, fitSubpathsToBox, curvatureSubpath, alignOffsets, distributeOffsets, unionRect,
  parseSvgPath, STROKE_PRESETS, PATH_OPS, reconcileLive, appendComponent,
} from '../../src/js/engine/vector.js';
import { CUSTOM_SHAPE_GROUPS, ALL_CUSTOM_SHAPES, findCustomShape } from '../../src/js/engine/customshapes.js';

let failures = 0, passes = 0;
const check = (c, msg) => { if (c) passes++; else { failures++; console.log('  FAIL:', msg); } };
const section = (s) => console.log('-', s);
const near = (a, b, e = 1e-6) => Math.abs(a - b) <= e;

const rect = (x, y, w, h, op) => { const s = liveToSubpath({ shape: 'rect', x, y, w, h, radii: [0, 0, 0, 0] }); if (op) s.op = op; return s; };
const area = (sp, tol = 0.05) => geometryArea(booleanGeometry(sp, { tol }));

section('rectangles and corner radii');
{
  const s = liveToSubpath({ shape: 'rect', x: 10, y: 20, w: 100, h: 50, radii: [0, 0, 0, 0] });
  check(s.closed && s.pts.length === 4, 'square rect has 4 corner anchors');
  check(s.pts[0].x === 10 && s.pts[0].y === 20 && s.pts[2].x === 110 && s.pts[2].y === 70, 'rect corners are at the box');
  check(s.live && s.live.shape === 'rect' && s.live.w === 100, 'rect keeps its live parameters');
  const r = liveToSubpath({ shape: 'rect', x: 0, y: 0, w: 100, h: 100, radii: [20, 0, 10, 0] });
  check(r.pts.length === 2 + 1 + 2 + 1, 'two rounded corners add two anchors each, square corners one');
  check(near(area([r]), 100 * 100 - (1 - Math.PI / 4) * (400 + 100), 2), 'rounded rect area matches circle maths');
  const big = rectRadii({ w: 100, h: 40, radii: [40, 40, 40, 40] });
  check(big.every(v => near(v, 20)), 'radii larger than the box scale down together (got ' + big + ')');
  check(rectRadii({ w: 10, h: 10, radius: 3 }).every(v => v === 3), 'legacy single radius applies to all corners');
  const neg = liveToSubpath({ shape: 'rect', x: 50, y: 50, w: -20, h: -10, radii: [0, 0, 0, 0] });
  const b = subpathsBounds([neg]);
  check(near(b.x, 30) && near(b.y, 40) && near(b.w, 20) && near(b.h, 10), 'negative width and height are normalised');
}

section('ellipses, polygons, stars, lines');
{
  const e = liveToSubpath({ shape: 'ellipse', x: 0, y: 0, w: 200, h: 100 });
  check(e.pts.length === 4 && e.pts.every(p => p.smooth), 'ellipse has 4 smooth anchors');
  check(near(area([e]), Math.PI * 100 * 50, 60), 'ellipse area is close to πab (' + area([e]).toFixed(1) + ')');
  const v = polygonVertices(0, 0, 100, 100, 6);
  check(v.length === 6 && near(v[0].x, 50) && near(v[0].y, 0), 'hexagon starts at the top centre');
  const star = polygonVertices(0, 0, 100, 100, 5, 0.5);
  check(star.length === 10 && near(Math.hypot(star[1].x - 50, star[1].y - 50), 25), 'star inner vertices sit at the indent ratio');
  const tri = liveToSubpath({ shape: 'triangle', x: 0, y: 0, w: 100, h: 100 });
  check(tri.pts.length === 3, 'triangle has 3 anchors');
  const rt = liveToSubpath({ shape: 'triangle', x: 0, y: 0, w: 100, h: 100, cornerRadius: 10 });
  check(rt.pts.length === 6 && area([rt]) < area([tri]), 'rounded triangle has 6 anchors and less area');
  const rp = roundPolygon([{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }, { x: 0, y: 10 }], 100);
  check(near(area([rp], 0.01), Math.PI * 25, 0.6), 'huge corner radius on a square clamps to a circle (' + area([rp], 0.01).toFixed(2) + ')');
  const ln = liveToSubpath({ shape: 'line', x: 5, y: 5, w: 10, h: 0 });
  check(!ln.closed && ln.pts.length === 2 && ln.pts[1].x === 15, 'line is an open two-point subpath');
  check(area([ln]) === 0, 'an open line encloses no area');
}

section('legacy single-shape layers');
{
  const live = liveFromData({ shape: 'rect', w: 40, h: 30, radius: 5 });
  check(live.x === 0 && live.radii.join() === '5,5,5,5', 'legacy radius becomes four radii');
  const sp = shapeDataSubpaths({ shape: 'star', w: 100, h: 100, sides: 5, inner: 0.4 });
  check(sp.length === 1 && sp[0].pts.length === 10, 'legacy star data gives a 10-anchor subpath');
  check(shapeDataSubpaths({ shape: 'polygon', w: 100, h: 100, sides: 6, inner: 0.5 })[0].pts.length === 6, 'old polygon layers ignore their unused inner value');
  check(shapeDataSubpaths({ shape: 'polygon', w: 100, h: 100, sides: 6, starRatio: 0.5 })[0].pts.length === 12, 'polygon star ratio makes a star');
  const p = shapeDataSubpaths({ shape: 'path', subpaths: [rect(0, 0, 1, 1)] });
  check(p.length === 1, 'path data passes its subpaths through');
}

section('components');
{
  const legacy = [rect(0, 0, 10, 10), rect(20, 0, 10, 10)];
  check(components(legacy).length === 1 && !isCompound(legacy), 'subpaths without ops form one component');
  const c = components([rect(0, 0, 10, 10, 'combine'), rect(5, 0, 10, 10, 'subtract'), rect(0, 0, 1, 1)]);
  check(c.length === 2 && c[1].op === 'subtract' && c[1].subpaths.length === 2, 'an op starts a component; later subpaths join it');
  const legacy2 = [rect(0, 0, 10, 10), rect(20, 0, 10, 10)];
  appendComponent(legacy2, [rect(5, 0, 10, 10), rect(50, 50, 1, 1, 'subtract')], 'subtract');
  const cc = components(legacy2);
  check(cc.length === 2 && cc[0].subpaths.length === 2 && cc[1].op === 'subtract' && cc[1].subpaths.length === 2, 'appendComponent keeps old subpaths together and adds one component');
  appendComponent(legacy2, [rect(0, 0, 1, 1)], 'combine');
  check(components(legacy2).length === 3, 'a later combine is its own component');
  check(PATH_OPS.join() === 'combine,subtract,intersect,exclude', 'path operation names');
}

section('path operations');
{
  const A = () => rect(0, 0, 100, 100, 'combine'), B = (op) => rect(50, 50, 100, 100, op);
  check(near(area([A(), B('combine')]), 17500, 1e-6), 'combine (union) area');
  check(near(area([A(), B('subtract')]), 7500, 1e-6), 'subtract front shape area');
  check(near(area([A(), B('intersect')]), 2500, 1e-6), 'intersect shape areas');
  check(near(area([A(), B('exclude')]), 15000, 1e-6), 'exclude overlapping shapes');
  check(area([rect(0, 0, 10, 10, 'subtract')]) === 0, 'a lone subtract component leaves nothing');
  // even-odd component makes a hole, non-zero component is the union of its rings
  const outer = rect(0, 0, 100, 100), inner = rect(25, 25, 50, 50);
  check(near(geometryArea(componentGeometry({ rule: 'evenodd', subpaths: [outer, inner] })), 7500), 'even-odd component has a hole');
  check(near(geometryArea(componentGeometry({ rule: 'nonzero', subpaths: [outer, inner] })), 10000), 'non-zero component fills the inner ring');
  const merged = mergeComponents([A(), B('subtract')]);
  check(merged.length === 1 && merged[0].pts.length === 6, 'merge gives one L-shaped subpath with 6 corners (got ' + merged.map(s => s.pts.length) + ')');
  check(merged[0].op === 'combine' && merged[0].rule === 'evenodd' && !merged[0].live, 'merged subpath is a plain even-odd component');
  check(near(area(merged), 7500, 1e-6), 'merged shape keeps the area');
  const donut = mergeComponents([liveToSubpath({ shape: 'ellipse', x: 0, y: 0, w: 100, h: 100 }), Object.assign(liveToSubpath({ shape: 'ellipse', x: 25, y: 25, w: 50, h: 50 }), { op: 'subtract' })]);
  check(donut.length === 2, 'merging a subtracted circle keeps a hole ring');
  check(near(area(donut, 0.05), Math.PI * (2500 - 625), 25), 'donut area');
  const keepLine = mergeComponents([A(), liveToSubpath({ shape: 'line', x: 0, y: 0, w: 10, h: 10 })]);
  check(keepLine.some(s => !s.closed), 'open subpaths survive a merge');
  check(geometryToSubpaths([]).length === 0, 'empty geometry gives no subpaths');
}

section('flattening');
{
  const e = liveToSubpath({ shape: 'ellipse', x: 0, y: 0, w: 1000, h: 1000 });
  const fine = flattenSubpath(e, 0.1), coarse = flattenSubpath(e, 5);
  check(fine.length > coarse.length, 'smaller tolerance gives more points');
  const maxErr = Math.max(...fine.map(p => Math.abs(Math.hypot(p.x - 500, p.y - 500) - 500)));
  check(maxErr < 0.6, 'flattened circle stays near the radius (Bézier approximation included), err ' + maxErr.toFixed(3));
  check(flattenSubpath(rect(0, 0, 5, 5)).length === 4, 'straight closed subpath flattens to its corners');
}

section('transforms');
{
  const s = rect(0, 0, 10, 10, 'combine');
  const t = translateSubpaths([s], 5, 7)[0];
  check(t.pts[0].x === 5 && t.pts[0].y === 7 && t.live.x === 5 && t.live.y === 7, 'translate moves anchors and the live box');
  check(t.op === 'combine', 'translate keeps the op');
  const r = mapSubpaths([s], (q) => ({ x: -q.y, y: q.x }))[0];
  check(!r.live, 'a rotation drops live parameters');
  const f = fitSubpathsToBox(parseSvgPath('M0 0 H100 V50 H0 Z'), 10, 10, 20, 40);
  const b = subpathsBounds(f);
  check(near(b.x, 10) && near(b.y, 10) && near(b.w, 20) && near(b.h, 40), 'fit to box scales to the box');
  check(s.pts[0].x === 0, 'transforms do not mutate their input');
}

section('live parameters after editing');
{
  const moved = translateSubpaths([rect(0, 0, 10, 10)], 3, 4).map(s => { delete s.live.x; return s; });
  const a = rect(0, 0, 10, 10); for (const p of a.pts) { p.x += 3; p.y += 4; }
  reconcileLive([a]);
  check(a.live && a.live.x === 3 && a.live.y === 4, 'moving every anchor updates the live box');
  const b = rect(0, 0, 10, 10); b.pts[2].x += 5; reconcileLive([b]);
  check(!b.live, 'moving one anchor drops the live parameters');
  const c = rect(0, 0, 10, 10); c.pts.pop(); reconcileLive([c]);
  check(!c.live, 'deleting an anchor drops the live parameters');
  check(moved.length === 1, 'translate helper output');
}

section('Curvature Pen');
{
  const sp = curvatureSubpath([{ x: 0, y: 0 }, { x: 50, y: 50 }, { x: 100, y: 0 }], false);
  check(!sp.pts[0].out && !sp.pts[2].in, 'open path ends get no handles');
  const m = sp.pts[1];
  check(m.smooth && near(m.in.y, 50) && near(m.out.y, 50), 'middle point handles are horizontal (parallel to the neighbour chord)');
  check(near(m.out.x - m.x, Math.hypot(50, 50) / 3), 'handle length is a third of the distance to the neighbour');
  const corner = curvatureSubpath([{ x: 0, y: 0 }, { x: 50, y: 50, corner: true }, { x: 100, y: 0 }], false);
  check(!corner.pts[1].in && !corner.pts[1].out && corner.pts[1].corner, 'corner points have no handles');
  const closed = curvatureSubpath([{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }, { x: 0, y: 100 }], true);
  check(closed.closed && closed.pts.every(p => p.smooth), 'closed curvature path is smooth everywhere');
  const flat = flattenSubpath(closed, 0.5);
  const hitsAll = [[0, 0], [100, 0], [100, 100], [0, 100]].every(([x, y]) => flat.some(p => near(p.x, x, 1e-6) && near(p.y, y, 1e-6)));
  check(hitsAll, 'the curve passes through every clicked point');
}

section('align and distribute');
{
  const rs = [{ x: 0, y: 0, w: 10, h: 10 }, { x: 30, y: 5, w: 20, h: 10 }, { x: 70, y: 40, w: 10, h: 30 }];
  const ref = unionRect(rs);
  check(ref.x === 0 && ref.y === 0 && ref.w === 80 && ref.h === 70, 'union of rects');
  const L = alignOffsets(rs, 'left', ref);
  check(L[0].dx === 0 && L[1].dx === -30 && L[2].dx === -70 && L.every(o => o.dy === 0), 'align left edges');
  const V = alignOffsets(rs, 'vcenter', ref);
  check(V[0].dy === 30 && V[2].dy === -20, 'align vertical centers');
  const B = alignOffsets(rs, 'bottom', { x: 0, y: 0, w: 100, h: 100 });
  check(B[1].dy === 85, 'align bottom edges to a reference box');
  const H = distributeOffsets(rs, 'hcenter');
  // centres 5, 40, 75 -> already even
  check(H.every(o => near(o.dx, 0)), 'evenly spaced centres stay put');
  const uneven = [{ x: 0, y: 0, w: 10, h: 10 }, { x: 20, y: 0, w: 10, h: 10 }, { x: 90, y: 0, w: 10, h: 10 }];
  const D = distributeOffsets(uneven, 'left');
  check(near(D[1].dx, 25) && D[0].dx === 0 && D[2].dx === 0, 'distribute left edges between the outermost');
  const S = distributeOffsets([{ x: 0, y: 0, w: 10, h: 10 }, { x: 12, y: 0, w: 30, h: 10 }, { x: 90, y: 0, w: 10, h: 10 }], 'hspace');
  check(near(S[1].dx, 23), 'distribute horizontal spacing makes equal gaps (' + S[1].dx + ')');
  const VS = distributeOffsets([{ x: 0, y: 100, w: 1, h: 10 }, { x: 0, y: 0, w: 1, h: 10 }, { x: 0, y: 20, w: 1, h: 10 }], 'vspace');
  check(near(VS[2].dy, 30) && VS[0].dy === 0 && VS[1].dy === 0, 'vertical spacing works on unsorted input');
  check(distributeOffsets(rs.slice(0, 2), 'left').every(o => o.dx === 0 && o.dy === 0), 'fewer than three rects do nothing');
}

section('SVG path data');
{
  const sp = parseSvgPath('M10 10 L20 10 L20 20 Z m5 5 h2 v2 h-2 z');
  check(sp.length === 2 && sp[0].closed && sp[0].pts.length === 3 && sp[1].pts.length === 4, 'absolute and relative commands');
  check(sp[1].pts[0].x === 15 && sp[1].pts[2].x === 17 && sp[1].pts[2].y === 17, 'relative moveto after close starts from the subpath start');
  const c = parseSvgPath('M0 0 C10 0 20 10 20 20 S30 40 40 40');
  check(c[0].pts.length === 3 && c[0].pts[1].out && near(c[0].pts[1].out.x, 20) && near(c[0].pts[1].out.y, 30), 'S reflects the previous control point');
  const q = parseSvgPath('M0 0 Q50 100 100 0');
  check(near(q[0].pts[0].out.y, 200 / 3) && near(q[0].pts[1].in.y, 200 / 3), 'quadratic curves become cubics');
  const closedCurve = parseSvgPath('M0 0 C0 10 10 10 10 0 C10 -10 0 -10 0 0 Z');
  check(closedCurve[0].pts.length === 2 && closedCurve[0].pts[0].in, 'a curve that ends on its start merges into the first anchor');
  let threw = false; try { parseSvgPath('M0 0 A5 5 0 0 1 10 10'); } catch { threw = true; }
  check(threw, 'arcs are rejected');
}

section('custom shape library');
{
  check(CUSTOM_SHAPE_GROUPS.length >= 5 && ALL_CUSTOM_SHAPES.length >= 30, ALL_CUSTOM_SHAPES.length + ' shapes in ' + CUSTOM_SHAPE_GROUPS.length + ' groups');
  const ids = new Set(ALL_CUSTOM_SHAPES.map(s => s.id));
  check(ids.size === ALL_CUSTOM_SHAPES.length, 'shape ids are unique');
  for (const s of ALL_CUSTOM_SHAPES) {
    let sp; try { sp = parseSvgPath(s.d); } catch (e) { check(false, s.id + ' parses: ' + e.message); continue; }
    const b = subpathsBounds(sp);
    check(sp.length && sp.every(x => x.closed), s.id + ' is made of closed subpaths');
    check(b && b.x >= -0.5 && b.y >= -0.5 && b.x + b.w <= 100.5 && b.y + b.h <= 100.5 && b.w > 40 && b.h > 40, s.id + ' fits the 100 box (' + JSON.stringify(b) + ')');
    const comp = { rule: 'evenodd', subpaths: sp };
    check(geometryArea(componentGeometry(comp, 0.2)) > 300, s.id + ' has area');
  }
  const ringArea = geometryArea(componentGeometry({ rule: 'evenodd', subpaths: parseSvgPath(findCustomShape('ring').d) }, 0.05));
  check(near(ringArea, Math.PI * (48 * 48 - 30 * 30), 15), 'ring has a hole (' + ringArea.toFixed(0) + ')');
  check(findCustomShape('nope') === null && findCustomShape('mine', [{ id: 'mine' }]).id === 'mine', 'lookup includes user shapes');
}

section('stroke presets');
{
  check(STROKE_PRESETS.map(p => p.name).join() === 'Solid,Dashed,Dotted', 'preset names');
  check(STROKE_PRESETS[2].lineCap === 'round' && STROKE_PRESETS[2].dashes[0] === 0, 'dotted uses zero-length dashes with round caps');
}

console.log(`\n${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
