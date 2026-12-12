// Strata's own custom shape library for the Custom Shape tool and the Shapes panel. Every shape here was drawn for
// Strata (no Adobe presets). Shapes are SVG path data in a 100 × 100 box; holes are separate subpaths, filled
// even-odd. Pure data plus a few generators, so it runs in Node for tests.

const r2 = (v) => Math.round(v * 100) / 100;

function polar(cx, cy, r, a) { return [r2(cx + Math.cos(a) * r), r2(cy + Math.sin(a) * r)]; }

function starPath(points, inner, rot = -Math.PI / 2) {
  const k = points * 2, parts = [];
  for (let i = 0; i < k; i++) { const [x, y] = polar(50, 50, i % 2 ? 50 * inner : 50, rot + i * Math.PI / points); parts.push((i ? 'L' : 'M') + x + ' ' + y); }
  return parts.join(' ') + ' Z';
}

function circlePath(cx, cy, r) {
  const k = r * 0.5522847498;
  return `M${cx} ${cy - r} C${r2(cx + k)} ${cy - r} ${cx + r} ${r2(cy - k)} ${cx + r} ${cy} C${cx + r} ${r2(cy + k)} ${r2(cx + k)} ${cy + r} ${cx} ${cy + r} C${r2(cx - k)} ${cy + r} ${cx - r} ${r2(cy + k)} ${cx - r} ${cy} C${cx - r} ${r2(cy - k)} ${r2(cx - k)} ${cy - r} ${cx} ${cy - r} Z`;
}

function gearPath(teeth, outer, root, hole) {
  const parts = [], step = 2 * Math.PI / teeth;
  for (let i = 0; i < teeth; i++) {
    const a = -Math.PI / 2 + i * step;
    const pts = [polar(50, 50, root, a - step * 0.5), polar(50, 50, root, a - step * 0.28), polar(50, 50, outer, a - step * 0.16), polar(50, 50, outer, a + step * 0.16), polar(50, 50, root, a + step * 0.28)];
    pts.forEach(([x, y], k) => parts.push((i === 0 && k === 0 ? 'M' : 'L') + x + ' ' + y));
  }
  return parts.join(' ') + ' Z ' + circlePath(50, 50, hole);
}

function flowerPath(petals, rIn, rOut) {
  const parts = [], step = 2 * Math.PI / petals;
  for (let i = 0; i < petals; i++) {
    const a = -Math.PI / 2 + i * step;
    const [sx, sy] = polar(50, 50, rIn, a - step / 2), [ex, ey] = polar(50, 50, rIn, a + step / 2);
    const [c1x, c1y] = polar(50, 50, rOut * 1.25, a - step * 0.45), [c2x, c2y] = polar(50, 50, rOut * 1.25, a + step * 0.45);
    parts.push((i ? '' : 'M' + sx + ' ' + sy + ' ') + 'C' + c1x + ' ' + c1y + ' ' + c2x + ' ' + c2y + ' ' + ex + ' ' + ey);
  }
  return parts.join(' ') + ' Z';
}

function sunPath(rays) {
  const parts = [], step = 2 * Math.PI / rays;
  for (let i = 0; i < rays; i++) {
    const a = -Math.PI / 2 + i * step;
    const [x1, y1] = polar(50, 50, 30, a - step * 0.22), [x2, y2] = polar(50, 50, 50, a), [x3, y3] = polar(50, 50, 30, a + step * 0.22);
    parts.push(`M${x1} ${y1} L${x2} ${y2} L${x3} ${y3} Z`);
  }
  return parts.join(' ') + ' ' + circlePath(50, 50, 24);
}

export const CUSTOM_SHAPE_GROUPS = [
  {
    name: 'Basics',
    shapes: [
      { id: 'heart', name: 'Heart', d: 'M50 92 C30 76 4 58 4 32 C4 16 16 6 29 6 C39 6 46 12 50 20 C54 12 61 6 71 6 C84 6 96 16 96 32 C96 58 70 76 50 92 Z' },
      { id: 'ring', name: 'Ring', d: circlePath(50, 50, 48) + ' ' + circlePath(50, 50, 30) },
      { id: 'star5', name: '5 Point Star', d: starPath(5, 0.42) },
      { id: 'burst12', name: '12 Point Burst', d: starPath(12, 0.72) },
      { id: 'burst24', name: 'Seal', d: starPath(24, 0.86) },
      { id: 'cross', name: 'Cross', d: 'M36 4 H64 V36 H96 V64 H64 V96 H36 V64 H4 V36 H36 Z' },
      { id: 'diamond', name: 'Diamond', d: 'M50 2 L92 50 L50 98 L8 50 Z' },
      { id: 'octagonFrame', name: 'Octagon Frame', d: 'M30 2 H70 L98 30 V70 L70 98 H30 L2 70 V30 Z M34 14 L14 34 V66 L34 86 H66 L86 66 V34 L66 14 Z' },
    ],
  },
  {
    name: 'Arrows',
    shapes: [
      { id: 'arrowRight', name: 'Arrow Right', d: 'M4 38 H58 V16 L96 50 L58 84 V62 H4 Z' },
      { id: 'arrowDouble', name: 'Double Arrow', d: 'M4 50 L30 22 V38 H70 V22 L96 50 L70 78 V62 H30 V78 Z' },
      { id: 'chevron', name: 'Chevron', d: 'M8 6 H48 L92 50 L48 94 H8 L52 50 Z' },
      { id: 'arrowCurve', name: 'Curved Arrow', d: 'M14 92 C14 52 34 30 66 28 V8 L96 38 L66 68 V48 C46 49 32 64 32 92 Z' },
      { id: 'arrowCircle', name: 'Circular Arrow', d: 'M50 8 C70 8 88 22 92 42 L98 42 L84 62 L70 42 L76 42 C72 30 62 22 50 22 C35 22 22 35 22 50 C22 65 35 78 50 78 C58 78 65 75 70 69 L80 79 C72 87 62 92 50 92 C27 92 8 73 8 50 C8 27 27 8 50 8 Z' },
      { id: 'arrowPointer', name: 'Pointer', d: 'M10 4 L90 52 L54 58 L72 92 L58 98 L40 64 L10 88 Z' },
    ],
  },
  {
    name: 'Symbols',
    shapes: [
      { id: 'check', name: 'Check Mark', d: 'M6 54 L20 40 L38 58 L80 14 L94 28 L38 86 Z' },
      { id: 'close', name: 'Close Mark', d: 'M18 4 L50 36 L82 4 L96 18 L64 50 L96 82 L82 96 L50 64 L18 96 L4 82 L36 50 L4 18 Z' },
      { id: 'bolt', name: 'Lightning Bolt', d: 'M58 2 L14 58 H44 L36 98 L86 38 H54 Z' },
      { id: 'speech', name: 'Speech Bubble', d: 'M16 8 H84 C92 8 98 14 98 22 V60 C98 68 92 74 84 74 H44 L20 94 L26 74 H16 C8 74 2 68 2 60 V22 C2 14 8 8 16 8 Z' },
      { id: 'pin', name: 'Map Pin', d: 'M50 98 C38 78 16 58 16 36 C16 17 31 2 50 2 C69 2 84 17 84 36 C84 58 62 78 50 98 Z ' + circlePath(50, 36, 14) },
      { id: 'gear', name: 'Gear', d: gearPath(10, 50, 38, 15) },
      { id: 'tag', name: 'Tag', d: 'M4 14 C4 8 8 4 14 4 H50 L96 50 L50 96 L4 50 Z ' + circlePath(24, 24, 8) },
      { id: 'house', name: 'House', d: 'M50 4 L96 46 H82 V96 H60 V66 H40 V96 H18 V46 H4 Z' },
    ],
  },
  {
    name: 'Nature',
    shapes: [
      { id: 'leaf', name: 'Leaf', d: 'M8 92 C8 40 40 8 94 6 C92 60 60 92 8 92 Z' },
      { id: 'drop', name: 'Drop', d: 'M50 2 C64 26 84 46 84 66 C84 85 69 98 50 98 C31 98 16 85 16 66 C16 46 36 26 50 2 Z' },
      { id: 'flower', name: 'Flower', d: flowerPath(6, 16, 48) + ' ' + circlePath(50, 50, 10) },
      { id: 'sun', name: 'Sun', d: sunPath(12) },
      { id: 'moon', name: 'Crescent Moon', d: 'M62 4 C36 10 18 30 18 54 C18 78 38 96 64 96 C76 96 86 92 94 84 C88 86 82 87 76 87 C52 87 34 70 34 48 C34 28 46 12 62 4 Z' },
      { id: 'cloud', name: 'Cloud', d: 'M24 82 C12 82 4 74 4 63 C4 52 13 44 24 44 C25 30 37 20 51 20 C63 20 73 28 77 39 C88 39 96 48 96 60 C96 72 87 82 76 82 Z' },
      { id: 'snowflake', name: 'Snowflake', d: starPath(6, 0.3, 0) },
      { id: 'paw', name: 'Paw Print', d: 'M50 54 C66 54 80 68 80 80 C80 90 72 96 62 96 C56 96 54 92 50 92 C46 92 44 96 38 96 C28 96 20 90 20 80 C20 68 34 54 50 54 Z ' + circlePath(18, 40, 10) + ' ' + circlePath(38, 20, 11) + ' ' + circlePath(62, 20, 11) + ' ' + circlePath(82, 40, 10) },
    ],
  },
  {
    name: 'Banners and Frames',
    shapes: [
      { id: 'ribbon', name: 'Ribbon Banner', d: 'M2 30 H22 V22 H78 V30 H98 L88 48 L98 66 H70 V60 H30 V66 H2 L12 48 Z' },
      { id: 'flag', name: 'Flag', d: 'M10 4 H18 V98 H10 Z M22 8 C38 0 52 16 70 8 C78 5 86 6 94 10 V54 C86 50 78 49 70 52 C52 60 38 44 22 52 Z' },
      { id: 'frameSquare', name: 'Square Frame', d: 'M2 2 H98 V98 H2 Z M14 14 V86 H86 V14 Z' },
      { id: 'frameScallop', name: 'Scalloped Frame', d: (() => { const parts = [], n = 16; for (let i = 0; i < n; i++) { const a0 = -Math.PI / 2 + i * 2 * Math.PI / n, a1 = a0 + 2 * Math.PI / n, am = (a0 + a1) / 2; const [sx, sy] = polar(50, 50, 44, a0), [cx, cy] = polar(50, 50, 56, am), [ex, ey] = polar(50, 50, 44, a1); parts.push((i ? '' : 'M' + sx + ' ' + sy + ' ') + 'Q' + cx + ' ' + cy + ' ' + ex + ' ' + ey); } return parts.join(' ') + ' Z ' + circlePath(50, 50, 34); })() },
      { id: 'badge', name: 'Badge', d: 'M50 2 L62 12 L78 10 L82 26 L96 34 L90 50 L96 66 L82 74 L78 90 L62 88 L50 98 L38 88 L22 90 L18 74 L4 66 L10 50 L4 34 L18 26 L22 10 L38 12 Z' },
      { id: 'label', name: 'Label', d: 'M14 20 H86 C86 28 92 34 98 34 V66 C92 66 86 72 86 80 H14 C14 72 8 66 2 66 V34 C8 34 14 28 14 20 Z' },
    ],
  },
];

export const ALL_CUSTOM_SHAPES = CUSTOM_SHAPE_GROUPS.flatMap(g => g.shapes.map(s => ({ ...s, group: g.name })));
export const findCustomShape = (id, extra = []) => ALL_CUSTOM_SHAPES.find(s => s.id === id) || extra.find(s => s.id === id) || null;
