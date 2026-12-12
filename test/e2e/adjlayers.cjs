// P1.12: Light, Color and Vibrance, Clarity and Dehaze and Grain adjustment layers.
module.exports = async (win, OUT, errs) => {
  const check = require('./lib.cjs').checker(errs, 'adjlayers');
  const ev = (f, ...a) => win.evaluate(f, ...a);
  const shot = (n) => win.screenshot({ path: OUT + '/' + n + '.png' });
  const log = (...a) => console.log(...a);

  await ev(async () => {
    const { newDocument } = await import('./js/doc/document.js');
    const { addDoc } = await import('./js/commands/index.js');
    const d = newDocument({ width: 600, height: 400, name: 'adj.psd' });
    const g = d.layers[0].canvas.getContext('2d');
    const gr = g.createLinearGradient(0, 0, 0, 400);
    gr.addColorStop(0, '#9cb7d6');
    gr.addColorStop(0.5, '#d9dde2');
    gr.addColorStop(0.51, '#6b7f4e');
    gr.addColorStop(1, '#3d4a2c');
    g.fillStyle = gr;
    g.fillRect(0, 0, 600, 400);
    g.fillStyle = '#808080';
    g.fillRect(40, 40, 60, 60); // neutral grey patch for the white balance eyedropper
    g.fillStyle = '#c84';
    g.beginPath();
    g.arc(420, 250, 60, 0, 7);
    g.fill();
    d.layers[0].touch(true);
    d.history = [];
    d.hIndex = -1;
    d.commit('Open');
    addDoc(d);
  });
  await win.waitForTimeout(600);

  // Composite statistics: mean RGB and the mean of the grey patch.
  const stats = () => ev(() => {
    const c = app.doc.render(true);
    const id = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
    let r = 0, g = 0, b = 0, n = 0, dev = 0;
    for (let i = 0; i < id.length; i += 4) { r += id[i]; g += id[i + 1]; b += id[i + 2]; n++; }
    const p = c.getContext('2d').getImageData(45, 45, 50, 50).data;
    let pr = 0, pg = 0, pb = 0, m = 0;
    for (let i = 0; i < p.length; i += 4) { pr += p[i]; pg += p[i + 1]; pb += p[i + 2]; m++; }
    const pm = (pr + pg + pb) / 3 / m;
    for (let i = 0; i < p.length; i += 4) dev += Math.abs(p[i] - pm);
    return { r: r / n, g: g / n, b: b / n, l: (r + g + b) / 3 / n, pr: pr / m, pg: pg / m, pb: pb / m, pdev: dev / m };
  });
  const base = await stats();

  log('step menus and Adjustments panel');
  const menus = await ev(async () => {
    const { MENUS } = await import('./js/commands/index.js');
    const flat = [];
    const walk = (items, path) => (items || []).forEach((it) => {
      if (!it || typeof it !== 'object') return;
      const sub = typeof it.sub === 'function' ? it.sub() : it.sub;
      if (sub) walk(sub, path + '/' + it.label);
      else flat.push(path + '/' + it.label);
    });
    walk(MENUS.map(([label, sub]) => ({ label, sub })), '');
    [...document.querySelectorAll('#panels .ptab')].find((t) => t.textContent === 'Adjustments').click();
    const panel = [...document.querySelectorAll('#panels .adjgrid button[title]')].map((b) => b.title);
    return { flat, panel };
  });
  const imgAdj = menus.flat.filter((p) => p.includes('/Adjustments/'));
  const newAdj = menus.flat.filter((p) => p.includes('/New Adjustment Layer/'));
  log('image adjustments', imgAdj.length, 'new adjustment layer', newAdj.length);
  check(imgAdj.length > 0 && !imgAdj.some((p) => /Light…|Color and Vibrance|Clarity and Dehaze|Grain/.test(p)), 'Image > Adjustments does not list the layer-only adjustments');
  check(['Light…', 'Color and Vibrance…', 'Clarity and Dehaze…', 'Grain…'].every((n) => newAdj.some((p) => p.endsWith('/' + n))), 'Layer > New Adjustment Layer lists Light, Color and Vibrance, Clarity and Dehaze, Grain');
  check(['Light', 'Color and Vibrance', 'Clarity and Dehaze', 'Grain'].every((n) => menus.panel.includes(n)), 'Adjustments panel has the four new buttons');
  check(!menus.panel.includes('Brightness/Contrast'), 'Adjustments panel offers Light in place of Brightness/Contrast');

  log('step Light');
  await ev(() => document.querySelector('#panels .adjgrid button[title="Light"]').click());
  await win.waitForTimeout(300);
  await ev(() => [...document.querySelectorAll('#panels .ptab')].find((t) => t.textContent === 'Properties').click());
  await win.waitForTimeout(400);
  const lightUI = await ev(() => ({
    kind: app.doc.active.kind, type: app.doc.active.data.type, name: app.doc.active.name,
    labels: [...document.querySelectorAll('#panels .row > label')].map((l) => l.textContent),
    hist: app.doc.history[app.doc.hIndex]?.name,
  }));
  log(JSON.stringify(lightUI));
  check(lightUI.kind === 'adjustment' && lightUI.type === 'light', 'Light adjustment layer created from the panel');
  check(['Version', 'Exposure', 'Contrast', 'Highlights', 'Shadows', 'Whites', 'Blacks'].every((n) => lightUI.labels.includes(n)), 'Properties shows the Light controls');
  // Drag the Exposure slider through the real UI.
  await ev(() => {
    const row = [...document.querySelectorAll('#panels .row')].find((r) => r.querySelector('label')?.textContent === 'Exposure');
    const n = row.querySelector('input[type=number]');
    n.value = '1';
    n.dispatchEvent(new Event('change'));
  });
  await win.waitForTimeout(700);
  const sLight = await stats();
  check(sLight.l > base.l + 15, 'Exposure +1 brightens the composite (' + base.l.toFixed(1) + ' -> ' + sLight.l.toFixed(1) + ')');
  await shot('adj-01-light');
  // Switch to a legacy version: Brightness/Contrast sliders appear.
  await ev(() => {
    const row = [...document.querySelectorAll('#panels .row')].find((r) => r.querySelector('label')?.textContent === 'Version');
    const s = row.querySelector('select');
    s.value = 'legacy2026';
    s.dispatchEvent(new Event('change'));
  });
  await win.waitForTimeout(500);
  const legacyLabels = await ev(() => [...document.querySelectorAll('#panels .row > label')].map((l) => l.textContent));
  check(legacyLabels.includes('Brightness') && !legacyLabels.includes('Exposure'), 'Legacy (pre-2026) shows Brightness/Contrast');
  const sLegacy = await stats();
  check(Math.abs(sLegacy.l - base.l) < 0.5, 'Legacy version at 0/0 leaves the image as it was');
  await ev(() => { const L = app.doc.active; L.data.params.version = 'latest'; L.touch(); app.doc.commit('Modify Light Layer', 'adjust'); app.emit('props-refresh'); });

  log('step Color and Vibrance + white balance eyedropper');
  await ev(() => app.commands.newAdjustmentLayer.run('colorVibrance'));
  await win.waitForTimeout(500);
  // Hide Light so the eyedropper and patch read the plain image.
  await ev(() => { const d = app.doc; d.layers.find((l) => l.data?.type === 'light').visible = false; d.invalidate(); });
  await ev(() => { const L = app.doc.active; L.data.params.temperature = 40; L.data.params.tint = 25; L.touch(); app.doc.commit('Modify Color and Vibrance Layer', 'adjust'); app.emit('props-refresh'); });
  await win.waitForTimeout(500);
  const sWarm = await stats();
  check(sWarm.pr > sWarm.pb + 8, 'Temperature + warms the grey patch');
  await win.waitForTimeout(300);
  const btn = await win.$('#panels button[title^="Click a neutral grey"]');
  check(!!btn, 'Color and Vibrance has a White Balance eyedropper');
  if (btn) {
    await btn.click();
    const p = await ev(() => { const v = app.doc.view, r = document.querySelector('#viewport').getBoundingClientRect(); return { x: r.left + (70 - v.cx) * v.zoom + r.width / 2, y: r.top + (70 - v.cy) * v.zoom + r.height / 2 }; });
    await win.mouse.click(p.x, p.y);
    await win.waitForTimeout(800);
    const wb = await ev(() => ({ t: app.doc.active.data.params.temperature, n: app.doc.active.data.params.tint, tool: app.tool }));
    log('eyedropper', JSON.stringify(wb));
    check(Math.abs(wb.t) <= 2 && Math.abs(wb.n) <= 2, 'clicking a neutral grey sets Temperature and Tint back to neutral');
    const sWb = await stats();
    check(Math.abs(sWb.pr - sWb.pb) < 3, 'grey patch is neutral after the eyedropper');
  }
  await ev(() => { const L = app.doc.active; L.data.params.vibrance = 50; L.data.params.temperature = 15; L.touch(); app.doc.commit('Modify Color and Vibrance Layer', 'adjust'); });

  log('step Clarity and Dehaze');
  await ev(() => app.commands.newAdjustmentLayer.run('clarityDehaze'));
  await win.waitForTimeout(500);
  const cdLabels = await ev(() => [...document.querySelectorAll('#panels .row > label')].map((l) => l.textContent));
  check(cdLabels.includes('Clarity') && cdLabels.includes('Dehaze'), 'Properties shows Clarity and Dehaze');
  const before = await stats();
  await ev(() => { const L = app.doc.active; L.data.params.dehaze = 60; L.data.params.clarity = 40; L.touch(); app.doc.commit('Modify Clarity and Dehaze Layer', 'adjust'); });
  await win.waitForTimeout(500);
  const sCd = await stats();
  check(Math.abs(sCd.l - before.l) > 1, 'Dehaze changes the composite');

  log('step Grain');
  await ev(() => app.commands.newAdjustmentLayer.run('grain'));
  await win.waitForTimeout(500);
  const gLabels = await ev(() => [...document.querySelectorAll('#panels .row > label')].map((l) => l.textContent));
  check(['Amount', 'Size', 'Roughness'].every((n) => gLabels.includes(n)), 'Properties shows Amount, Size, Roughness');
  const pre = await stats();
  await ev(() => { const L = app.doc.active; L.data.params.amount = 70; L.touch(); app.doc.commit('Modify Grain Layer', 'adjust'); });
  await win.waitForTimeout(500);
  const sG = await stats();
  check(sG.pdev > pre.pdev + 1, 'Grain adds texture to the flat patch');
  await shot('adj-02-all');

  log('step undo');
  await ev(() => app.commands.undo.run());
  await win.waitForTimeout(400);
  const amt = await ev(() => app.doc.active?.data?.params?.amount);
  check(amt === 0, 'Undo restores Grain Amount');
  await ev(() => app.commands.redo.run());
  await win.waitForTimeout(400);

  log('step mask on the new layer');
  const masked = await ev(() => {
    const d = app.doc, L = d.active;
    if (!L.mask) app.commands.addMask?.run?.();
    return !!L.mask;
  });
  check(masked, 'the new adjustment layer has a layer mask');

  log('step PSD round trip');
  const rt = await ev(async () => {
    const { savePsdBytes, openBytes } = await import('./js/doc/io.js');
    const d = app.doc;
    d.layers.find((l) => l.data?.type === 'light').visible = true;
    d.invalidate();
    const bytes = savePsdBytes(d);
    const d2 = await openBytes(bytes, 'adj-rt.psd');
    const P = window.agPsd.readPsd(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), { skipLayerImageData: true, skipThumbnail: true, skipCompositeImageData: true });
    const pick = (doc) => doc.all().filter((l) => l.kind === 'adjustment').map((l) => ({ name: l.name, type: l.data.type, params: l.data.params, mask: !!l.mask }));
    const a = d.render(true).getContext('2d').getImageData(0, 0, d.width, d.height).data;
    const b = d2.render(true).getContext('2d').getImageData(0, 0, d2.width, d2.height).data;
    let diff = 0;
    for (let i = 0; i < a.length; i++) diff = Math.max(diff, Math.abs(a[i] - b[i]));
    return { orig: pick(d), back: pick(d2), diff, psdTypes: P.children.filter((c) => c.adjustment).map((c) => c.adjustment.type), xmp: !!P.imageResources?.xmpMetadata };
  });
  log(JSON.stringify({ back: rt.back.map((l) => l.type), psdTypes: rt.psdTypes, diff: rt.diff }));
  check(rt.back.length === rt.orig.length && rt.back.every((l, i) => l.type === rt.orig[i].type && JSON.stringify(l.params) === JSON.stringify(rt.orig[i].params)), 'PSD round trip keeps every new adjustment layer and its settings');
  check(rt.back.some((l) => l.mask), 'PSD round trip keeps the adjustment mask');
  check(rt.diff <= 2, 'reopened PSD renders the same (max diff ' + rt.diff + ')');
  check(rt.psdTypes.includes('curves') && rt.psdTypes.includes('brightness/contrast') && rt.xmp, 'other apps see Curves / Brightness/Contrast fallbacks, Strata data is in XMP');
};
