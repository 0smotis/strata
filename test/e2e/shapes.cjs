// P1.5 Shapes and vectors: live shapes and corner radii, path operations, Merge Shape Components, stroke options,
// Custom Shape tool and Shapes panel, Define Custom Shape, Curvature Pen, Combine Shapes, Distribute, PSD round trip.
module.exports = async (win, OUT, errs) => {
  const check = require('./lib.cjs').checker(errs, 'shapes');
  const ev = (f, ...a) => win.evaluate(f, ...a);
  const shot = (n) => win.screenshot({ path: OUT + '/shapes-' + n + '.png' });
  const H = () => ev(() => app.doc.history[app.doc.hIndex].name);

  await ev(async () => {
    const { newDocument } = await import('./js/doc/document.js'); const { addDoc } = await import('./js/commands/index.js');
    const d = newDocument({ width: 800, height: 600, name: 'shapes.psd' });
    d.layers[0].visible = false; // so composite alpha shows the shapes alone
    d.history = []; d.hIndex = -1; d.commit('Open'); addDoc(d);
    app.fg = '#2266cc';
  });
  await win.waitForTimeout(400);
  const toS = (x, y) => ev(([x, y]) => { const v = app.doc.view, r = document.querySelector('#viewport').getBoundingClientRect(); return { x: r.left + (x - v.cx) * v.zoom + r.width / 2, y: r.top + (y - v.cy) * v.zoom + r.height / 2 }; }, [x, y]);
  const setTool = (t) => ev((t) => app.commands.setTool.run(t), t);
  const drag = async (tool, a, b, mods = []) => {
    await setTool(tool);
    const s = await toS(a[0], a[1]), e = await toS(b[0], b[1]);
    for (const m of mods) await win.keyboard.down(m);
    await win.mouse.move(s.x, s.y); await win.mouse.down();
    await win.mouse.move(e.x, e.y, { steps: 8 });
    for (const m of mods) await win.keyboard.up(m);
    await win.mouse.up();
    await win.waitForTimeout(200);
  };
  // alpha (0-255) of the composite at a document point
  const alphaAt = (x, y) => ev(([x, y]) => { const c = app.doc.render(true); return c.getContext('2d').getImageData(x, y, 1, 1).data[3]; }, [x, y]);
  const info = () => ev(() => { const L = app.doc.active; return { kind: L.kind, name: L.name, data: JSON.parse(JSON.stringify(L.data)), tx: L.tx, n: app.doc.all().length }; });

  // --- Rectangle with corner radius, then per-corner radii
  await ev(() => { Object.assign(app.opts.rectShape, { mode: 'shape', pathOp: 'new', radius: 30, stroke: null, noFill: false, fill: null }); });
  await drag('rectShape', [100, 100], [300, 250]);
  let i = await info();
  check(i.kind === 'shape' && i.data.shape === 'rect' && i.data.radii.join() === '30,30,30,30', 'Rectangle tool makes a live rectangle with 30 px radii');
  check(await H() === 'Rectangle Tool', 'history: Rectangle Tool');
  check(await alphaAt(200, 175) > 250 && await alphaAt(102, 102) < 10, 'rounded corner is transparent, centre filled');
  // Properties panel shows the four corner fields
  await ev(() => app.commands.showPanel.run('properties'));
  await win.waitForTimeout(200);
  check(await ev(() => document.querySelectorAll('[data-role="corner-radii"] input').length) === 4, 'Properties panel shows four corner radius fields');
  await ev(async () => { const { setLive, editableLive } = await import('./js/doc/shapes.js'); const L = app.doc.active; const e = editableLive(L.data); setLive(L.data, e.index, { ...e.live, radii: [0, 60, 0, 60] }); L.touch(); app.doc.invalidate(); app.doc.commit('Shape Properties', 'rect'); });
  check(await alphaAt(102, 102) > 250 && await alphaAt(298, 102) < 10, 'per-corner radii: square top left, round top right');

  // --- Shift at mouse-down combines an ellipse into the active shape layer
  await ev(() => { Object.assign(app.opts.ellipseShape, { mode: 'shape', pathOp: 'new', stroke: null }); });
  await drag('ellipseShape', [250, 200], [350, 300], ['Shift']);
  i = await info();
  check(i.data.shape === 'path' && i.data.subpaths.length === 2 && i.data.subpaths[1].op === 'combine', 'Shift-drag adds a Combine component to the same layer');
  check(i.data.subpaths[0].live && i.data.subpaths[0].live.shape === 'rect' && i.data.subpaths[1].live.shape === 'ellipse', 'both components keep their live parameters');
  check(i.n === 2, 'no new layer was created');
  check(await alphaAt(330, 280) > 250, 'combined ellipse area is filled');

  // --- Subtract Front Shape from the options bar
  await ev(() => { app.opts.ellipseShape.pathOp = 'subtract'; });
  await drag('ellipseShape', [150, 130], [210, 190]);
  i = await info();
  check(i.data.subpaths[2].op === 'subtract', 'Subtract Front Shape component added');
  check(await alphaAt(180, 160) < 10 && await alphaAt(120, 220) > 250, 'subtracted hole is transparent, the rest stays filled');
  await shot('ops');

  // --- Merge Shape Components
  await ev(() => app.commands.mergeShapeComponents.run());
  i = await info();
  check(await H() === 'Merge Shape Components', 'history: Merge Shape Components');
  check(i.data.subpaths.filter(s => s.op).length === 1 && i.data.subpaths.every(s => !s.live), 'merged into one component without live parameters');
  check(await alphaAt(180, 160) < 10 && await alphaAt(330, 280) > 250 && await alphaAt(120, 220) > 250, 'merged shape looks the same');
  await ev(() => { app.doc.undo(); });
  check((await info()).data.subpaths.length === 3, 'undo restores the three components');

  // --- Path Selection: pick a component, edit its live properties, change its operation, align it
  await setTool('pathSelect');
  { const s = await toS(330, 280); await win.mouse.click(s.x, s.y); await win.waitForTimeout(250); }
  check(await ev(() => [...app.tools.pathSelect.sel].every(k => k.startsWith('1:'))), 'Path Selection picks the ellipse component');
  check(await ev(() => [...document.querySelectorAll('.props .muted')].some(e => e.textContent === 'Ellipse')), 'Properties panel shows the selected live ellipse');
  await ev(() => app.commands.setComponentOp.run('exclude'));
  check((await info()).data.subpaths[1].op === 'exclude' && await H() === 'Change Path Operation', 'path operation of the selected component changed');
  await ev(() => app.commands.alignComponents.run('left', true));
  const ex = await ev(() => { const L = app.doc.active; return L.data.subpaths[1].live.x + L.tx[4]; });
  check(Math.abs(ex) < 0.01 && await H() === 'Align', 'Align To Canvas moves the component to the left edge (' + ex + ')');
  await ev(() => { app.doc.undo(); app.doc.undo(); });
  check((await info()).data.subpaths[1].op === 'combine', 'undo restores the operation');

  // --- Stroke options: inside vs outside alignment, dashes
  await ev(() => { Object.assign(app.opts.rectShape, { radius: 0, pathOp: 'new', stroke: '#ff0000', strokeWidth: 10, strokeAlign: 'inside', noFill: true, dashes: null }); });
  await drag('rectShape', [450, 100], [650, 250]);
  i = await info();
  check(i.data.strokeAlign === 'inside' && i.data.fill === null, 'new rectangle has an inside stroke and no fill');
  check(await alphaAt(455, 175) > 250 && await alphaAt(446, 175) < 10, 'inside stroke stays within the shape');
  await ev(() => { const L = app.doc.active; L.data.strokeAlign = 'outside'; L.touch(); app.doc.invalidate(); app.doc.commit('Shape Properties', 'rect'); });
  check(await alphaAt(446, 175) > 250 && await alphaAt(455, 175) < 10, 'outside stroke sits beyond the edge');
  await ev(() => { const L = app.doc.active; L.data.strokeAlign = 'center'; L.data.dashes = [4, 4]; L.touch(); app.doc.invalidate(); app.doc.commit('Shape Properties', 'rect'); });
  const along = await ev(() => { const c = app.doc.render(true).getContext('2d').getImageData(470, 100, 160, 1).data; let on = 0, off = 0; for (let k = 3; k < c.length; k += 4) { if (c[k] > 200) on++; else if (c[k] < 30) off++; } return { on, off }; });
  check(along.on > 40 && along.off > 40, 'dashed stroke alternates dashes and gaps (' + JSON.stringify(along) + ')');
  // Stroke options menu in the options bar
  await setTool('rectShape');
  await win.waitForTimeout(150);
  await win.click('[data-role="stroke-options"]');
  await win.waitForTimeout(150);
  check(await ev(() => [...document.querySelectorAll('#menus .menu .it')].map(e => e.textContent).join('|').includes('More Options')), 'Stroke Options menu opens from the options bar');
  await win.keyboard.press('Escape'); await win.mouse.click(5, 300); await win.waitForTimeout(100);

  // --- Polygon with star ratio and corner radius
  await ev(() => { Object.assign(app.opts.polygonShape, { mode: 'shape', pathOp: 'new', sides: 6, starRatio: 50, cornerRadius: 4, stroke: null, noFill: false }); });
  await drag('polygonShape', [100, 350], [220, 470]);
  i = await info();
  check(i.data.shape === 'polygon' && i.data.starRatio === 0.5 && i.data.cornerRadius === 4, 'polygon keeps star ratio and corner radius');

  // --- Custom Shape tool and Shapes panel
  await ev(() => app.commands.showPanel.run('shapes'));
  await win.waitForTimeout(200);
  const cells = await ev(() => document.querySelectorAll('.shape-cell').length);
  check(cells >= 30, 'Shapes panel lists the library (' + cells + ' shapes)');
  await win.click('.shape-cell[data-shape="ring"]');
  await win.waitForTimeout(150);
  check(await ev(() => app.tool === 'customShape' && app.opts.customShape.shapeId === 'ring'), 'clicking a shape picks it and selects the Custom Shape tool');
  await ev(() => { Object.assign(app.opts.customShape, { pathOp: 'new', stroke: null, noFill: false }); });
  await drag('customShape', [300, 350], [420, 470], []);
  i = await info();
  check(await H() === 'Custom Shape Tool' && i.data.shape === 'path' && i.data.subpaths.length === 2, 'Custom Shape tool draws the ring as one layer');
  check(await alphaAt(360, 410) < 10 && await alphaAt(304, 410) > 200, 'ring hole is transparent, ring is filled');

  // --- Define Custom Shape from the active layer
  const run = ev(() => { app.commands.defineCustomShape.run(); });
  await win.waitForTimeout(300);
  await win.click('.modal .btn.primary');
  await run; await win.waitForTimeout(300);
  check(await ev(() => JSON.parse(localStorage.getItem('strata.customShapes') || '[]').length) === 1, 'Define Custom Shape saves a user shape');
  check(await ev(() => document.querySelectorAll('.shape-cell').length) === cells + 1, 'the new shape appears in the Shapes panel');

  // --- Curvature Pen (shape mode)
  await ev(() => { Object.assign(app.opts.curvaturePen, { mode: 'shape', pathOp: 'new' }); });
  await setTool('curvaturePen');
  for (const [x, y] of [[500, 350], [580, 450], [660, 350]]) { const s = await toS(x, y); await win.mouse.click(s.x, s.y); await win.waitForTimeout(120); }
  { const s = await toS(740, 450); await win.mouse.dblclick(s.x, s.y); await win.waitForTimeout(120); }
  await win.keyboard.press('Enter'); await win.waitForTimeout(200);
  i = await info();
  const sp = i.data.subpaths?.[0];
  check(i.kind === 'shape' && sp && sp.curv && sp.pts.length === 4, 'Curvature Pen makes a 4-point path (' + (sp ? sp.pts.length : 0) + ')');
  check(sp && sp.pts[1].smooth && sp.pts[1].in && sp.pts[1].out, 'middle points are smooth');
  check(sp && sp.pts[3].corner === true, 'double-click made a corner point');
  check(await H() === 'Curvature Pen', 'history: Curvature Pen');
  await shot('curvature');

  // --- Pen with Combine adds a component to the active shape layer
  await ev(() => { Object.assign(app.opts.pen, { mode: 'shape', pathOp: 'combine' }); });
  const nBefore = (await info()).data.subpaths.length;
  await setTool('pen');
  for (const [x, y] of [[520, 500], [600, 500], [560, 560], [520, 500]]) { const s = await toS(x, y); await win.mouse.click(s.x, s.y); await win.waitForTimeout(100); }
  await win.waitForTimeout(200);
  i = await info();
  check(i.data.subpaths.length === nBefore + 1 && i.data.subpaths[nBefore].op === 'combine', 'Pen with Combine Shapes adds a component');
  await ev(() => { app.opts.pen.pathOp = 'new'; });

  // --- Combine Shapes (Layer menu) and Distribute
  await ev(async () => {
    const { Layer } = await import('./js/doc/document.js');
    const d = app.doc;
    for (const [x, n] of [[20, 'A'], [60, 'B'], [700, 'C']]) { const L = new Layer('shape', { name: 'Box ' + n, tx: [1, 0, 0, 1, x, 520], data: { shape: 'rect', w: 40, h: 40, radius: 0, fill: '#00aa00', stroke: null } }); d.addLayer(L); }
    const ids = d.all().filter(l => l.name.startsWith('Box ')).map(l => l.id);
    d.selectedIds = new Set(ids); d.emit('layers');
    app.commands.distribute.run('left');
  });
  const xs = await ev(() => app.doc.all().filter(l => l.name.startsWith('Box ')).map(l => l.tx[4]));
  check(await H() === 'Distribute' && xs.join() === '20,360,700', 'Distribute Left Edges spaces the layers evenly (' + xs + ')');
  await ev(() => { const d = app.doc; d.selectedIds = new Set(d.all().filter(l => l.name === 'Box A' || l.name === 'Box B').map(l => l.id)); app.commands.combineShapes.run('subtract'); });
  i = await info();
  check(await H() === 'Combine Shapes' && i.name === 'Box A' && i.data.subpaths.length === 2 && i.data.subpaths[1].op === 'subtract', 'Combine Shapes > Subtract Front Shape merges two layers into one');

  // --- PSD round trip keeps operations, stroke options and live rectangles
  const back = await ev(async () => {
    const { savePsdBytes, openBytes } = await import('./js/doc/io.js');
    const d2 = await openBytes(savePsdBytes(app.doc), 'x.psd');
    return d2.all().filter(l => l.kind === 'shape').map(l => ({ name: l.name, ops: l.data.subpaths.map(s => s.op || '-').join(','), align: l.data.strokeAlign, dashes: l.data.dashes, live: l.data.subpaths.map(s => s.live ? s.live.shape + ':' + (s.live.radii || []).map(Math.round).join('/') : '').join(',') }));
  });
  console.log('psd', JSON.stringify(back));
  const first = back.find(l => l.name === 'Rectangle 1');
  check(first && first.ops === 'combine,combine,subtract', 'PSD keeps path operations (' + (first && first.ops) + ')');
  const stroked = back.find(l => l.name === 'Rectangle 2');
  check(stroked && stroked.align === 'center' && JSON.stringify(stroked.dashes) === '[4,4]', 'PSD keeps stroke alignment and dashes');
  check(stroked && stroked.live === 'rect:0/0/0/0', 'PSD keeps a live rectangle (' + (stroked && stroked.live) + ')');
  const boxA = back.find(l => l.name === 'Box A');
  check(boxA && boxA.live === 'rect:0/0/0/0,rect:0/0/0/0', 'PSD keeps live rectangles in a combined layer (' + (boxA && boxA.live) + ')');
  await shot('final');
};
