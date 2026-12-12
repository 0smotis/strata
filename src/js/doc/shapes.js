// Shape layers: rendering (fill, path operations, stroke options), shape data helpers and PSD conversion.
// Geometry lives in engine/vector.js; this module draws it with Canvas 2D.
//
// Shape layer data (L.data) fields:
//   shape        'rect' | 'ellipse' | 'polygon' | 'star' | 'line' for a single live shape drawn from the layer origin
//                (w, h, radius or radii, sides, inner, cornerRadius), or 'path' with subpaths (see engine/vector.js).
//   fill         CSS colour or null.
//   stroke       CSS colour or null. strokeWidth in px.
//   strokeAlign  'inside' | 'center' | 'outside' (default 'center' for layers made before P1.5).
//   lineCap      'butt' | 'round' | 'square'. lineJoin 'miter' | 'round' | 'bevel' (legacy default 'round').
//   dashes       null for a solid stroke, or [dash, gap, ...] in multiples of the stroke width. Legacy `dash: true`
//                means [2, 2].
import { createCanvas, ctx2d, hexToRgb } from '../util.js';
import { buildPath2D } from './paths.js';
import {
  shapeDataSubpaths, components, booleanGeometry, geometryToSubpaths, subpathsBounds, liveToSubpath, liveFromData,
  mergeComponents, mapSubpaths, appendComponent,
} from '../engine/vector.js';

const OPS_COMPOSITE = { combine: 'source-over', subtract: 'destination-out', intersect: 'destination-in', exclude: 'xor' };
const canvasRule = (r) => r === 'evenodd' ? 'evenodd' : 'nonzero';

// ---------- stroke style ----------
export function strokeStyle(s) {
  const isLine = s.shape === 'line';
  return {
    color: s.stroke || null,
    width: s.stroke ? (s.strokeWidth || 1) : 0,
    align: isLine ? 'center' : (s.strokeAlign || 'center'),
    cap: isLine && !s.lineCap ? 'round' : (s.lineCap || 'butt'),
    join: s.lineJoin || 'round',
    dashes: Array.isArray(s.dashes) && s.dashes.length ? s.dashes : s.dash ? [2, 2] : null,
  };
}
function applyStroke(g, st, width) {
  g.lineWidth = width;
  g.lineCap = st.cap;
  g.lineJoin = st.join;
  g.miterLimit = 4;
  if (st.dashes) {
    // zero-length dashes draw dots with round or square caps; Canvas needs a tiny length to draw them
    g.setLineDash(st.dashes.map((v, i) => Math.max(i % 2 ? 0 : 0.001, v * st.width)));
  } else g.setLineDash([]);
}

// ---------- regions ----------

// Fill the area of subpaths, honouring path operations, in the current transform of g.
export function fillRegion(g, subpaths, color = '#fff', defaultRule = 'nonzero') {
  const comps = components(subpaths, defaultRule);
  if (!comps.length) return;
  if (comps.length === 1) { g.fillStyle = color; g.fill(buildPath2D(comps[0].subpaths), canvasRule(comps[0].rule)); return; }
  const W = g.canvas.width, H = g.canvas.height, T = g.getTransform();
  const acc = createCanvas(W, H), ga = ctx2d(acc);
  const t = createCanvas(W, H), gt = ctx2d(t);
  comps.forEach((c, k) => {
    gt.setTransform(1, 0, 0, 1, 0, 0); gt.clearRect(0, 0, W, H);
    gt.setTransform(T); gt.fillStyle = '#fff'; gt.fill(buildPath2D(c.subpaths), canvasRule(c.rule));
    if (k === 0) { if (c.op === 'subtract' || c.op === 'intersect') return; ga.globalCompositeOperation = 'source-over'; }
    else ga.globalCompositeOperation = OPS_COMPOSITE[c.op] || 'source-over';
    ga.drawImage(t, 0, 0);
  });
  ga.globalCompositeOperation = 'source-in'; ga.fillStyle = color; ga.fillRect(0, 0, W, H);
  g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.drawImage(acc, 0, 0); g.restore();
}

// ---------- rendering ----------
const txPt = (m, x, y) => ({ x: m[0] * x + m[2] * y + m[4], y: m[1] * x + m[3] * y + m[5] });

// Render shape data with layer transform tx. Returns { canvas, x, y } in document coordinates.
export function renderShapeCanvas(s, tx) {
  const sp = shapeDataSubpaths(s);
  const st = strokeStyle(s);
  const closed = sp.filter(p => p.closed), open = sp.filter(p => !p.closed);
  const openOnly = sp.length > 0 && !closed.length;
  const legacyLine = s.shape === 'line';
  // open subpaths are always stroked; with no stroke colour they use the fill colour (as lines always have)
  const openColor = st.color || s.fill || '#000';
  const openWidth = Math.max(1, st.width || s.lineWeight || 2);
  const lb = subpathsBounds(sp, 0.5) || { x: 0, y: 0, w: 1, h: 1 };
  const sw = Math.max(st.width, open.length ? openWidth : 0);
  const pad = sw * (st.align === 'outside' ? 1 : 0.5) * (st.join === 'miter' ? 4 : 1) + (st.cap === 'butt' ? 0 : sw / 2) + 2;
  const corners = [txPt(tx, lb.x - pad, lb.y - pad), txPt(tx, lb.x + lb.w + pad, lb.y - pad), txPt(tx, lb.x - pad, lb.y + lb.h + pad), txPt(tx, lb.x + lb.w + pad, lb.y + lb.h + pad)];
  const bx = Math.floor(Math.min(...corners.map(p => p.x))), by = Math.floor(Math.min(...corners.map(p => p.y)));
  const W = Math.max(1, Math.min(30000, Math.ceil(Math.max(...corners.map(p => p.x))) - bx + 1));
  const H = Math.max(1, Math.min(30000, Math.ceil(Math.max(...corners.map(p => p.y))) - by + 1));
  const c = createCanvas(W, H), g = ctx2d(c);
  const setT = (ctx) => ctx.setTransform(tx[0], tx[1], tx[2], tx[3], tx[4] - bx, tx[5] - by);
  setT(g);
  const comps = components(closed, s.fillRule || 'nonzero');
  const compound = comps.length > 1;

  // fill
  if (s.fill && !legacyLine && !openOnly && closed.length) fillRegion(g, closed, s.fill, s.fillRule || 'nonzero');

  // stroke of the closed outline
  if (st.color && st.width > 0 && closed.length && !legacyLine) {
    let outline = closed;
    if (compound) {
      const scale = Math.max(1e-6, Math.sqrt(Math.abs(tx[0] * tx[3] - tx[1] * tx[2])));
      // polygon-clipping can fail on degenerate input; then stroke every component outline instead
      try { outline = geometryToSubpaths(booleanGeometry(closed, { tol: 0.2 / scale, defaultRule: s.fillRule || 'nonzero' }), 0.01 / scale); } catch (e) { console.warn('shape outline', e); }
    }
    const P = buildPath2D(outline);
    const S = createCanvas(W, H), gs = ctx2d(S);
    setT(gs);
    gs.strokeStyle = st.color;
    applyStroke(gs, st, st.align === 'center' ? st.width : st.width * 2);
    gs.stroke(P);
    if (st.align !== 'center') {
      // inside keeps the half of the double-width stroke over the shape's area, outside the half beyond it
      const R = createCanvas(W, H), gr = ctx2d(R);
      setT(gr); fillRegion(gr, closed, '#fff', s.fillRule || 'nonzero');
      gs.setTransform(1, 0, 0, 1, 0, 0);
      gs.globalCompositeOperation = st.align === 'inside' ? 'destination-in' : 'destination-out';
      gs.drawImage(R, 0, 0);
    }
    g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.drawImage(S, 0, 0); g.restore();
  }

  // open subpaths (lines and unclosed pen paths)
  if (open.length) {
    g.strokeStyle = openColor;
    applyStroke(g, { ...st, width: openWidth, cap: legacyLine && !s.lineCap ? 'round' : st.cap }, openWidth);
    g.stroke(buildPath2D(open));
    g.setLineDash([]);
  }
  return { canvas: c, x: bx, y: by };
}

// ---------- data helpers ----------

// Convert a single live shape layer to path form (one live component), so more components can be added.
export function toPathData(d) {
  if (d.shape === 'path') return d;
  const live = liveFromData(d);
  const sp = liveToSubpath(live);
  sp.op = 'combine';
  if (d.shape === 'line') { d.stroke = d.stroke || d.fill || '#000000'; d.strokeAlign = 'center'; d.lineCap = d.lineCap || 'round'; }
  for (const k of ['w', 'h', 'radius', 'radii', 'sides', 'inner', 'starRatio', 'cornerRadius']) delete d[k];
  d.shape = 'path';
  d.subpaths = [sp];
  return d;
}

// Add subpaths (in layer coordinates) as a new component with a path operation.
export function addComponent(d, subpaths, op = 'combine') {
  toPathData(d);
  // legacy path layers keep their fill rule on the component they become
  if (d.subpaths.length && !d.subpaths.some(s => s.op)) d.subpaths[0].rule = d.subpaths[0].rule || d.fillRule || 'nonzero';
  appendComponent(d.subpaths, subpaths, op);
  return d;
}

// Merge Shape Components in place.
export function mergeShapeData(d) {
  toPathData(d);
  d.subpaths = mergeComponents(d.subpaths, { defaultRule: d.fillRule || 'nonzero' });
  d.fillRule = 'evenodd';
  return d;
}

// The live shape being edited in the Properties panel: the whole layer for single live shapes, or the only live
// component of a path layer. Returns { live, index } (index -1 for a single live shape) or null.
export function editableLive(d, preferIndex = null) {
  if (d.shape !== 'path') return { live: liveFromData(d), index: -1 };
  const subs = d.subpaths || [];
  if (preferIndex != null && subs[preferIndex]?.live) return { live: subs[preferIndex].live, index: preferIndex };
  const lives = subs.map((s, i) => s.live ? i : -1).filter(i => i >= 0);
  return lives.length === 1 ? { live: subs[lives[0]].live, index: lives[0] } : null;
}

// Apply edited live parameters back to the data.
export function setLive(d, index, live) {
  if (index < 0) {
    d.w = live.w; d.h = live.h;
    if (live.radii) { d.radii = live.radii.slice(); d.radius = live.radii[0]; }
    if (live.sides != null) d.sides = live.sides;
    if (live.cornerRadius != null) d.cornerRadius = live.cornerRadius;
    if (live.inner != null) { if (d.shape === 'star') d.inner = live.inner; else if (d.shape === 'polygon') d.starRatio = live.inner; }
    return d;
  }
  const old = d.subpaths[index];
  const sp = liveToSubpath(live);
  if (old.op) sp.op = old.op;
  if (old.rule) sp.rule = old.rule;
  d.subpaths[index] = sp;
  return d;
}

// ---------- PSD ----------
const PSD_ORIGIN = { rect: 1, roundedRect: 2, line: 4, ellipse: 5 };

// Shape data from an ag-psd layer with vectorFill + vectorMask. col and unitVal are io.js's converters.
export function shapeDataFromPsd(pl, subpaths, col, unitVal) {
  const vs = pl.vectorStroke || {};
  const d = {
    shape: 'path', subpaths,
    fill: vs.fillEnabled === false ? null : (pl.vectorFill.type === 'color' ? col(pl.vectorFill.color) : '#808080'),
    stroke: vs.strokeEnabled ? (vs.content?.type === 'color' ? col(vs.content.color) : '#000000') : null,
    strokeWidth: unitVal(vs.lineWidth, 1),
    strokeAlign: vs.lineAlignment || 'center',
    lineCap: vs.lineCapType || 'butt',
    lineJoin: vs.lineJoinType || 'miter',
    dashes: Array.isArray(vs.lineDashSet) && vs.lineDashSet.length ? vs.lineDashSet.map(u => unitVal(u, 0)) : null,
  };
  // live rectangles, rounded rectangles and ellipses (one descriptor per live component, in order)
  const live = (pl.vectorOrigination?.keyDescriptorList || []).filter(k => k.keyOriginShapeBoundingBox);
  const starts = subpaths.map((s, i) => (i === 0 || s.op) ? i : -1).filter(i => i >= 0);
  if (live.length && live.length === starts.length) {
    live.forEach((k, n) => {
      const i = starts[n], next = starts[n + 1] ?? subpaths.length;
      if (next - i !== 1) return;
      const bb = k.keyOriginShapeBoundingBox, v = (u) => unitVal(u, 0);
      const box = { x: v(bb.left), y: v(bb.top), w: v(bb.right) - v(bb.left), h: v(bb.bottom) - v(bb.top) };
      let L = null;
      if (k.keyOriginType === PSD_ORIGIN.ellipse) L = { shape: 'ellipse', ...box };
      else if (k.keyOriginType === PSD_ORIGIN.rect || k.keyOriginType === PSD_ORIGIN.roundedRect) {
        const r = k.keyOriginRRectRadii;
        L = { shape: 'rect', ...box, radii: r ? [v(r.topLeft), v(r.topRight), v(r.bottomRight), v(r.bottomLeft)] : [0, 0, 0, 0] };
      }
      if (L) subpaths[i].live = L;
    });
  }
  return d;
}

// ag-psd fields for a shape layer. toPsd converts subpaths to ag-psd paths.
export function shapeDataToPsd(L, toPsd) {
  const s = L.data;
  const T = (q) => txPt(L.tx, q.x, q.y);
  const translateOnly = L.tx[0] === 1 && L.tx[1] === 0 && L.tx[2] === 0 && L.tx[3] === 1;
  const sp = mapSubpaths(shapeDataSubpaths(s), T, translateOnly ? { scale: 1 } : null);
  const st = strokeStyle(s);
  const px = (v) => ({ units: 'Pixels', value: v });
  const out = {
    vectorMask: { paths: toPsd(sp) },
    vectorFill: { type: 'color', color: hexToRgb(s.fill || '#000000') },
    vectorStroke: {
      strokeEnabled: !!s.stroke, fillEnabled: !!s.fill, lineWidth: px(s.strokeWidth || 1),
      content: { type: 'color', color: hexToRgb(s.stroke || '#000000') },
      lineAlignment: st.align, lineCapType: st.cap, lineJoinType: st.join, opacity: 1,
      lineDashSet: st.dashes ? st.dashes.map(px) : [],
    },
  };
  const descs = [];
  for (const p of sp) {
    if (!p.live || !(p.live.shape === 'rect' || p.live.shape === 'ellipse')) continue;
    const l = p.live, x0 = Math.min(l.x, l.x + l.w), y0 = Math.min(l.y, l.y + l.h), x1 = Math.max(l.x, l.x + l.w), y1 = Math.max(l.y, l.y + l.h);
    const r = l.radii || [0, 0, 0, 0];
    const rounded = l.shape === 'rect' && r.some(v => v > 0);
    const desc = {
      keyOriginType: l.shape === 'ellipse' ? PSD_ORIGIN.ellipse : rounded ? PSD_ORIGIN.roundedRect : PSD_ORIGIN.rect,
      keyOriginResolution: 72,
      keyOriginShapeBoundingBox: { top: px(y0), left: px(x0), bottom: px(y1), right: px(x1) },
      keyOriginBoxCorners: [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }],
      transform: [1, 0, 0, 1, 0, 0],
    };
    if (l.shape === 'rect') desc.keyOriginRRectRadii = { topLeft: px(r[0]), topRight: px(r[1]), bottomRight: px(r[2]), bottomLeft: px(r[3]) };
    descs.push(desc);
  }
  // only write live descriptors when every component is a live rect or ellipse, so readers can pair them by order
  const comps = components(sp);
  if (descs.length && descs.length === comps.length && comps.every(c => c.subpaths.length === 1)) out.vectorOrigination = { keyDescriptorList: descs };
  return out;
}
