module.exports = async (win, OUT, errs) => {
  const check = require('./lib.cjs').checker(errs, 'flow3');
  const ev = (f, ...a) => win.evaluate(f, ...a);
  await win.click('text=Web Large'); await win.waitForTimeout(500);
  await ev(async () => { const { rectSel } = await import('./js/doc/selection.js'); const d = app.doc; d.setSelection(rectSel(d, { x: 400, y: 250, w: 160, h: 120 })); });
  await ev(() => app.commands.generativeFill.run(''));
  await win.waitForTimeout(800);
  const st = await ev(() => ({ sel: !!app.doc.selection, qm: app.doc.quickMask, tool: app.tool, tr: !!app.transform, top: app.doc.active && app.doc.active.name }));
  console.log(JSON.stringify(st));
  check(!st.sel && !st.qm && !st.tr, 'Generative Fill leaves no selection, Quick Mask or transform behind');
  check(st.top === 'Generative Layer', 'Generative Layer is active');
  await win.screenshot({ path: OUT + '/20.png' });
};
