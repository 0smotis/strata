// Vector geometry for shape layers and paths. Pure: no DOM, no canvas, no globals.
//
// A subpath is { closed, pts: [{ x, y, in: {x,y}|null, out: {x,y}|null, smooth }] } with absolute handles, the same
// model as doc/paths.js. Shape layers add three optional fields to a subpath:
//   op    'combine' | 'subtract' | 'intersect' | 'exclude'. A subpath with an op starts a new path component; a subpath
//         without one belongs to the component before it (this is how PSD path records group components too).
//   rule  'nonzero' | 'evenodd', the fill rule inside the component (taken from the component's first subpath).
//   live  live shape parameters ({ shape, x, y, w, h, radii, sides, inner, cornerRadius }), kept while the subpath
//         still matches them so the Properties panel can edit the shape. Editing anchors drops it.
import polygonClipping from '../../vendor/polygon-clipping.mjs';

export const PATH_OPS = ['combine', 'subtract', 'intersect', 'exclude'];
const KAPPA = 0.5522847498;

const anchor = (x, y) => ({ x, y, in: null, out: null, smooth: false });
const clone = (v) => JSON.parse(JSON.stringify(v));

// ---------- live shapes ----------

// Rectangle corner radii in Photoshop's order: top left, top right, bottom right, bottom left.
export function rectRadii(live) {
  const r = Array.isArray(live.radii) ? live.radii : [live.radius || 0, live.radius || 0, live.radius || 0, live.radius || 0];
  const w = Math.abs(live.w), h = Math.abs(live.h);
  let out = r.map(v => Math.max(0, Number(v) || 0));
  // scale all radii down together when neighbours would overlap (the same rule as CSS border-radius)
  const f = Math.min(1, w / Math.max(1e-9, out[0] + out[1]), w / Math.max(1e-9, out[3] + out[2]), h / Math.max(1e-9, out[0] + out[3]), h / Math.max(1e-9, out[1] + out[2]));
  if (f < 1) out = out.map(v => v * f);
  return out;
}

function rectSubpath(x, y, w, h, radii) {
  const x0 = Math.min(x, x + w), y0 = Math.min(y, y + h), x1 = Math.max(x, x + w), y1 = Math.max(y, y + h);
  const [tl, tr, br, bl] = radii;
  if (tl + tr + br + bl <= 0) return { closed: true, pts: [anchor(x0, y0), anchor(x1, y0), anchor(x1, y1), anchor(x0, y1)] };
  const pts = [];
  const corner = (r, ax, ay, bx, by, cx, cy) => {
    // a corner from point a (on the incoming edge) to point b (on the outgoing edge) around corner c
    if (r <= 0) { pts.push(anchor(cx, cy)); return; }
    pts.push({ x: ax, y: ay, in: null, out: { x: ax + (cx - ax) * KAPPA, y: ay + (cy - ay) * KAPPA }, smooth: false });
    pts.push({ x: bx, y: by, in: { x: bx + (cx - bx) * KAPPA, y: by + (cy - by) * KAPPA }, out: null, smooth: false });
  };
  corner(tl, x0, y0 + tl, x0 + tl, y0, x0, y0);
  corner(tr, x1 - tr, y0, x1, y0 + tr, x1, y0);
  corner(br, x1, y1 - br, x1 - br, y1, x1, y1);
  corner(bl, x0 + bl, y1, x0, y1 - bl, x0, y1);
  return { closed: true, pts };
}

function ellipseSubpath(x, y, w, h) {
  const cx = x + w / 2, cy = y + h / 2, rx = Math.abs(w) / 2, ry = Math.abs(h) / 2, kx = rx * KAPPA, ky = ry * KAPPA;
  return { closed: true, pts: [
    { x: cx, y: cy - ry, in: { x: cx - kx, y: cy - ry }, out: { x: cx + kx, y: cy - ry }, smooth: true },
    { x: cx + rx, y: cy, in: { x: cx + rx, y: cy - ky }, out: { x: cx + rx, y: cy + ky }, smooth: true },
    { x: cx, y: cy + ry, in: { x: cx + kx, y: cy + ry }, out: { x: cx - kx, y: cy + ry }, smooth: true },
    { x: cx - rx, y: cy, in: { x: cx - rx, y: cy + ky }, out: { x: cx - rx, y: cy - ky }, smooth: true },
  ] };
}

// Polygon vertices inscribed in the box, first vertex at the top. inner < 1 makes a star with that indent ratio.
export function polygonVertices(x, y, w, h, sides, inner = 1) {
  const n = Math.max(3, Math.round(sides || 5)), star = inner < 1, k = star ? n * 2 : n, out = [];
  const cx = x + w / 2, cy = y + h / 2, rx = w / 2, ry = h / 2;
  for (let i = 0; i < k; i++) {
    const a = -Math.PI / 2 + i * 2 * Math.PI / k, f = star && i % 2 ? inner : 1;
    out.push({ x: cx + Math.cos(a) * rx * f, y: cy + Math.sin(a) * ry * f });
  }
  return out;
}

// Round each corner of a closed polygon with radius r (clamped so neighbouring arcs never overlap).
export function roundPolygon(verts, r) {
  const n = verts.length;
  if (!(r > 0)) return { closed: true, pts: verts.map(v => anchor(v.x, v.y)) };
  const pts = [];
  for (let i = 0; i < n; i++) {
    const p = verts[i], a = verts[(i - 1 + n) % n], b = verts[(i + 1) % n];
    const la = Math.hypot(a.x - p.x, a.y - p.y), lb = Math.hypot(b.x - p.x, b.y - p.y);
    const ua = { x: (a.x - p.x) / la, y: (a.y - p.y) / la }, ub = { x: (b.x - p.x) / lb, y: (b.y - p.y) / lb };
    const ang = Math.acos(Math.max(-1, Math.min(1, ua.x * ub.x + ua.y * ub.y)));
    // distance from the vertex to the tangent points for a circle of radius r
    let d = r / Math.tan(ang / 2);
    d = Math.min(d, la / 2, lb / 2);
    const rr = d * Math.tan(ang / 2);
    const s = { x: p.x + ua.x * d, y: p.y + ua.y * d }, e = { x: p.x + ub.x * d, y: p.y + ub.y * d };
    // cubic approximation of the arc between s and e
    const sweep = Math.PI - ang, hl = 4 / 3 * Math.tan(sweep / 4) * rr;
    pts.push({ x: s.x, y: s.y, in: null, out: { x: s.x - ua.x * hl, y: s.y - ua.y * hl }, smooth: false });
    pts.push({ x: e.x, y: e.y, in: { x: e.x - ub.x * hl, y: e.y - ub.y * hl }, out: null, smooth: false });
  }
  return { closed: true, pts };
}

// The subpath for a live shape. Lines are open two-point subpaths.
export function liveToSubpath(live) {
  const { x = 0, y = 0, w = 1, h = 1 } = live;
  let sp;
  if (live.shape === 'ellipse') sp = ellipseSubpath(x, y, w, h);
  else if (live.shape === 'line') sp = { closed: false, pts: [anchor(x, y), anchor(x + w, y + h)] };
  else if (live.shape === 'polygon' || live.shape === 'star' || live.shape === 'triangle') {
    const sides = live.shape === 'triangle' ? 3 : live.sides;
    const inner = live.shape === 'star' ? (live.inner ?? 0.5) : (live.inner ?? 1);
    const bx = Math.min(x, x + w), by = Math.min(y, y + h);
    sp = roundPolygon(polygonVertices(bx, by, Math.abs(w), Math.abs(h), sides, inner), live.cornerRadius || 0);
  } else sp = rectSubpath(x, y, w, h, rectRadii(live));
  sp.live = clone(live);
  return sp;
}

// Live parameters for a legacy single-shape layer ({ shape: 'rect', w, h, radius, ... } drawn from the layer origin).
export function liveFromData(d) {
  const live = { shape: d.shape, x: 0, y: 0, w: d.w, h: d.h };
  if (d.shape === 'rect') live.radii = Array.isArray(d.radii) ? d.radii.slice() : [d.radius || 0, d.radius || 0, d.radius || 0, d.radius || 0];
  // polygons keep their star ratio in starRatio (older polygon layers carried an unused inner value)
  if (d.shape === 'polygon' || d.shape === 'star') { live.sides = d.sides || 5; live.inner = d.shape === 'star' ? (d.inner ?? 0.5) : (d.starRatio ?? 1); live.cornerRadius = d.cornerRadius || 0; }
  return live;
}

// Every subpath of a shape layer's data, in layer coordinates.
export function shapeDataSubpaths(d) {
  if (d.shape === 'path') return d.subpaths || [];
  return [liveToSubpath(liveFromData(d))];
}

// ---------- components ----------

// Group subpaths into components: [{ op, rule, subpaths }]. Legacy subpaths (no op anywhere) form one component.
export function components(subpaths, defaultRule = 'nonzero') {
  const out = [];
  for (const s of subpaths || []) {
    if (!out.length || s.op) out.push({ op: s.op || 'combine', rule: s.rule || defaultRule, subpaths: [] });
    out[out.length - 1].subpaths.push(s);
  }
  return out;
}
// Append subpaths as a new component with operation op (mutates and returns subpaths). Existing subpaths that had
// no ops become an explicit first component so the new one cannot merge into them.
export function appendComponent(subpaths, add, op = 'combine') {
  if (!add.length) return subpaths;
  if (subpaths.length && !subpaths.some(s => s.op)) subpaths[0].op = 'combine';
  add.forEach((s, k) => { if (k === 0) s.op = op; else delete s.op; });
  subpaths.push(...add);
  return subpaths;
}
export const isCompound = (subpaths) => components(subpaths).length > 1;

// ---------- flattening ----------

function bez(a, c1, c2, b, t) {
  const u = 1 - t;
  return { x: u * u * u * a.x + 3 * u * u * t * c1.x + 3 * u * t * t * c2.x + t * t * t * b.x, y: u * u * u * a.y + 3 * u * u * t * c1.y + 3 * u * t * t * c2.y + t * t * t * b.y };
}

// Polyline for one subpath. tol is the maximum distance (in the same units) between the curve and the polyline.
export function flattenSubpath(s, tol = 0.25) {
  const poly = [];
  const n = s.pts.length;
  if (!n) return poly;
  poly.push({ x: s.pts[0].x, y: s.pts[0].y });
  const segs = s.closed ? n : n - 1;
  for (let i = 0; i < segs; i++) {
    const a = s.pts[i], b = s.pts[(i + 1) % n];
    if (!a.out && !b.in) { poly.push({ x: b.x, y: b.y }); continue; }
    const c1 = a.out || a, c2 = b.in || b;
    // control polygon length bounds the curve length; pick steps so chord error stays under tol
    const len = Math.hypot(c1.x - a.x, c1.y - a.y) + Math.hypot(c2.x - c1.x, c2.y - c1.y) + Math.hypot(b.x - c2.x, b.y - c2.y);
    const steps = Math.max(2, Math.min(512, Math.ceil(Math.sqrt(len / Math.max(1e-3, tol)) * 1.2)));
    for (let k = 1; k <= steps; k++) poly.push(bez(a, c1, c2, b, k / steps));
  }
  if (s.closed && poly.length > 1) { const f = poly[0], l = poly[poly.length - 1]; if (Math.abs(f.x - l.x) < 1e-9 && Math.abs(f.y - l.y) < 1e-9) poly.pop(); }
  return poly;
}

const ring = (poly) => { const r = poly.map(p => [p.x, p.y]); if (r.length) r.push([r[0][0], r[0][1]]); return r; };

// Multipolygon (polygon-clipping format) for one component. Open subpaths do not enclose area and are skipped.
export function componentGeometry(comp, tol = 0.25) {
  const rings = comp.subpaths.filter(s => s.closed && s.pts.length >= 2).map(s => ring(flattenSubpath(s, tol))).filter(r => r.length >= 4);
  if (!rings.length) return [];
  const polys = rings.map(r => [r]);
  if (polys.length === 1) return polygonClipping.union(polys[0]);
  // even-odd: alternate inside and outside; non-zero approximated as the union of the rings
  return comp.rule === 'evenodd' ? polygonClipping.xor(...polys) : polygonClipping.union(...polys);
}

// Apply every component's operation in order and return the resulting multipolygon.
export function booleanGeometry(subpaths, { tol = 0.25, defaultRule = 'nonzero' } = {}) {
  let acc = [];
  components(subpaths, defaultRule).forEach((c, k) => {
    const g = componentGeometry(c, tol);
    if (k === 0) { acc = c.op === 'subtract' || c.op === 'intersect' ? [] : g; return; }
    if (c.op === 'subtract') acc = acc.length && g.length ? polygonClipping.difference(acc, g) : acc;
    else if (c.op === 'intersect') acc = acc.length && g.length ? polygonClipping.intersection(acc, g) : [];
    else if (c.op === 'exclude') acc = !acc.length ? g : !g.length ? acc : polygonClipping.xor(acc, g);
    else acc = !acc.length ? g : !g.length ? acc : polygonClipping.union(acc, g);
  });
  return acc;
}

// Drop points that lie on the line between their neighbours (within eps).
function simplifyRing(pts, eps) {
  let out = pts.slice();
  let changed = true;
  while (changed && out.length > 3) {
    changed = false;
    for (let i = 0; i < out.length && out.length > 3; i++) {
      const a = out[(i - 1 + out.length) % out.length], p = out[i], b = out[(i + 1) % out.length];
      const dx = b.x - a.x, dy = b.y - a.y, L = Math.hypot(dx, dy);
      const d = L < 1e-12 ? Math.hypot(p.x - a.x, p.y - a.y) : Math.abs((p.x - a.x) * dy - (p.y - a.y) * dx) / L;
      if (d <= eps) { out.splice(i, 1); i--; changed = true; }
    }
  }
  return out;
}

// Turn a multipolygon into subpaths: one component, even-odd fill (outer rings and holes never overlap).
export function geometryToSubpaths(mp, eps = 0.02) {
  const out = [];
  for (const poly of mp) for (const r of poly) {
    const pts = simplifyRing(r.slice(0, -1).map(([x, y]) => ({ x, y })), eps);
    if (pts.length < 3) continue;
    out.push({ closed: true, pts: pts.map(p => anchor(p.x, p.y)) });
  }
  if (out.length) { out[0].op = 'combine'; out[0].rule = 'evenodd'; }
  return out;
}

// Merge Shape Components: the boolean result of all components as plain subpaths.
export function mergeComponents(subpaths, opts) {
  const comps = components(subpaths, opts?.defaultRule);
  const open = comps.flatMap(c => c.subpaths.filter(s => !s.closed)).map(s => { const c = clone(s); delete c.op; delete c.live; return c; });
  const merged = geometryToSubpaths(booleanGeometry(subpaths, opts));
  return [...merged, ...open];
}

// Area of a multipolygon (outer rings positive, holes negative), for tests and sanity checks.
export function geometryArea(mp) {
  let total = 0;
  for (const poly of mp) poly.forEach((r, k) => {
    let a = 0; for (let i = 0; i < r.length - 1; i++) a += r[i][0] * r[i + 1][1] - r[i + 1][0] * r[i][1];
    total += (k === 0 ? 1 : -1) * Math.abs(a / 2);
  });
  return total;
}

// ---------- bounds and transforms ----------

export function subpathsBounds(subpaths, tol = 0.5) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const s of subpaths || []) for (const p of flattenSubpath(s, tol)) { if (p.x < x0) x0 = p.x; if (p.y < y0) y0 = p.y; if (p.x > x1) x1 = p.x; if (p.y > y1) y1 = p.y; }
  return x0 === Infinity ? null : { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

// Map every anchor and handle through f({x,y}) -> {x,y}. Returns new subpaths; live shapes are kept only for
// translations and axis-aligned scales (keepLive), where the live box can follow.
export function mapSubpaths(subpaths, f, keepLive = null) {
  return (subpaths || []).map(s => {
    const c = clone(s);
    for (const p of c.pts) for (const q of [p, p.in, p.out]) if (q) { const a = f(q); q.x = a.x; q.y = a.y; }
    if (c.live) {
      if (keepLive) { const a = f({ x: c.live.x, y: c.live.y }), b = f({ x: c.live.x + c.live.w, y: c.live.y + c.live.h }); c.live.x = a.x; c.live.y = a.y; c.live.w = b.x - a.x; c.live.h = b.y - a.y; if (c.live.radii && keepLive.scale) c.live.radii = c.live.radii.map(r => r * keepLive.scale); }
      else delete c.live;
    }
    return c;
  });
}
export const translateSubpaths = (sp, dx, dy) => mapSubpaths(sp, (q) => ({ x: q.x + dx, y: q.y + dy }), { scale: 1 });

// After anchors were edited, keep each subpath's live parameters only if its geometry still matches them. A pure
// move updates the live box; any other change turns the subpath into a regular path.
export function reconcileLive(subpaths) {
  for (const s of subpaths || []) {
    if (!s.live) continue;
    const g = liveToSubpath(s.live);
    if (g.pts.length !== s.pts.length || g.closed !== !!s.closed) { delete s.live; continue; }
    const dx = s.pts[0].x - g.pts[0].x, dy = s.pts[0].y - g.pts[0].y;
    const same = (a, b) => (!a && !b) || (a && b && Math.abs(a.x - b.x - dx) < 1e-4 && Math.abs(a.y - b.y - dy) < 1e-4);
    if (g.pts.every((q, i) => same(s.pts[i], q) && same(s.pts[i].in, q.in) && same(s.pts[i].out, q.out))) { s.live.x += dx; s.live.y += dy; }
    else delete s.live;
  }
  return subpaths;
}

// Scale subpaths so their bounds fill the box (x, y, w, h).
export function fitSubpathsToBox(subpaths, x, y, w, h) {
  const b = subpathsBounds(subpaths, 0.1);
  if (!b) return [];
  const sx = w / (b.w || 1), sy = h / (b.h || 1);
  return mapSubpaths(subpaths, (q) => ({ x: x + (q.x - b.x) * sx, y: y + (q.y - b.y) * sy }));
}

// ---------- Curvature Pen ----------

// Recompute the handles of a Curvature Pen path. pts: [{ x, y, corner }]. Smooth points get handles along the
// line between their neighbours, each a third of the distance to that neighbour, so the curve passes through every
// point. Corner points and the ends of open paths get no handles.
export function curvatureSubpath(pts, closed) {
  const n = pts.length;
  const out = pts.map(p => ({ x: p.x, y: p.y, in: null, out: null, smooth: false, corner: !!p.corner }));
  if (n < 3 && !closed) return { closed: false, pts: out };
  for (let i = 0; i < n; i++) {
    const p = out[i];
    if (p.corner) continue;
    if (!closed && (i === 0 || i === n - 1)) continue;
    const a = out[(i - 1 + n) % n], b = out[(i + 1) % n];
    const tx = b.x - a.x, ty = b.y - a.y, tl = Math.hypot(tx, ty);
    if (tl < 1e-9) continue;
    const ux = tx / tl, uy = ty / tl;
    const la = Math.hypot(p.x - a.x, p.y - a.y) / 3, lb = Math.hypot(b.x - p.x, b.y - p.y) / 3;
    p.in = { x: p.x - ux * la, y: p.y - uy * la };
    p.out = { x: p.x + ux * lb, y: p.y + uy * lb };
    p.smooth = true;
  }
  return { closed: !!closed, pts: out };
}

// ---------- align and distribute ----------

const edge = (r, a) => a === 'left' ? r.x : a === 'right' ? r.x + r.w : a === 'hcenter' ? r.x + r.w / 2 : a === 'top' ? r.y : a === 'bottom' ? r.y + r.h : r.y + r.h / 2;
const horiz = (a) => a === 'left' || a === 'right' || a === 'hcenter';

// Offsets that align each rect's edge or centre to the reference rect. Returns [{ dx, dy }].
export function alignOffsets(rects, mode, ref) {
  return rects.map(r => {
    const d = edge(ref, mode) - edge(r, mode);
    return horiz(mode) ? { dx: d, dy: 0 } : { dx: 0, dy: d };
  });
}

// Bounds of several rects.
export function unionRect(rects) {
  const rs = rects.filter(Boolean);
  if (!rs.length) return null;
  const x0 = Math.min(...rs.map(r => r.x)), y0 = Math.min(...rs.map(r => r.y));
  return { x: x0, y: y0, w: Math.max(...rs.map(r => r.x + r.w)) - x0, h: Math.max(...rs.map(r => r.y + r.h)) - y0 };
}

// Distribute: modes left | hcenter | right | top | vcenter | bottom space the chosen edges evenly between the two
// outermost; hspace | vspace make the gaps between neighbours equal. Needs at least three rects. Returns [{ dx, dy }]
// in the input order.
export function distributeOffsets(rects, mode) {
  const n = rects.length, res = rects.map(() => ({ dx: 0, dy: 0 }));
  if (n < 3) return res;
  const H = mode === 'hspace' || horiz(mode);
  const key = mode === 'hspace' ? 'hcenter' : mode === 'vspace' ? 'vcenter' : mode;
  const order = rects.map((r, i) => i).sort((i, j) => edge(rects[i], key) - edge(rects[j], key));
  if (mode === 'hspace' || mode === 'vspace') {
    const pos = (r) => H ? r.x : r.y, size = (r) => H ? r.w : r.h;
    const first = rects[order[0]], last = rects[order[n - 1]];
    const span = pos(last) + size(last) - pos(first);
    const total = order.reduce((s, i) => s + size(rects[i]), 0);
    const gap = (span - total) / (n - 1);
    let cur = pos(first);
    for (const i of order) { const d = cur - pos(rects[i]); if (H) res[i].dx = d; else res[i].dy = d; cur += size(rects[i]) + gap; }
    return res;
  }
  const a = edge(rects[order[0]], key), b = edge(rects[order[n - 1]], key);
  order.forEach((i, k) => { const d = a + (b - a) * k / (n - 1) - edge(rects[i], key); if (H) res[i].dx = d; else res[i].dy = d; });
  return res;
}

// ---------- SVG path data (used for the custom shape library) ----------

// Parse SVG path data with M L H V C S Q T Z (absolute and relative). Arcs are not supported.
export function parseSvgPath(d) {
  const toks = String(d).match(/[a-zA-Z]|-?(?:\d+\.?\d*|\.\d+)(?:e-?\d+)?/g) || [];
  const out = [];
  let i = 0, cmd = '', cur = { x: 0, y: 0 }, start = { x: 0, y: 0 }, sp = null, lastC = null, lastQ = null;
  const num = () => parseFloat(toks[i++]);
  const isNum = () => i < toks.length && !/^[a-zA-Z]$/.test(toks[i]);
  const begin = (p) => { sp = { closed: false, pts: [anchor(p.x, p.y)] }; out.push(sp); start = { ...p }; };
  const lineTo = (p) => { if (!sp) begin(cur); sp.pts.push(anchor(p.x, p.y)); };
  const curveTo = (c1, c2, p) => { if (!sp) begin(cur); const last = sp.pts[sp.pts.length - 1]; last.out = { ...c1 }; sp.pts.push({ x: p.x, y: p.y, in: { ...c2 }, out: null, smooth: false }); };
  while (i < toks.length) {
    if (!isNum()) cmd = toks[i++];
    const rel = cmd === cmd.toLowerCase(), C = cmd.toUpperCase();
    const P = (x, y) => rel ? { x: cur.x + x, y: cur.y + y } : { x, y };
    if (C === 'Z') {
      if (sp) {
        const f = sp.pts[0], l = sp.pts[sp.pts.length - 1];
        if (sp.pts.length > 1 && Math.abs(f.x - l.x) < 1e-6 && Math.abs(f.y - l.y) < 1e-6) { f.in = l.in; sp.pts.pop(); }
        sp.closed = true;
      }
      cur = { ...start }; sp = null; lastC = lastQ = null;
      continue;
    }
    if (C === 'M') { const p = P(num(), num()); begin(p); cur = p; cmd = rel ? 'l' : 'L'; lastC = lastQ = null; continue; }
    if (C === 'L') { const p = P(num(), num()); lineTo(p); cur = p; lastC = lastQ = null; continue; }
    if (C === 'H') { const v = num(); const p = { x: rel ? cur.x + v : v, y: cur.y }; lineTo(p); cur = p; lastC = lastQ = null; continue; }
    if (C === 'V') { const v = num(); const p = { x: cur.x, y: rel ? cur.y + v : v }; lineTo(p); cur = p; lastC = lastQ = null; continue; }
    if (C === 'C') { const c1 = P(num(), num()), c2 = P(num(), num()), p = P(num(), num()); curveTo(c1, c2, p); cur = p; lastC = c2; lastQ = null; continue; }
    if (C === 'S') { const c1 = lastC ? { x: 2 * cur.x - lastC.x, y: 2 * cur.y - lastC.y } : { ...cur }; const c2 = P(num(), num()), p = P(num(), num()); curveTo(c1, c2, p); cur = p; lastC = c2; lastQ = null; continue; }
    if (C === 'Q' || C === 'T') {
      const q = C === 'Q' ? P(num(), num()) : (lastQ ? { x: 2 * cur.x - lastQ.x, y: 2 * cur.y - lastQ.y } : { ...cur });
      const p = P(num(), num());
      curveTo({ x: cur.x + 2 / 3 * (q.x - cur.x), y: cur.y + 2 / 3 * (q.y - cur.y) }, { x: p.x + 2 / 3 * (q.x - p.x), y: p.y + 2 / 3 * (q.y - p.y) }, p);
      cur = p; lastQ = q; lastC = null; continue;
    }
    throw new Error('Unsupported path command ' + cmd);
  }
  return out;
}

// ---------- stroke presets ----------

// Dash arrays are in multiples of the stroke width, as in Photoshop's Stroke Options.
export const STROKE_PRESETS = [
  { name: 'Solid', dashes: null, lineCap: 'butt' },
  { name: 'Dashed', dashes: [4, 2], lineCap: 'butt' },
  { name: 'Dotted', dashes: [0, 2], lineCap: 'round' },
];
