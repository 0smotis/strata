// Shapes panel: the custom shape library in folders. Click a shape to draw it with the Custom Shape tool.
import { app, cmd } from '../../state.js';
import { el, createCanvas, ctx2d } from '../../util.js';
import { showMenu, promptBox } from '../common.js';
import { CUSTOM_SHAPE_GROUPS } from '../../engine/customshapes.js';
import { fitSubpathsToBox, subpathsBounds } from '../../engine/vector.js';
import { fillRegion } from '../../doc/shapes.js';
import { customShapeSubpaths, userShapes, removeUserShape, renameUserShape } from '../../tools/shape.js';
import { setTool } from '../toolbar.js';

const thumbCache = new Map();
// A thumbnail canvas for a custom shape, kept for the session (user shapes are keyed by id and name).
export function shapeThumb(id, size = 36, color = '#cfcfcf') {
  const key = id + ':' + size + ':' + color;
  if (thumbCache.has(key)) return thumbCache.get(key);
  const c = createCanvas(size, size), g = ctx2d(c);
  const sp = customShapeSubpaths(id), b = subpathsBounds(sp);
  if (b) {
    const s = (size - 6) / Math.max(b.w, b.h), w = b.w * s, h = b.h * s;
    fillRegion(g, fitSubpathsToBox(sp, (size - w) / 2, (size - h) / 2, w, h), color, 'evenodd');
  }
  thumbCache.set(key, c);
  return c;
}

const collapsed = new Set();
export function shapesPanel(body) {
  const render = () => {
    body.innerHTML = '';
    const wrap = el('div', { class: 'shapes-panel', style: { overflow: 'auto', flex: '1', padding: '4px' } });
    const cur = app.opts.customShape?.shapeId;
    const groups = [...CUSTOM_SHAPE_GROUPS.map(g => ({ name: g.name, shapes: g.shapes, user: false }))];
    const mine = userShapes();
    if (mine.length) groups.push({ name: 'My Shapes', shapes: mine, user: true });
    for (const g of groups) {
      const open = !collapsed.has(g.name);
      const head = el('div', { class: 'sw-group', style: { cursor: 'pointer', userSelect: 'none' }, onclick: () => { open ? collapsed.add(g.name) : collapsed.delete(g.name); render(); } }, (open ? '▾ ' : '▸ ') + g.name);
      wrap.append(head);
      if (!open) continue;
      const grid = el('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(40px, 1fr))', gap: '4px', margin: '2px 0 8px' } });
      for (const s of g.shapes) {
        const cell = el('div', {
          class: 'shape-cell' + (s.id === cur ? ' on' : ''), title: s.name, 'data-shape': s.id,
          style: { height: '40px', display: 'flex', alignItems: 'center', justifyContent: 'center', borderRadius: '3px', cursor: 'pointer', outline: s.id === cur ? '1px solid var(--accent, #2b7bff)' : 'none', background: 'rgba(255,255,255,.04)' },
          onclick: () => { app.opts.customShape.shapeId = s.id; app.emit('opts', 'customShape', 'shapeId'); setTool('customShape'); render(); },
          oncontextmenu: (e) => {
            if (!g.user) return;
            e.preventDefault();
            showMenu([
              { label: 'Rename Shape…', run: async () => { const n = await promptBox('Name:', s.name, 'Shape Name'); if (n != null && n.trim()) { renameUserShape(s.id, n.trim()); render(); } } },
              { label: 'Delete Shape', run: () => { removeUserShape(s.id); thumbCache.forEach((_, k) => { if (k.startsWith(s.id + ':')) thumbCache.delete(k); }); render(); } },
            ], e.clientX, e.clientY);
          },
        }, shapeThumb(s.id));
        grid.append(cell);
      }
      wrap.append(grid);
    }
    body.append(wrap);
  };
  render();
  body._menu = () => [{ label: 'Define Custom Shape…', run: () => cmd('defineCustomShape') }];
  const offs = [app.on('customshapes', render), app.on('opts', (id, k) => { if (id === 'customShape' && k === 'shapeId') render(); })];
  body._cleanup = () => offs.forEach(f => f());
}
