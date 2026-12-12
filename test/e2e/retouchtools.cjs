// P1.2: Magnetic Lasso, Patch, Content-Aware Move, Background Eraser, Color Replacement, Pattern Stamp,
// Art History Brush, the Content-Aware Fill workspace and Content-Aware Scale, driven with real mouse
// and keyboard events.
module.exports = async (win, OUT, errs) => {
  const check = require('./lib.cjs').checker(errs, 'retouchtools');
  const ev = (f, ...a) => win.evaluate(f, ...a);
  const shot = (n) => win.screenshot({ path: OUT + '/' + n + '.png' });
  const hist = () => ev(() => app.doc.history[app.doc.hIndex].name);
  const setTool = (t) => ev((id) => app.commands.setTool.run(id), t);

  // grey textured background, a dark disc, and a red square
  await ev(async () => {
    const { newDocument } = await import('./js/doc/document.js');
    const { addDoc } = await import('./js/commands/index.js');
    const d = newDocument({ width: 600, height: 400, name: 'retouch.psd' });
    const g = d.layers[0].canvas.getContext('2d');
    const id = g.createImageData(600, 400);
    let s = 7;
    const rnd = () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
    for (let y = 0; y < 400; y++) for (let x = 0; x < 600; x++) {
      const k = (y * 600 + x) * 4;
      let v = [150 + rnd() * 20, 160 + rnd() * 20, 170 + rnd() * 20];
      if (Math.hypot(x - 150, y - 150) < 60) v = [40, 40, 45];
      if (x >= 400 && x < 460 && y >= 120 && y < 180) v = [210, 40, 40];
      id.data[k] = v[0]; id.data[k + 1] = v[1]; id.data[k + 2] = v[2]; id.data[k + 3] = 255;
    }
    g.putImageData(id, 0, 0);
    d.layers[0].touch(true); d.history = []; d.hIndex = -1; d.commit('Open'); addDoc(d);
  });
  await win.waitForTimeout(500);
  const toS = (x, y) => ev(([x, y]) => { const v = app.doc.view, r = document.querySelector('#viewport').getBoundingClientRect(); return { x: r.left + (x - v.cx) * v.zoom + r.width / 2, y: r.top + (y - v.cy) * v.zoom + r.height / 2 }; }, [x, y]);
  const drag = async (pts, mods = []) => {
    const s = [];
    for (const p of pts) s.push(await toS(p[0], p[1]));
    for (const m of mods) await win.keyboard.down(m);
    await win.mouse.move(s[0].x, s[0].y); await win.mouse.down();
    for (const p of s.slice(1)) await win.mouse.move(p.x, p.y, { steps: 8 });
    await win.mouse.up();
    for (const m of mods) await win.keyboard.up(m);
    await win.waitForTimeout(300);
  };
  const pixel = (x, y) => ev(([x, y]) => { const L = app.doc.active; return [...L.canvas.getContext('2d').getImageData(x - L.x, y - L.y, 1, 1).data]; }, [x, y]);
  const waitIdle = async () => { for (let k = 0; k < 200; k++) { const b = await ev(() => { const p = document.querySelector('#st-progress'); return !!p && !p.classList.contains('hidden'); }); if (!b) break; await win.waitForTimeout(100); } await win.waitForTimeout(300); };

  // ---- toolbar groups and options bars
  const groups = await ev(async () => { const { TOOL_GROUPS } = await import('./js/ui/toolbar.js'); return TOOL_GROUPS.filter(Array.isArray).map(g => g.join(',')); });
  check(groups.includes('lasso,polyLasso,magLasso'), 'Magnetic Lasso is in the lasso group');
  check(groups.includes('spotHeal,removeTool,heal,patchTool,contentAwareMove,redEye'), 'Patch and Content-Aware Move are in the healing group');
  check(groups.includes('brush,pencil,colorReplace') && groups.includes('clone,patternStamp') && groups.includes('historyBrush,artHistoryBrush') && groups.includes('eraser,bgEraser,magicEraser'), 'Color Replacement, Pattern Stamp, Art History Brush and Background Eraser are grouped like Photoshop');
  for (const t of ['magLasso', 'patchTool', 'contentAwareMove', 'bgEraser', 'colorReplace', 'patternStamp', 'artHistoryBrush']) {
    await setTool(t);
    const n = await ev(() => document.querySelectorAll('#optionsbar > *').length);
    check(n > 2, 'options bar shows options for ' + t);
  }
  // Shift+L cycles to the Magnetic Lasso
  await setTool('lasso');
  await win.keyboard.press('Shift+L'); await win.keyboard.press('Shift+L');
  check(await ev(() => app.tool) === 'magLasso', 'Shift+L cycles to the Magnetic Lasso');

  // ---- Magnetic Lasso: click on the disc edge, move around it without the button, click the start point
  await setTool('magLasso');
  let p = await toS(90, 150); await win.mouse.click(p.x, p.y);
  for (let k = 1; k <= 24; k++) {
    const a = Math.PI + (k / 24) * Math.PI * 2 * 0.97;
    const q = await toS(150 + Math.cos(a) * 66, 150 + Math.sin(a) * 66);
    await win.mouse.move(q.x, q.y, { steps: 3 });
  }
  p = await toS(91, 151); await win.mouse.click(p.x, p.y);
  await win.waitForTimeout(300);
  const mb = await ev(() => app.doc.selBounds);
  check(await hist() === 'Magnetic Lasso', 'Magnetic Lasso commits a selection');
  check(mb && Math.abs(mb.w - 120) <= 10 && Math.abs(mb.h - 120) <= 10 && Math.abs(mb.x - 90) <= 6, 'Magnetic Lasso border snaps to the disc edge (' + JSON.stringify(mb) + ')');
  await shot('p12-01-maglasso');
  // Backspace and Escape while drawing
  p = await toS(300, 300); await win.mouse.click(p.x, p.y);
  await win.mouse.move(p.x + 80, p.y + 10, { steps: 4 });
  p = await toS(380, 310); await win.mouse.click(p.x, p.y);
  await win.keyboard.press('Backspace'); await win.keyboard.press('Escape');
  check(await ev(() => app.tools.magLasso.pts === null), 'Backspace and Escape cancel a border in progress');
  await ev(() => app.commands.deselect.run());

  // ---- Patch tool (Normal, Source): select around the red square, drag to clean background
  await setTool('patchTool');
  await drag([[392, 112], [468, 112], [468, 188], [392, 188], [392, 113]]);
  check(await hist() === 'Patch Selection', 'Patch tool draws its own selection');
  await drag([[430, 150], [430, 300]]);
  await waitIdle();
  check(await hist() === 'Patch Tool', 'Patch (Normal) commits');
  let px = await pixel(430, 150);
  check(px[0] < 190 && px[1] > 120, 'Patch replaced the red square with background (' + px + ')');
  await shot('p12-02-patch');
  await ev(() => app.commands.undo.run());
  await ev(() => { app.opts.patchTool.patch = 'contentAware'; });
  await drag([[430, 150], [520, 300]]);
  await waitIdle();
  px = await pixel(430, 150);
  check(await hist() === 'Patch Tool' && px[0] < 190, 'Patch (Content-Aware) removes the square too');
  await ev(() => { app.commands.undo.run(); app.opts.patchTool.patch = 'normal'; app.commands.deselect.run(); });

  // ---- Content-Aware Move: move the red square to the right-bottom
  await setTool('contentAwareMove');
  await drag([[392, 112], [468, 112], [468, 188], [392, 188], [392, 113]]);
  await drag([[430, 150], [500, 300]]);
  await waitIdle();
  check(await hist() === 'Content-Aware Move', 'Content-Aware Move commits');
  const moved = await pixel(500, 300), hole = await pixel(430, 150);
  check(moved[0] > 180 && moved[1] < 90, 'the square is at the drop point (' + moved + ')');
  check(hole[0] < 190 && hole[1] > 120, 'the old place is filled (' + hole + ')');
  const sb = await ev(() => app.doc.selBounds);
  check(sb && Math.abs(sb.x - 462) <= 4 && Math.abs(sb.y - 262) <= 4, 'selection follows the moved object');
  await shot('p12-03-camove');
  await ev(() => app.commands.deselect.run());

  // ---- Background Eraser: sample the grey background, erase around the disc edge
  await setTool('bgEraser');
  await ev(() => { app.opts.bgEraser.size = 50; app.opts.bgEraser.tolerance = 25; });
  await drag([[60, 150], [60, 260]]);
  check(await hist() === 'Background Eraser', 'Background Eraser commits');
  px = await pixel(60, 200);
  check(px[3] < 30, 'background pixels are erased (' + px + ')');
  check(await ev(() => app.doc.active.name === 'Layer 0' && !app.doc.active.locks.background), 'Background layer became Layer 0');
  const disc = await pixel(150, 150);
  check(disc[3] === 255, 'pixels outside the tolerance are kept');

  // ---- Color Replacement: paint inside the disc with red foreground
  await setTool('colorReplace');
  await ev(() => { app.fg = '#ff0000'; app.emit('colors'); app.opts.colorReplace.size = 40; app.opts.colorReplace.tolerance = 30; });
  await drag([[130, 150], [170, 150]]);
  check(await hist() === 'Color Replacement', 'Color Replacement commits');
  px = await pixel(150, 150);
  check(px[0] > px[1] + 5 && px[0] > px[2] + 5 && Math.abs(0.3 * px[0] + 0.59 * px[1] + 0.11 * px[2] - 40.5) < 4, 'dark disc pixels take the red hue but keep their luminosity (' + px + ')');

  // ---- Pattern Stamp on a new layer
  await ev(() => app.commands.newLayer.run());
  await setTool('patternStamp');
  await ev(() => { app.opts.patternStamp.pattern = 'stripes'; app.opts.patternStamp.size = 60; app.opts.patternStamp.hardness = 1; });
  await drag([[250, 330], [380, 330]]);
  check(await hist() === 'Pattern Stamp', 'Pattern Stamp commits');
  const pat = await ev(() => { const L = app.doc.active, d = L.canvas.getContext('2d').getImageData(260 - L.x, 320 - L.y, 40, 20).data; const vals = new Set(); for (let k = 0; k < d.length; k += 4) if (d[k + 3] > 200) vals.add(d[k] > 150 ? 'l' : 'd'); return [...vals]; });
  check(pat.length === 2, 'Pattern Stamp paints the pattern (light and dark stripes)');

  // ---- Art History Brush from the opening state, on the base layer
  await ev(() => { const d = app.doc; d.setActive(d.layers[0].id); app.historySource = 0; });
  await setTool('artHistoryBrush');
  await ev(() => { app.opts.artHistoryBrush.style = 'tightMedium'; app.opts.artHistoryBrush.area = 40; app.opts.artHistoryBrush.size = 6; });
  await drag([[60, 160], [100, 260]]);
  check(await hist() === 'Art History Brush', 'Art History Brush commits');
  px = await pixel(60, 200);
  check(px[3] > 100, 'Art History Brush repaints the erased area from the history state (' + px + ')');
  await shot('p12-04-brushes');

  // ---- Content-Aware Fill workspace
  await ev(async () => { const { rectSel } = await import('./js/doc/selection.js'); const d = app.doc; d.setSelection(rectSel(d, { x: 455, y: 255, w: 70, h: 70 }, 0, true)); d.commit('Rectangular Marquee'); });
  await ev(() => { app.commands.contentAwareFill.run(); });
  await win.waitForSelector('.caf-modal', { timeout: 5000 });
  check(await ev(() => !!document.querySelector('.caf-modal canvas.caf-left') && !!document.querySelector('.caf-modal canvas.caf-preview')), 'workspace shows the sampling view and the preview');
  for (let k = 0; k < 200 && await ev(() => document.querySelector('.caf-modal').__caf.busy); k++) await win.waitForTimeout(100);
  check(await ev(() => !!document.querySelector('.caf-modal').__caf.result), 'workspace computes a preview');
  // paint with the sampling brush (custom sampling), switch rotation adaptation
  const lc = await ev(() => { const r = document.querySelector('.caf-left').getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; });
  await win.mouse.move(lc.x + 10, lc.y + 10); await win.mouse.down(); await win.mouse.move(lc.x + lc.w / 3, lc.y + 20, { steps: 5 }); await win.mouse.up();
  check(await ev(() => document.querySelector('.caf-modal .seg .on')?.textContent) === 'Custom', 'painting the sampling area switches to Custom');
  await ev(() => { const s = [...document.querySelectorAll('.caf-modal select')][1]; s.value = 'low'; s.dispatchEvent(new Event('change')); });
  await win.waitForTimeout(400);
  await shot('p12-05-caf-workspace');
  await ev(() => [...document.querySelectorAll('.caf-modal .mf .btn')].find(b => b.textContent === 'OK').click());
  for (let k = 0; k < 300 && await ev(() => !!document.querySelector('.caf-modal')); k++) await win.waitForTimeout(100);
  await waitIdle();
  check(await hist() === 'Content-Aware Fill', 'workspace OK commits Content-Aware Fill');
  px = await pixel(490, 290);
  check(px[0] < 190, 'the moved square is filled (' + px + ')');
  // direct fill to a new layer (used by Actions playback)
  const nLayers = await ev(() => app.doc.layers.length);
  await ev(async () => { const d = app.doc; d.setActive(d.layers[0].id); await app.commands.contentAwareFill.run({ output: 'new' }); });
  check(await ev(() => app.doc.layers.length) === nLayers + 1 && await hist() === 'Content-Aware Fill', 'Output To: New Layer adds a layer');
  await ev(() => app.commands.deselect.run());

  // ---- Content-Aware Scale: dialog, then OK
  await ev(() => { const d = app.doc; d.setActive(d.layers[0].id); });
  await ev(() => { app.commands.contentAwareScale.run(); });
  await win.waitForSelector('.cas-modal', { timeout: 5000 });
  await ev(() => { const i = document.querySelector('.cas-modal input[type=number]'); i.value = 70; i.dispatchEvent(new Event('input')); i.dispatchEvent(new Event('change')); });
  await win.waitForTimeout(300);
  await shot('p12-06-cas-dialog');
  await ev(() => [...document.querySelectorAll('.cas-modal .mf .btn')].find(b => b.textContent === 'OK').click());
  for (let k = 0; k < 300 && await ev(() => app.doc.history[app.doc.hIndex].name !== 'Content-Aware Scale'); k++) await win.waitForTimeout(100);
  check(await hist() === 'Content-Aware Scale', 'Content-Aware Scale commits');
  const cb = await ev(async () => { const { alphaBounds } = await import('./js/util.js'); const L = app.doc.active; const b = alphaBounds(L.canvas); return b; });
  check(cb && Math.abs(cb.w - 420) <= 2 && Math.abs(cb.h - 280) <= 2, 'layer content is scaled to 70% (' + JSON.stringify(cb) + ')');
  await ev(() => app.commands.undo.run());
  check(await ev(() => app.doc.layers[0].canvas.width) === 600, 'undo restores the layer');
  await shot('p12-07-done');
};
