// P1.16 Quick Compare: View › Quick Compare shows the document as opened beside the current
// edit, in Left/Right Split, Top/Bottom Split and Single View, and changes nothing.
module.exports = async (win, OUT, errs) => {
  const check = require('./lib.cjs').checker(errs, 'quickcompare');
  const ev = (f, ...a) => win.evaluate(f, ...a);
  const wait = (ms) => win.waitForTimeout(ms);

  await win.click('text=Web Large');
  await wait(800);
  // Edit: fill the white background red, as one undoable step.
  await ev(() => {
    const L = app.doc.layers[0];
    const g = L.canvas.getContext('2d');
    g.fillStyle = '#ff0000';
    g.fillRect(0, 0, L.canvas.width, L.canvas.height);
    L.touch(true);
    app.doc.invalidate();
    app.doc.commit('Fill', 'fill');
  });
  await ev(() => app.commands.fitOnScreen.run());
  await wait(300);

  const vb = await (await win.$('#viewport')).boundingBox();
  // Colour of the #view canvas at a point given as fractions of the viewport.
  const px = (fx, fy) => ev(([fx, fy]) => {
    const c = document.querySelector('#view');
    const g = c.getContext('2d');
    const d = g.getImageData(Math.round(c.width * fx), Math.round(c.height * fy), 1, 1).data;
    return [d[0], d[1], d[2]];
  }, [fx, fy]);
  const isWhite = (p) => p[0] > 230 && p[1] > 230 && p[2] > 230;
  const isRed = (p) => p[0] > 200 && p[1] < 40 && p[2] < 40;
  const before = await ev(() => ({ len: app.doc.history.length, idx: app.doc.hIndex, dirty: app.doc.dirty, layers: app.doc.all().length }));

  // Open it from the View menu.
  await win.click('#menubar .mi:text-is("View")');
  await wait(200);
  await win.click('text=Quick Compare');
  await wait(400);
  await win.screenshot({ path: OUT + '/qc-1-lr.png' });
  const bar = await ev(() => ({ visible: !document.querySelector('#qcbar').classList.contains('hidden'), on: document.querySelector('#qcbar .btn.on')?.dataset.mode }));
  check(bar.visible && bar.on === 'lr', 'View › Quick Compare opens in Left/Right Split with its bar');
  const l1 = await px(0.4, 0.5);
  const r1 = await px(0.6, 0.5);
  check(isWhite(l1) && isRed(r1), 'Left/Right Split: original on the left, current edit on the right (' + l1 + ' / ' + r1 + ')');

  // Drag the divider from the middle to 80% of the width.
  await win.mouse.move(vb.x + vb.width * 0.5, vb.y + vb.height * 0.5);
  await win.mouse.down();
  await win.mouse.move(vb.x + vb.width * 0.8, vb.y + vb.height * 0.5, { steps: 6 });
  await win.mouse.up();
  await wait(200);
  const l2 = await px(0.7, 0.5);
  const r2 = await px(0.85, 0.5);
  check(isWhite(l2) && isRed(r2), 'dragging the divider moves the split (' + l2 + ' / ' + r2 + ')');

  // A brush stroke while comparing must not paint: Quick Compare is a view mode.
  await win.keyboard.press('b');
  await win.mouse.move(vb.x + vb.width * 0.3, vb.y + vb.height * 0.3);
  await win.mouse.down();
  await win.mouse.move(vb.x + vb.width * 0.4, vb.y + vb.height * 0.4, { steps: 5 });
  await win.mouse.up();
  await wait(200);

  // Top/Bottom Split.
  await win.click('#qcbar .btn[data-mode="tb"]');
  await wait(300);
  await win.screenshot({ path: OUT + '/qc-2-tb.png' });
  const t3 = await px(0.5, 0.4);
  const b3 = await px(0.5, 0.6);
  check(isWhite(t3) && isRed(b3), 'Top/Bottom Split: original on top, current edit below (' + t3 + ' / ' + b3 + ')');

  // Single View: original first, a click on the canvas flips to the current edit.
  await win.click('#qcbar .btn[data-mode="single"]');
  await wait(300);
  const s1 = await px(0.5, 0.5);
  check(isWhite(s1), 'Single View starts on the original (' + s1 + ')');
  await win.mouse.click(vb.x + vb.width * 0.5, vb.y + vb.height * 0.5);
  await wait(300);
  const s2 = await px(0.5, 0.5);
  const shown = await ev(() => document.querySelector('#qcbar .btn.on[data-show]')?.dataset.show);
  check(isRed(s2) && shown === 'current', 'clicking the canvas in Single View shows the current edit (' + s2 + ')');
  await win.screenshot({ path: OUT + '/qc-3-single.png' });

  // Esc leaves Quick Compare.
  await win.keyboard.press('Escape');
  await wait(300);
  const off = await ev(() => document.querySelector('#qcbar').classList.contains('hidden'));
  const p4 = await px(0.4, 0.5);
  check(off && isRed(p4), 'Esc exits Quick Compare and the canvas shows the current edit');

  const after = await ev(() => ({ len: app.doc.history.length, idx: app.doc.hIndex, dirty: app.doc.dirty, layers: app.doc.all().length }));
  check(JSON.stringify(before) === JSON.stringify(after), 'Quick Compare changed nothing in the document or its history ' + JSON.stringify(after));

  // The command toggles, and the menu shows a check mark while it is on.
  await ev(() => app.commands.quickCompare.run());
  await wait(200);
  const onAgain = await ev(() => !document.querySelector('#qcbar').classList.contains('hidden'));
  await ev(() => app.commands.quickCompare.run());
  await wait(200);
  const offAgain = await ev(() => document.querySelector('#qcbar').classList.contains('hidden'));
  check(onAgain && offAgain, 'the Quick Compare command turns the view on and off');
};
