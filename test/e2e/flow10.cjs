module.exports = async (win, OUT, errs) => {
  const check = require('./lib.cjs').checker(errs, 'flow10');
  const ev = (f, ...a) => win.evaluate(f, ...a);
  await win.click('text=Web Large'); await win.waitForTimeout(400);
  await ev(() => { const g = app.doc.layers[0].canvas.getContext('2d'); const gr = g.createLinearGradient(0,0,1920,1080); gr.addColorStop(0,'#c96'); gr.addColorStop(1,'#346'); g.fillStyle = gr; g.fillRect(0,0,1920,1080); app.doc.layers[0].touch(true); });
  ev(() => app.commands.cameraRaw.run()); await win.waitForTimeout(2500);
  await win.screenshot({ path: OUT + '/80-raw.png' });
  await win.keyboard.press('Enter'); await win.waitForTimeout(4000);
  const h1 = await ev(() => app.doc.history[app.doc.hIndex].name);
  console.log('raw pixel ->', h1);
  check(h1 === 'Camera Raw Filter', 'Camera Raw Filter applies to a pixel layer');
  await ev(() => { app.commands.layerViaCopy.run(); app.commands.convertToSmart.run(); });
  ev(() => app.commands.cameraRaw.run()); await win.waitForTimeout(2500);
  await win.keyboard.press('Enter'); await win.waitForTimeout(4000);
  const h2 = await ev(() => app.doc.history[app.doc.hIndex].name);
  const sf = await ev(() => (app.doc.active.smartFilters || []).map(f => f.type + ':' + !!f.params));
  console.log('raw smart ->', h2, JSON.stringify(sf));
  check(h2 === 'Camera Raw Filter' && sf.includes('cameraRaw:true'), 'Camera Raw Filter is added as a Smart Filter on a smart object');
};
