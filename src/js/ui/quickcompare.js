// Quick Compare (View › Quick Compare): compare the current edit with the document as it
// was opened in this session. Left/Right Split, Top/Bottom Split or Single View, with a
// divider dragged across the canvas. A view mode only: it never changes the document.
//
// The "original" is the first history state (Open or New). Document.commit always keeps
// that state, so it is rendered from history[0] into a scratch Document and cached per
// snapshot object.
import { app } from '../state.js';
import { el, $, createCanvas, ctx2d, clamp } from '../util.js';
import { Document } from '../doc/document.js';
import { compare, requestDraw, refreshCursor } from '../view/viewport.js';

export const QC_MODES = [
  { id: 'lr', label: 'Left/Right Split' },
  { id: 'tb', label: 'Top/Bottom Split' },
  { id: 'single', label: 'Single View' },
];

const states = new WeakMap(); // Document → { on, mode, split, showOriginal }
const originals = new WeakMap(); // history[0] snapshot → rendered canvas

export function qcState(d = app.doc) {
  if (!d) return null;
  let s = states.get(d);
  if (!s) {
    s = { on: false, mode: 'lr', split: 0.5, showOriginal: true };
    states.set(d, s);
  }
  return s;
}

export function isQuickCompare(d = app.doc) {
  const s = d && states.get(d);
  return !!(s && s.on);
}

// Composite of the document as opened. Rendered once per Open state.
export function originalComposite(d) {
  const snap = d && d.history && d.history[0];
  if (!snap) return null;
  const cached = originals.get(snap);
  if (cached) return cached;
  const scratch = new Document(snap.w, snap.h, { name: d.name, resolution: d.resolution });
  scratch.bitmapCache = d.bitmapCache; // read only: restoreLayer clones what it takes
  scratch.mode = snap.mode || 'rgb';
  scratch.layers = snap.layers.map(l => scratch.restoreLayer(l));
  const comp = scratch.render(true);
  const out = createCanvas(comp.width, comp.height);
  ctx2d(out).drawImage(comp, 0, 0);
  originals.set(snap, out);
  return out;
}

// Pure layout: the part of the viewport (CSS px) that shows the original.
// Original is on the left in Left/Right Split and on top in Top/Bottom Split.
export function originalClip(mode, split, w, h, showOriginal = true) {
  if (mode === 'lr') return { x: 0, y: 0, w: Math.round(split * w), h };
  if (mode === 'tb') return { x: 0, y: 0, w, h: Math.round(split * h) };
  return showOriginal ? { x: 0, y: 0, w, h } : null;
}

function viewportSize() {
  const r = $('#viewport').getBoundingClientRect();
  return { w: r.width, h: r.height };
}

// ---------- viewport hook ----------
const dividerTool = {
  cursor() {
    const s = qcState();
    if (!s || s.mode === 'single') return 'pointer';
    return s.mode === 'lr' ? 'ew-resize' : 'ns-resize';
  },
  down(i) {
    const s = qcState();
    this._drag = s.mode !== 'single';
    if (this._drag) this.move(i);
  },
  move(i) {
    if (!this._drag) return;
    const s = qcState();
    const { w, h } = viewportSize();
    s.split = s.mode === 'lr' ? clamp(i.sx / Math.max(1, w), 0, 1) : clamp(i.sy / Math.max(1, h), 0, 1);
    requestDraw();
  },
  up() {
    const s = qcState();
    if (!this._drag && s && s.mode === 'single') setShowOriginal(!s.showOriginal);
    this._drag = false;
  },
};

compare.hook = {
  active: (d) => isQuickCompare(d),
  original: (d) => originalComposite(d),
  clip(d) {
    const s = qcState(d);
    const { w, h } = viewportSize();
    return originalClip(s.mode, s.split, w, h, s.showOriginal);
  },
  overlay(g, d, { w, h }) {
    const s = qcState(d);
    g.font = '600 11px Segoe UI, sans-serif';
    g.textBaseline = 'middle';
    const tag = (text, x, y, alignRight) => {
      const tw = g.measureText(text).width + 16;
      const bx = alignRight ? x - tw : x;
      g.fillStyle = 'rgba(0,0,0,.6)';
      g.beginPath();
      g.roundRect ? g.roundRect(bx, y, tw, 20, 10) : g.rect(bx, y, tw, 20);
      g.fill();
      g.fillStyle = '#fff';
      g.fillText(text, bx + 8, y + 10);
    };
    if (s.mode === 'single') {
      tag(s.showOriginal ? 'Original' : 'Current', 12, h - 32);
      return;
    }
    g.strokeStyle = '#fff';
    g.lineWidth = 2;
    g.shadowColor = 'rgba(0,0,0,.6)';
    g.shadowBlur = 3;
    g.beginPath();
    let hx, hy;
    if (s.mode === 'lr') {
      hx = Math.round(s.split * w);
      hy = h / 2;
      g.moveTo(hx, 0);
      g.lineTo(hx, h);
    } else {
      hx = w / 2;
      hy = Math.round(s.split * h);
      g.moveTo(0, hy);
      g.lineTo(w, hy);
    }
    g.stroke();
    // handle
    g.fillStyle = '#fff';
    g.beginPath();
    g.arc(hx, hy, 12, 0, Math.PI * 2);
    g.fill();
    g.shadowBlur = 0;
    g.fillStyle = '#333';
    g.beginPath();
    if (s.mode === 'lr') {
      g.moveTo(hx - 8, hy); g.lineTo(hx - 3, hy - 5); g.lineTo(hx - 3, hy + 5); g.closePath();
      g.moveTo(hx + 8, hy); g.lineTo(hx + 3, hy - 5); g.lineTo(hx + 3, hy + 5); g.closePath();
    } else {
      g.moveTo(hx, hy - 8); g.lineTo(hx - 5, hy - 3); g.lineTo(hx + 5, hy - 3); g.closePath();
      g.moveTo(hx, hy + 8); g.lineTo(hx - 5, hy + 3); g.lineTo(hx + 5, hy + 3); g.closePath();
    }
    g.fill();
    if (s.mode === 'lr') {
      if (hx > 90) tag('Original', hx - 10, h - 32, true);
      if (w - hx > 90) tag('Current', hx + 10, h - 32, false);
    } else {
      if (hy > 44) tag('Original', 12, hy - 30, false);
      if (h - hy > 44) tag('Current', 12, hy + 10, false);
    }
  },
  tool: dividerTool,
};

// ---------- bar ----------
let bar = null;

function injectStyle() {
  if ($('#qc-style')) return;
  document.head.append(el('style', { id: 'qc-style' }, `
#qcbar { position: absolute; z-index: 5; top: 12px; left: 50%; transform: translateX(-50%); display: flex; align-items: center; gap: 4px; background: #3c3c3c; border: 1px solid #1a1a1a; border-radius: 20px; padding: 4px 6px; box-shadow: 0 4px 16px rgba(0,0,0,.5); white-space: nowrap; }
#qcbar.hidden { display: none; }
#qcbar .qc-title { padding: 0 8px; opacity: .8; }
#qcbar .btn { height: 28px; border: none; padding: 0 10px; border-radius: 14px; }
#qcbar .btn:hover { background: #505050; }
#qcbar .btn.on { background: #5a5a5a; color: #fff; }
#qcbar .sep { width: 1px; height: 18px; background: #555; margin: 0 2px; }
#viewport.qc-on #taskbar { display: none !important; }
`));
}

function buildBar() {
  injectStyle();
  bar = el('div', { id: 'qcbar', class: 'hidden' });
  $('#viewport').append(bar);
  // Clicks on the bar must not reach the canvas.
  bar.addEventListener('pointerdown', (e) => e.stopPropagation());
}

function renderBar() {
  if (!bar) buildBar();
  const d = app.doc;
  const on = isQuickCompare(d);
  $('#viewport').classList.toggle('qc-on', on);
  bar.classList.toggle('hidden', !on);
  if (!on) return;
  const s = qcState(d);
  const kids = [
    el('span', { class: 'qc-title' }, 'Quick Compare'),
    el('span', { class: 'sep' }),
    ...QC_MODES.map(m => el('button', { class: 'btn' + (s.mode === m.id ? ' on' : ''), 'data-mode': m.id, title: m.label, onclick: () => setQuickCompareMode(m.id) }, m.label)),
    s.mode === 'single' ? el('span', { class: 'sep' }) : null,
    s.mode === 'single' ? el('button', { class: 'btn' + (s.showOriginal ? ' on' : ''), 'data-show': 'original', onclick: () => setShowOriginal(true) }, 'Original') : null,
    s.mode === 'single' ? el('button', { class: 'btn' + (!s.showOriginal ? ' on' : ''), 'data-show': 'current', onclick: () => setShowOriginal(false) }, 'Current') : null,
    el('span', { class: 'sep' }),
    el('button', { class: 'btn', 'data-act': 'done', title: 'Exit Quick Compare (Esc)', onclick: () => setQuickCompare(false) }, 'Done'),
  ];
  bar.replaceChildren(...kids.filter(Boolean));
}

function refresh() {
  renderBar();
  requestDraw();
  refreshCursor();
}

// ---------- public API used by commands/view.js ----------
export function setQuickCompare(on, d = app.doc) {
  if (!d) return;
  const s = qcState(d);
  s.on = !!on;
  if (s.on) {
    s.showOriginal = true;
    originalComposite(d);
  }
  if (d === app.doc) refresh();
}

export function toggleQuickCompare() {
  setQuickCompare(!isQuickCompare());
}

export function setQuickCompareMode(mode) {
  const d = app.doc;
  if (!d || !QC_MODES.some(m => m.id === mode)) return;
  const s = qcState(d);
  if (!s.on) s.on = true;
  if (s.mode !== mode) s.split = 0.5;
  s.mode = mode;
  refresh();
}

export function setShowOriginal(v) {
  const s = qcState();
  if (!s) return;
  s.showOriginal = !!v;
  refresh();
}

export function initQuickCompare() {
  if (bar) return;
  buildBar();
  app.on('doc', refresh);
  // Esc leaves Quick Compare before any tool sees the key.
  window.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || !isQuickCompare() || app.modalOpen) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    setQuickCompare(false);
  }, true);
}
