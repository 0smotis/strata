// Layer styles (P1.1): the Layer Style dialog, every effect, Blending Options
// (Blend If, knockout, channels), Global Light, style presets, the Contour
// Editor, layer style commands and the PSD round trip.
module.exports = async (win, OUT, errs) => {
  const check = require('./lib.cjs').checker(errs, 'layerstyles');
  const ev = (f, a) => win.evaluate(f, a);
  const shot = (n) => win.screenshot({ path: OUT + '/ls-' + n + '.png' });
  const wait = (ms) => win.waitForTimeout(ms);

  // a white Background with a red disc on its own layer
  await ev(async () => {
    const { newDocument } = await import('./js/doc/document.js');
    const { addDoc } = await import('./js/commands/index.js');
    const d = newDocument({ width: 400, height: 300, name: 'styles.psd' });
    const g0 = d.layers[0].canvas.getContext('2d');
    g0.fillStyle = '#ffffff'; g0.fillRect(0, 0, 400, 300);
    d.layers[0].touch(true);
    const L = d.newPixelLayer('Disc');
    const g = L.canvas.getContext('2d');
    g.fillStyle = '#c83232'; g.beginPath(); g.arc(200, 150, 60, 0, Math.PI * 2); g.fill();
    d.addLayer(L);
    d.history = []; d.hIndex = -1; d.commit('Open');
    addDoc(d);
    window.__px = (x, y) => Array.from(app.doc.render(true).getContext('2d').getImageData(x, y, 1, 1).data);
    window.__sig = () => { const c = app.doc.render(true), d2 = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let h = 0; for (let i = 0; i < d2.length; i += 7) h = (h * 31 + d2[i]) >>> 0; return h; };
  });
  await wait(500);
  const sig0 = await ev(() => window.__sig());

  // ---- the dialog: every effect pane, enabling each changes the canvas
  ev(() => app.commands.layerStyle.run('bevel'));
  await wait(800);
  check(await win.$('.fx-dialog') !== null, 'Layer Style dialog opens');
  const items = await ev(() => [...document.querySelectorAll('.fx-item')].map((e) => e.dataset.fx));
  check(['styles', 'blending', 'bevel:0', 'bevelContour:0', 'bevelTexture:0', 'stroke:0', 'innerShadow:0', 'innerGlow:0', 'satin:0', 'colorOverlay:0', 'gradientOverlay:0', 'patternOverlay:0', 'outerGlow:0', 'dropShadow:0'].every((k) => items.includes(k)), 'effect list has Styles, Blending Options and every effect in Photoshop order');
  await shot('bevel');
  check((await ev(() => window.__sig())) !== sig0, 'opening on Bevel & Emboss switches it on with live preview');
  let prev = await ev(() => window.__sig());
  for (const k of ['stroke', 'innerShadow', 'innerGlow', 'satin', 'gradientOverlay', 'patternOverlay', 'outerGlow', 'dropShadow', 'colorOverlay']) {
    await win.click(`.fx-item[data-fx="${k}:0"]`);
    await wait(250);
    const title = await ev(() => document.querySelector('.fx-title')?.textContent);
    const now = await ev(() => window.__sig());
    const enabled = await ev((k) => app.doc.active.effects[k][0] ? app.doc.active.effects[k][0].enabled : app.doc.active.effects[k].enabled, k);
    // a screen-mode glow in light yellow is invisible over white, so only its switch is checked
    check(enabled && (k === 'outerGlow' || now !== prev), `clicking ${title} enables it` + (k === 'outerGlow' ? '' : ' and the canvas changes'));
    prev = now;
    if (k === 'satin' || k === 'patternOverlay' || k === 'stroke') await shot(k);
  }
  await win.click('.fx-item[data-fx="bevelContour:0"]'); await wait(200); await shot('contour');
  await win.click('.fx-item[data-fx="bevelTexture:0"]'); await wait(200); await shot('texture');
  await win.click('.fx-item[data-fx="blending"]'); await wait(200); await shot('blending');
  check(await ev(() => document.querySelectorAll('.fx-blendif').length === 2), 'Blending Options show This Layer and Underlying Layer sliders');
  await win.click('.fx-item[data-fx="styles"]'); await wait(400); await shot('styles');
  const nStyles = await ev(() => document.querySelectorAll('.fx-stylecell').length);
  check(nStyles >= 10, 'Styles pane lists the presets (' + nStyles + ')');
  // stack a second drop shadow with the + button
  await win.click('.fx-item[data-fx="dropShadow:0"] .fx-plus'); await wait(200);
  check(await ev(() => document.querySelectorAll('.fx-item[data-fx^="dropShadow"]').length === 2), 'the + button adds a second Drop Shadow');
  await win.click('.modal .mf .btn.primary'); await wait(400);
  const after = await ev(() => { const d = app.doc, L = d.active; return { hist: d.history[d.hIndex].name, kinds: Object.keys(L.effects).filter((k) => (Array.isArray(L.effects[k]) ? L.effects[k] : [L.effects[k]]).some((e) => e && e.enabled)), shadows: L.effects.dropShadow.length }; });
  check(after.hist === 'Layer Style', 'OK records the "Layer Style" history state');
  check(after.kinds.length === 10 && after.shadows === 2, 'all ten effects are on and two drop shadows are kept (' + after.kinds.join(',') + ')');
  await shot('all-effects');

  // ---- undo / redo / cancel
  await ev(() => app.commands.undo.run()); await wait(200);
  check(await ev(() => app.doc.active.effects === null && window.__sig()) === sig0, 'Undo removes the style');
  await ev(() => app.commands.redo.run()); await wait(200);
  check(await ev(() => !!app.doc.active.effects), 'Redo brings it back');
  const beforeCancel = await ev(() => JSON.stringify(app.doc.active.effects));
  ev(() => app.commands.layerStyle.run('satin'));
  await wait(500);
  await win.click('.fx-item[data-fx="satin:0"] input[type=checkbox]'); await wait(150);
  await win.keyboard.press('Escape'); await wait(300);
  check(await ev(() => JSON.stringify(app.doc.active.effects)) === beforeCancel, 'Cancel restores the style as it was');

  // ---- individual effects, by pixels
  await ev(async () => {
    const { defaultEffects } = await import('./js/engine/fx.js');
    const L = app.doc.active;
    window.__setFx = (patch) => { const fx = defaultEffects(); patch(fx); L.effects = fx; L.touch(); app.doc.invalidate(); };
  });
  const px = (x, y) => ev(([x, y]) => window.__px(x, y), [x, y]);
  await ev(() => window.__setFx((fx) => { Object.assign(fx.dropShadow[0], { enabled: true, useGlobalLight: false, angle: 90, distance: 20, size: 4, opacity: 100 }); }));
  const below = await px(200, 150 + 70), above = await px(200, 150 - 70);
  check(below[0] < 120 && above[0] > 240, 'Drop Shadow at 90° darkens below the disc, not above (' + below[0] + ', ' + above[0] + ')');
  await ev(() => window.__setFx((fx) => { Object.assign(fx.bevel, { enabled: true, size: 12, useGlobalLight: false, angle: 90, altitude: 30 }); }));
  const top = await px(200, 150 - 55), bottom = await px(200, 150 + 55), mid = await px(200, 150);
  check(top[1] > mid[1] + 20 && bottom[1] < mid[1] + 5 && bottom[0] < mid[0] - 20, 'Bevel & Emboss lights the top edge and shades the bottom (' + top + ' | ' + mid + ' | ' + bottom + ')');
  await ev(() => window.__setFx((fx) => { Object.assign(fx.innerGlow, { enabled: true, size: 10, color: '#00ff00', blend: 'normal', opacity: 100 }); }));
  const edge = await px(200 + 58, 150), centre = await px(200, 150);
  check(edge[1] > 120 && centre[1] < 80, 'Inner Glow colours the inside edge only (' + edge + ' | ' + centre + ')');
  await ev(() => window.__setFx((fx) => { Object.assign(fx.patternOverlay, { enabled: true, pattern: { id: 'strata-checker', name: 'Checker' } }); }));
  const a1 = await px(196, 150), a2 = await px(204, 150);
  check(a1.join() !== a2.join(), 'Pattern Overlay tiles a pattern inside the disc');
  await ev(() => window.__setFx((fx) => { Object.assign(fx.stroke[0], { enabled: true, size: 6, color: '#0000ff', position: 'outside' }); Object.assign(fx.stroke.length < 2 ? (fx.stroke.push({ ...fx.stroke[0] }), fx.stroke[1]) : fx.stroke[1], { enabled: true, size: 14, color: '#00ff00' }); }));
  const s1 = await px(200 + 63, 150), s2 = await px(200 + 70, 150);
  check(s1[2] > 200 && s2[1] > 200, 'two strokes stack: the top one is drawn above the wider one beneath (' + s1 + ' | ' + s2 + ')');

  // ---- Blending Options
  await ev(() => { const L = app.doc.active; L.effects = null; L.touch(); });
  await ev(async () => { const { normalizeBlendOpts } = await import('./js/engine/fx.js'); const L = app.doc.active; const bo = normalizeBlendOpts(null); bo.blendIf.gray.src = [120, 120, 255, 255]; L.blendOpts = bo; L.touch(); app.doc.invalidate(); });
  check((await px(200, 150)).slice(0, 3).join() === '255,255,255', 'Blend If This Layer hides the dark red disc');
  await ev(async () => { const { normalizeBlendOpts } = await import('./js/engine/fx.js'); const L = app.doc.active; const bo = normalizeBlendOpts(null); bo.channels.r = false; L.blendOpts = bo; L.touch(); app.doc.invalidate(); });
  const ch = await px(200, 150);
  check(ch[0] === 255 && ch[1] < 80, 'turning off the R channel keeps the red from beneath (' + ch + ')');
  // knockout: a blue layer between Background and the disc; the disc at Fill 0 with Deep knockout shows the Background
  await ev(() => {
    const d = app.doc, disc = d.active;
    const blue = d.newPixelLayer('Blue'); const g = blue.canvas.getContext('2d'); g.fillStyle = '#2040ff'; g.fillRect(0, 0, 400, 300);
    d.layers.splice(1, 0, blue);
    disc.blendOpts = { ...disc.blendOpts, channels: { r: true, g: true, b: true }, knockout: 'deep' }; disc.fillOpacity = 0; disc.touch(); d.invalidate();
  });
  check((await px(200, 150)).slice(0, 3).join() === '255,255,255' && (await px(20, 20))[2] > 200, 'Deep knockout punches through to the Background');
  await ev(() => { const d = app.doc, disc = d.active; disc.blendOpts = null; disc.fillOpacity = 1; d.layers.splice(1, 1); disc.touch(); d.commit('reset'); });

  // ---- Global Light
  ev(() => app.commands.globalLight.run());
  await wait(500);
  await shot('global-light');
  await win.fill('.modal input[type=number]', '45');
  await wait(150);
  await win.click('.modal .mf .btn.primary'); await wait(300);
  check(await ev(() => app.doc.globalLight.angle === 45 && app.doc.history[app.doc.hIndex].name === 'Global Light'), 'Global Light dialog sets the document light and records history');

  // ---- style presets and the contour editor through the dialog
  ev(() => app.commands.layerStyle.run('styles'));
  await wait(600);
  await win.click('.fx-stylecell[data-style="Glossy Button"]'); await wait(300);
  await win.click('.fx-item[data-fx="bevel:0"]'); await wait(200);
  await win.click('.fx-thumb'); await wait(400);
  check(await ev(() => !![...document.querySelectorAll('.modal .mh')].find((h) => h.textContent.includes('Contour Editor'))), 'clicking a contour opens the Contour Editor');
  await shot('contour-editor');
  await ev(() => { const c = [...document.querySelectorAll('.modal select')].pop(); c.value = 'Cone'; c.dispatchEvent(new Event('change')); });
  await ev(() => [...document.querySelectorAll('.modal .mf .btn.primary')].pop().click()); await wait(200);
  await win.click('.modal .mf .btn.primary'); await wait(300);
  const preset = await ev(() => { const fx = app.doc.active.effects; return { bevel: fx.bevel.enabled, grad: fx.gradientOverlay[0].enabled, gloss: fx.bevel.gloss.name }; });
  check(preset.bevel && preset.grad && preset.gloss === 'Cone', 'a style preset applies and the edited gloss contour is kept (' + JSON.stringify(preset) + ')');

  // ---- commands
  await ev(() => app.commands.scaleEffects.run(200));
  check(await ev(() => app.doc.active.effects.bevel.size === 24 && app.doc.history[app.doc.hIndex].name === 'Scale Effects'), 'Scale Effects doubles the bevel size');
  await ev(() => app.commands.hideAllEffects.run());
  check(await ev(() => app.doc.active.effects.hidden === true), 'Hide All Effects');
  await ev(() => app.commands.showAllEffects.run());
  await ev(() => { app.commands.copyStyle.run(); const d = app.doc; d.setActive(d.layers[0].id); });
  const bgPaste = await ev(() => app.commands.pasteStyle.run() || app.doc.layers[0].effects);
  check(!bgPaste, 'Paste Layer Style skips the locked Background');
  await ev(() => { const d = app.doc; const L = d.newPixelLayer('Copy target'); L.canvas.getContext('2d').fillRect(10, 10, 40, 40); d.addLayer(L); app.commands.pasteStyle.run(); });
  check(await ev(() => !!app.doc.active.effects?.bevel?.enabled), 'Copy and Paste Layer Style');
  check(await ev(() => document.querySelectorAll('.lyr-fx').length > 3), 'Layers panel lists the effects under the layer');

  // ---- PSD round trip
  const rt = await ev(async () => {
    const { savePsdBytes, openBytes } = await import('./js/doc/io.js');
    const { normalizeBlendOpts } = await import('./js/engine/fx.js');
    const d = app.doc, L = d.find(d.layers[1].id);
    const bo = normalizeBlendOpts(null); bo.blendIf.gray.dst = [0, 0, 200, 240]; bo.knockout = 'shallow'; bo.interiorAsGroup = true; bo.channels.b = false;
    L.blendOpts = bo;
    Object.assign(L.effects.satin, { enabled: true, angle: 33, distance: 7 });
    Object.assign(L.effects.innerGlow, { enabled: true, source: 'center', technique: 'precise', size: 9 });
    Object.assign(L.effects.outerGlow, { enabled: true, fill: 'gradient' });
    L.effects.stroke[0] = { ...L.effects.stroke[0], enabled: true, fill: 'gradient', size: 5 };
    Object.assign(L.effects.patternOverlay, { enabled: true, pattern: { id: 'strata-bricks', name: 'Bricks' }, scale: 150 });
    L.touch();
    const a = d.render(true).getContext('2d').getImageData(0, 0, 400, 300).data.slice();
    const bytes = savePsdBytes(d);
    const d2 = await openBytes(bytes, 'rt.psd');
    const L2 = d2.layers[1];
    const b = d2.render(true).getContext('2d').getImageData(0, 0, 400, 300).data;
    let diff = 0; for (let i = 0; i < a.length; i++) diff = Math.max(diff, Math.abs(a[i] - b[i]));
    let mean = 0; for (let i = 0; i < a.length; i++) mean += Math.abs(a[i] - b[i]); mean /= a.length;
    const on = (fx) => Object.keys(fx).filter((k) => (Array.isArray(fx[k]) ? fx[k] : [fx[k]]).some((e) => e && e.enabled)).sort().join(',');
    return {
      kinds1: on(L.effects), kinds2: L2.effects ? on(L2.effects) : '', light: d2.globalLight, bo: L2.blendOpts,
      bevel: L2.effects?.bevel && { style: L2.effects.bevel.style, size: L2.effects.bevel.size, depth: L2.effects.bevel.depth, gloss: L2.effects.bevel.gloss.name, corners: L2.effects.bevel.gloss.corners },
      satin: L2.effects?.satin && { angle: L2.effects.satin.angle, distance: L2.effects.satin.distance }, ig: L2.effects?.innerGlow && { source: L2.effects.innerGlow.source, technique: L2.effects.innerGlow.technique },
      pat: L2.effects?.patternOverlay?.pattern?.id, strokeFill: L2.effects?.stroke?.[0]?.fill, ogFill: L2.effects?.outerGlow?.fill, mean, diff,
    };
  });
  console.log('round trip', JSON.stringify(rt));
  check(rt.kinds2 === rt.kinds1, 'PSD round trip keeps every enabled effect (' + rt.kinds2 + ')');
  check(rt.light.angle === 45 && rt.light.altitude === 30, 'PSD round trip keeps Global Light');
  check(rt.bevel && rt.bevel.size === 24 && rt.bevel.gloss === 'Cone' && rt.bevel.corners?.includes(1), 'PSD round trip keeps Bevel & Emboss settings and the gloss contour');
  check(rt.satin && rt.satin.angle === 33 && rt.satin.distance === 7 && rt.ig.source === 'center' && rt.ig.technique === 'precise', 'PSD round trip keeps Satin and Inner Glow settings');
  check(rt.pat === 'strata-bricks' && rt.strokeFill === 'gradient' && rt.ogFill === 'gradient', 'PSD round trip keeps patterns, gradient strokes and gradient glows');
  check(rt.bo && rt.bo.blendIf.gray.dst.join() === '0,0,200,240' && rt.bo.knockout === 'shallow' && rt.bo.interiorAsGroup && rt.bo.channels.b === false, 'PSD round trip keeps Blend If, knockout, interior blending and channels');
  check(rt.mean < 1.5, 'the reopened file renders the same (mean difference ' + rt.mean.toFixed(3) + ', max ' + rt.diff + ')');
  await shot('final');
};
