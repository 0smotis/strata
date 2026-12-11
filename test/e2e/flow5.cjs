// AI runtimes load, and Select Subject either works (with STRATA_E2E_NETWORK=1 and a model download)
// or fails with the friendly offline message (the default, with model hosts blocked).
const { NETWORK, checker } = require('./lib.cjs');

module.exports = async (win, OUT, errs) => {
  const check = checker(errs, 'flow5');
  const r = await win.evaluate(async () => {
    const T = await import('./vendor/transformers/transformers.min.js');
    const ort = await import('./vendor/ort/ort.all.min.mjs');
    return { tf: typeof T.AutoModel, raw: typeof T.RawImage, ort: typeof ort.InferenceSession, coi: self.crossOriginIsolated, gpu: !!navigator.gpu };
  });
  console.log(JSON.stringify(r));
  check(r.tf === 'function' && r.raw === 'function' && r.ort === 'function', 'Transformers.js and ONNX Runtime Web load from src/vendor');
  check(r.coi === true, 'window is cross-origin isolated (needed for threaded WASM)');
  await win.click('text=Web Large'); await win.waitForTimeout(400);
  const res = await win.evaluate(() => app.commands.selectSubject.run().then(() => ({ ok: true }), (e) => ({ ok: false, msg: e.message })));
  await win.waitForTimeout(1500);
  const toasts = await win.evaluate(() => [...document.querySelectorAll('.toast')].map(t => t.textContent).join(' | '));
  console.log(JSON.stringify(res), toasts);
  if (NETWORK) {
    check(res.ok && (await win.evaluate(() => !!app.doc.selection)), 'Select Subject makes a selection');
  } else {
    check(!res.ok && /Could not download the AI model/.test(res.msg), 'offline Select Subject fails with the friendly download message');
  }
};
