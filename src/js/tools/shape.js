// Shape tools: Rectangle, Ellipse, Triangle, Polygon, Star, Line and Custom Shape, plus the user's custom shape
// library. Each tool draws in one of three modes (Shape layer, Path, Pixels) and with a path operation (New Layer,
// Combine, Subtract Front Shape, Intersect Shape Areas, Exclude Overlapping Shapes).
import { app } from '../state.js';
import { registerTool, opt, resolveTarget, Surface } from './base.js';
import { ctx2d, uid } from '../util.js';
import { Layer, invTx, applyTx } from '../doc/document.js';
import { newPathRecord } from '../doc/paths.js';
import { addComponent, fillRegion } from '../doc/shapes.js';
import { liveToSubpath, appendComponent, mapSubpaths, fitSubpathsToBox, parseSvgPath, subpathsBounds } from '../engine/vector.js';
import { ALL_CUSTOM_SHAPES, findCustomShape } from '../engine/customshapes.js';
import { requestDraw } from '../view/viewport.js';
import { toast } from '../ui/common.js';

// ---------- custom shape library (built-in plus the user's own, kept in localStorage) ----------
const STORE = 'strata.customShapes';
export function userShapes() { try { return JSON.parse(localStorage.getItem(STORE) || '[]'); } catch { return []; } }
function saveUserShapes(list) { try { localStorage.setItem(STORE, JSON.stringify(list)); } catch {} app.emit('customshapes'); }
export function addUserShape(name, subpaths) {
  const b = subpathsBounds(subpaths); if (!b || b.w < 1 || b.h < 1) return null;
  const s = Math.min(100 / b.w, 100 / b.h);
  // store normalised to a 100 box, keeping proportions, without path-operation or live metadata
  const sp = mapSubpaths(subpaths, (q) => ({ x: (q.x - b.x) * s, y: (q.y - b.y) * s })).map(p => { const c = { closed: p.closed, pts: p.pts }; if (p.op) c.op = p.op; if (p.rule) c.rule = p.rule; return c; });
  const item = { id: 'user-' + uid(), name, subpaths: sp, group: 'My Shapes' };
  saveUserShapes([...userShapes(), item]);
  return item;
}
export function removeUserShape(id) { saveUserShapes(userShapes().filter(s => s.id !== id)); }
export function renameUserShape(id, name) { saveUserShapes(userShapes().map(s => s.id === id ? { ...s, name } : s)); }
export function customShapeList() { return [...ALL_CUSTOM_SHAPES, ...userShapes()]; }
export function customShapeSubpaths(id) {
  const s = findCustomShape(id, userShapes()) || ALL_CUSTOM_SHAPES[0];
  if (s.subpaths) return JSON.parse(JSON.stringify(s.subpaths));
  const sp = parseSvgPath(s.d);
  // built-in shapes: holes are separate subpaths of one even-odd component
  if (sp.length) { sp[0].op = 'combine'; sp[0].rule = 'evenodd'; }
  return sp;
}
export function customShapeAspect(id) { const b = subpathsBounds(customShapeSubpaths(id)); return b ? b.w / (b.h || 1) : 1; }

// ---------- path operation from options and modifier keys ----------
const MOD_OPS = (shift, alt) => shift && alt ? 'intersect' : alt ? 'subtract' : shift ? 'combine' : null;
const isTranslate = (m) => m[0] === 1 && m[1] === 0 && m[2] === 0 && m[3] === 1;

const NAMES = { rect: 'Rectangle', ellipse: 'Ellipse', polygon: 'Polygon', star: 'Star', line: 'Line', triangle: 'Triangle', custom: 'Shape' };
const HISTORY = { rect: 'Rectangle Tool', ellipse: 'Ellipse Tool', polygon: 'Polygon Tool', star: 'Star Tool', line: 'Line Tool', triangle: 'Triangle Tool', custom: 'Custom Shape Tool' };

// Shared stroke and fill options. New shapes use Photoshop's defaults: stroke aligned inside, butt caps, miter corners.
const BASE_DEFAULTS = { mode: 'shape', pathOp: 'new', fill: null, noFill: false, stroke: null, strokeWidth: 3, strokeAlign: 'inside', lineCap: 'butt', lineJoin: 'miter', dashes: null };

// Live parameters for a box in document coordinates.
function liveFor(shape, o, box) {
  const live = { shape: shape === 'custom' ? 'rect' : shape, x: box.x, y: box.y, w: box.w, h: box.h };
  if (shape === 'rect') { const r = o.radius || 0; live.radii = [r, r, r, r]; }
  if (shape === 'polygon') { live.sides = o.sides; live.inner = (o.starRatio ?? 100) / 100; live.cornerRadius = o.cornerRadius || 0; }
  if (shape === 'triangle') { live.sides = 3; live.cornerRadius = o.cornerRadius || 0; }
  if (shape === 'star') { live.sides = o.sides; live.inner = (o.inner ?? 50) / 100; live.cornerRadius = o.cornerRadius || 0; }
  return live;
}
// Subpaths (document coordinates) for the dragged box.
function drawnSubpaths(shape, o, box) {
  if (shape === 'custom') {
    const b = { x: Math.min(box.x, box.x + box.w), y: Math.min(box.y, box.y + box.h), w: Math.abs(box.w), h: Math.abs(box.h) };
    return fitSubpathsToBox(customShapeSubpaths(o.shapeId), b.x, b.y, Math.max(1, b.w), Math.max(1, b.h));
  }
  return [liveToSubpath(liveFor(shape, o, box))];
}
function styleFrom(o, shape) {
  if (shape === 'line') return { fill: null, stroke: o.fill || app.fg, strokeWidth: o.lineWeight, strokeAlign: 'center', lineCap: o.lineCap === 'butt' ? 'round' : o.lineCap, lineJoin: o.lineJoin, dashes: o.dashes };
  return { fill: o.noFill ? null : (o.fill || app.fg), stroke: o.stroke, strokeWidth: o.strokeWidth, strokeAlign: o.strokeAlign, lineCap: o.lineCap, lineJoin: o.lineJoin, dashes: o.dashes };
}

function shapeTool(id, label, icon, shape, extraDefaults = {}) {
  registerTool({
    id, label, icon, key: 'U', group: 'shape', cursor: 'crosshair',
    defaults: { ...BASE_DEFAULTS, radius: 0, sides: 5, inner: 50, starRatio: 100, cornerRadius: 0, lineWeight: 4, ...extraDefaults },
    down(i) {
      const doc = app.doc, o = opt(id);
      this.p0 = { x: i.x, y: i.y };
      this.held = { shift: i.shift, alt: i.alt };
      const active = doc.active;
      const modOp = active && active.kind === 'shape' ? MOD_OPS(i.shift, i.alt) : null;
      this.op = modOp || (o.mode === 'path' ? (o.pathOp === 'new' ? 'combine' : o.pathOp) : o.pathOp);
      if (!modOp) this.held = { shift: false, alt: false };
      this.mode = o.mode;
      this.L = null; this.target = null; this.preview = null;
      if (this.mode === 'shape') {
        if (this.op !== 'new' && active && active.kind === 'shape' && !active.locks.all) {
          this.target = { layer: active, start: null };
        } else this.op = 'new';
      }
      this.update(i);
    },
    // the dragged box, with Shift constraining and Alt drawing from the centre (unless those keys picked the operation)
    box(i) {
      let w = i.x - this.p0.x, h = i.y - this.p0.y;
      if (!i.shift) this.held.shift = false;
      if (!i.alt) this.held.alt = false;
      const shiftC = i.shift && !this.held.shift, altC = i.alt && !this.held.alt;
      if (shiftC) {
        if (shape === 'line') { const a = Math.round(Math.atan2(h, w) / (Math.PI / 4)) * Math.PI / 4, l = Math.hypot(w, h); w = Math.cos(a) * l; h = Math.sin(a) * l; }
        else if (shape === 'custom') { const ar = customShapeAspect(opt(id).shapeId); const m = Math.max(Math.abs(w), Math.abs(h) * ar); w = Math.sign(w || 1) * m; h = Math.sign(h || 1) * m / ar; }
        else { const m = Math.max(Math.abs(w), Math.abs(h)); w = Math.sign(w || 1) * m; h = Math.sign(h || 1) * m; }
      }
      let x = this.p0.x, y = this.p0.y;
      if (altC && shape !== 'line') { x -= w; y -= h; w *= 2; h *= 2; }
      if (shape === 'line') return { x, y, w, h };
      return { x: Math.min(x, x + w), y: Math.min(y, y + h), w: Math.abs(w), h: Math.abs(h) };
    },
    move(i) { if (this.p0) this.update(i); },
    update(i, final = false) {
      const doc = app.doc, o = opt(id);
      let box = this.box(i);
      if (final && Math.abs(box.w) < 2 && Math.abs(box.h) < 2) {
        if (shape === 'line') return null;
        // a click without a drag makes a 100 × 100 px shape, as the old tool did
        box = { x: this.p0.x, y: this.p0.y, w: 100, h: 100 };
      }
      this.lastBox = box;
      if (this.mode !== 'shape') { this.preview = drawnSubpaths(shape, o, box); requestDraw(); return box; }
      if (this.op === 'new') {
        if (!this.L) {
          const base = { ...styleFrom(o, shape) };
          if (shape === 'custom') this.L = new Layer('shape', { name: doc.nextName('Shape'), tx: [1, 0, 0, 1, 0, 0], data: { shape: 'path', subpaths: [], fillRule: 'evenodd', ...base } });
          else this.L = new Layer('shape', { name: doc.nextName(NAMES[shape]), tx: [1, 0, 0, 1, 0, 0], data: { shape: shape === 'triangle' ? 'polygon' : shape, w: 1, h: 1, ...base } });
          doc.addLayer(this.L);
        }
        const L = this.L, d = L.data;
        if (shape === 'custom') { L.tx = [1, 0, 0, 1, 0, 0]; d.subpaths = drawnSubpaths(shape, o, box); }
        else {
          L.tx = [1, 0, 0, 1, box.x, box.y]; d.w = box.w; d.h = box.h;
          const live = liveFor(shape, o, { x: 0, y: 0, w: box.w, h: box.h });
          if (live.radii) { d.radii = live.radii; d.radius = live.radii[0]; }
          if (live.sides) d.sides = live.sides;
          if (shape === 'star') d.inner = live.inner;
          if (shape === 'polygon') d.starRatio = live.inner;
          if (live.cornerRadius) d.cornerRadius = live.cornerRadius;
        }
        L.touch(); doc.invalidate();
        return box;
      }
      // add to the active shape layer as a new component
      const t = this.target, L = t.layer, d = L.data;
      const inv = invTx(L.tx);
      const sub = mapSubpaths(drawnSubpaths(shape, o, box), (q) => applyTx(inv, q.x, q.y), isTranslate(L.tx) ? { scale: 1 } : null);
      if (t.start == null) { addComponent(d, sub, this.op); t.start = d.subpaths.length - sub.length; }
      else { sub[0].op = this.op; d.subpaths.splice(t.start, d.subpaths.length - t.start, ...sub); }
      L.touch(); doc.invalidate();
      return box;
    },
    async up(i) {
      if (!this.p0) return;
      const doc = app.doc, o = opt(id);
      const box = this.update(i || { x: this.p0.x, y: this.p0.y }, true);
      const mode = this.mode, L = this.L, t = this.target;
      this.p0 = null; this.L = null; this.target = null; this.preview = null; requestDraw();
      if (!box) { if (L) doc.removeLayer(L.id); if (t && t.start != null) { t.layer.data.subpaths.splice(t.start); t.layer.touch(); doc.invalidate(); } return; }
      if (mode === 'path') {
        const sp = drawnSubpaths(shape, o, box);
        let rec = (doc.paths || []).find(p => p.id === doc.activePathId);
        if (!rec) { doc.paths = (doc.paths || []).filter(p => p.kind !== 'work'); rec = newPathRecord('Work Path', [], 'work'); doc.paths.push(rec); doc.activePathId = rec.id; }
        appendComponent(rec.subpaths, sp, this.op === 'new' ? 'combine' : this.op); doc.emit('paths');
        doc.commit(HISTORY[shape], 'pen');
        return;
      }
      if (mode === 'pixels') {
        const target = await resolveTarget(doc, { toolName: label.replace(/ Tool$/, ' tool'), allowSelection: false });
        if (!target) return;
        const s = new Surface(doc, target), g = ctx2d(s.canvas);
        const sp = drawnSubpaths(shape, o, box);
        g.save(); g.translate(-s.ox, -s.oy);
        if (shape === 'line') {
          g.strokeStyle = s.isMaskLike ? '#fff' : (o.fill || app.fg); g.lineWidth = Math.max(1, o.lineWeight); g.lineCap = 'round';
          g.beginPath(); g.moveTo(sp[0].pts[0].x, sp[0].pts[0].y); g.lineTo(sp[0].pts[1].x, sp[0].pts[1].y); g.stroke();
        } else fillRegion(g, sp, s.isMaskLike ? '#fff' : app.fg, 'evenodd');
        g.restore();
        s.commit(HISTORY[shape], icon);
        return;
      }
      doc.commit(HISTORY[shape], icon);
    },
    overlay(g, v) {
      if (!this.preview) return;
      g.save(); g.translate(v.o.x, v.o.y); g.scale(v.z, v.z);
      g.lineWidth = 1 / v.z; g.strokeStyle = '#2b7bff';
      for (const s of this.preview) {
        g.beginPath();
        s.pts.forEach((p, k) => { if (!k) { g.moveTo(p.x, p.y); return; } const a = s.pts[k - 1]; if (a.out || p.in) { const c1 = a.out || a, c2 = p.in || p; g.bezierCurveTo(c1.x, c1.y, c2.x, c2.y, p.x, p.y); } else g.lineTo(p.x, p.y); });
        if (s.closed) { const a = s.pts[s.pts.length - 1], p = s.pts[0]; if (a.out || p.in) { const c1 = a.out || a, c2 = p.in || p; g.bezierCurveTo(c1.x, c1.y, c2.x, c2.y, p.x, p.y); } g.closePath(); }
        g.stroke();
      }
      g.restore();
    },
  });
}

shapeTool('rectShape', 'Rectangle Tool', 'rect', 'rect');
shapeTool('ellipseShape', 'Ellipse Tool', 'ellipse', 'ellipse');
shapeTool('triangleShape', 'Triangle Tool', 'triangle', 'triangle');
shapeTool('polygonShape', 'Polygon Tool', 'polygon', 'polygon');
shapeTool('starShape', 'Star Tool', 'star', 'star');
shapeTool('lineShape', 'Line Tool', 'line', 'line', { strokeAlign: 'center' });
shapeTool('customShape', 'Custom Shape Tool', 'customShape', 'custom', { shapeId: 'heart' });

export const SHAPE_TOOL_IDS = ['rectShape', 'ellipseShape', 'triangleShape', 'polygonShape', 'starShape', 'lineShape', 'customShape'];
export function noShapeToast() { toast('Select a shape layer first.', 'err'); }
