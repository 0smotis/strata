// P1.18: Layer Cleanup (broom button), layer sizes in the Layers panel, renaming Smart Objects.
module.exports = async (win, OUT, errs) => {
  const check = require('./lib.cjs').checker(errs, 'layercleanup');
  const ev = (f, ...a) => win.evaluate(f, ...a);
  await win.click('text=Web Large');
  await win.waitForTimeout(400);

  // A messy document: two empty layers, an empty group, an empty type layer, a red square,
  // a solid colour fill layer, and one layer the user named.
  await ev(() => {
    const d = app.doc;
    app.commands.newLayer.run();
    app.commands.newLayer.run();
    app.commands.newGroup.run();
    app.commands.newLayer.run();
    const sq = d.active;
    const g = sq.canvas.getContext('2d');
    g.fillStyle = '#d81e1e';
    g.fillRect(300, 200, 400, 300);
    sq.touch(true);
    app.commands.newLayer.run();
    const named = d.active;
    named.name = 'Sky';
    const g2 = named.canvas.getContext('2d');
    g2.fillStyle = '#2050e0';
    g2.fillRect(0, 0, 50, 50);
    named.touch(true);
    const T = new (d.layers[0].constructor)('text', { name: 'Layer 9', data: { text: '   ', font: 'Arial', size: 40, color: '#000' } });
    d.addLayer(T);
    d.commit('Setup', 'layers');
  });
  const before = await ev(() => app.doc.all().map(l => l.name));
  console.log('before', JSON.stringify(before));
  check(before.length === 7, 'setup made 7 layers including the Background');

  // The broom button opens the dialog.
  check(await ev(() => !!document.querySelector('.lyr-cleanup')), 'Layers panel has the Layer Cleanup button');
  await win.click('.lyr-cleanup');
  await win.waitForTimeout(300);
  check(await ev(() => document.querySelector('.modal .title, .modal')?.textContent.includes('Layer Cleanup')), 'Layer Cleanup dialog opens');
  check(await ev(() => document.querySelectorAll('.layer-cleanup input[type=radio]').length === 2), 'dialog offers entire document or selected layers');
  await win.screenshot({ path: OUT + '/lc-dialog.png' });
  await win.click('.modal button.btn.primary');
  await win.waitForTimeout(500);

  const after = await ev(() => app.doc.all().map(l => l.name));
  console.log('after', JSON.stringify(after));
  check(after.length === 3, 'empty pixel layers, the empty group and the blank type layer are deleted');
  check(after.includes('Background'), 'Background is kept');
  check(after.includes('Red Shape'), 'the red square is renamed Red Shape');
  check(after.includes('Sky'), 'a name the user typed is kept');
  check(await ev(() => app.doc.history[app.doc.hIndex].name) === 'Layer Cleanup', 'history state is Layer Cleanup');
  await win.screenshot({ path: OUT + '/lc-after.png' });

  await ev(() => app.commands.undo.run());
  await win.waitForTimeout(200);
  check(await ev(() => app.doc.all().length) === 7, 'one undo brings every layer back');
  await ev(() => app.commands.redo.run());

  // Rename every layer (not only default names) on the selected layer only.
  const renameAll = await ev(() => {
    const d = app.doc;
    const sky = d.all().find(l => l.name === 'Sky');
    d.setActive(sky.id);
    return app.commands.layerCleanupRun.run({ scope: 'selected', deleteEmpty: true, rename: true, defaultOnly: false });
  });
  check(renameAll.renamed.length === 1 && renameAll.renamed[0].to === 'Blue Shape', 'selected-only scope with all names renames just that layer');

  // Nothing to do: no history state is added.
  const hBefore = await ev(() => app.doc.history.length);
  await ev(() => app.commands.layerCleanupRun.run({ scope: 'document', deleteEmpty: true, rename: true, defaultOnly: true }));
  check(await ev(() => app.doc.history.length) === hBefore, 'a cleanup that changes nothing adds no history state');

  // Layer size readout, switched on from the panel menu option.
  check(await ev(() => document.querySelectorAll('.lyr-size').length) === 0, 'layer sizes are hidden by default');
  await ev(async () => {
    const body = [...document.querySelectorAll('.lyr-list')][0].parentElement;
    const item = body._menu().find(i => i && i.label === 'Show Layer Size');
    await item.run();
  });
  await win.waitForTimeout(300);
  const sizes = await ev(() => [...document.querySelectorAll('.lyr-size')].map(e => e.textContent));
  console.log('sizes', JSON.stringify(sizes));
  check(sizes.length === 3 && sizes.every(s => /\d (bytes|KB|MB|GB)$/.test(s)), 'each layer shows its size');
  check(sizes.includes('7.9 MB'), 'a 1920×1080 layer shows 7.9 MB');
  check(await ev(() => app.settings.layersShowSize === true), 'the option is saved in settings');
  await win.screenshot({ path: OUT + '/lc-sizes.png' });

  // Smart Object rename: from the panel, from the contents tab, and undo.
  await ev(() => {
    const d = app.doc;
    d.setActive(d.all().find(l => l.name === 'Red Shape').id);
    app.commands.convertToSmart.run();
  });
  const smartId = await ev(() => app.doc.active.id);
  check(await ev(() => app.doc.active.kind === 'smart'), 'converted to a Smart Object');
  const smartSize = await ev(() => document.querySelector('.lyr.act .lyr-size')?.textContent);
  check(/MB|KB/.test(smartSize || ''), 'a Smart Object shows a size that counts its contents (' + smartSize + ')');

  // Double-click the name in the Layers panel and type a new one.
  await win.waitForTimeout(400);
  // dispatch the dblclick on the element itself: a real first click re-renders the row
  await ev(() => document.querySelector('.lyr.act .nm').dispatchEvent(new MouseEvent('dblclick', { bubbles: true })));
  await win.waitForTimeout(150);
  console.log('rename input', await ev(() => !!document.querySelector('.lyr.act .nm input') + ' ' + document.activeElement?.tagName));
  await win.keyboard.press('Control+A');
  await win.keyboard.type('Logo');
  await win.keyboard.press('Enter');
  await win.waitForTimeout(200);
  let s = await ev((id) => { const L = app.doc.find(id); return { name: L.name, smart: L.smart.name }; }, smartId);
  check(s.name === 'Logo' && s.smart === 'Logo', 'renaming the layer in the panel renames the Smart Object contents');

  await ev(() => app.commands.editContents.run());
  await win.waitForTimeout(300);
  check(await ev(() => app.doc.name) === 'Logo.psb', 'contents tab is named Logo.psb');
  const tab = await ev(() => [...document.querySelectorAll('#tabs .tab')].map(t => t.textContent));
  check(tab.some(t => t.startsWith('Logo.psb')), 'the tab shows the Smart Object name');

  // Rename from the contents tab's right-click menu.
  await win.click('#tabs .tab.on', { button: 'right' });
  await win.waitForTimeout(150);
  await win.click('.menu .it >> text=Rename Smart Object…');
  await win.waitForTimeout(200);
  await win.fill('.modal input[type=text]', 'Badge');
  await win.click('.modal button.btn.primary');
  await win.waitForTimeout(300);
  check(await ev(() => app.doc.name) === 'Badge.psb', 'renaming from the contents tab renames the tab');
  s = await ev((id) => { const p = app.docs[0]; const L = p.find(id); return { name: L.name, smart: L.smart.name, h: p.history[p.hIndex].name }; }, smartId);
  check(s.name === 'Badge' && s.smart === 'Badge', 'renaming from the contents tab renames the layer in the parent document');
  check(s.h === 'Rename Layer', 'the parent records Rename Layer');

  await ev(() => app.docs[0].undo());
  await win.waitForTimeout(200);
  s = await ev((id) => { const p = app.docs[0]; const L = p.find(id); return { name: L.name, smart: L.smart.name, tab: L.smart.doc.name }; }, smartId);
  console.log('after undo', JSON.stringify(s));
  check(s.name === 'Logo' && s.smart === 'Logo' && s.tab === 'Logo.psb', 'undo in the parent restores the old name on the layer and the tab');
  await win.screenshot({ path: OUT + '/lc-smart.png' });
};
