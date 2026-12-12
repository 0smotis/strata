// E2E for P1.20 (small file and input fixes). Run: xvfb-run -a node test/e2e/smoke.cjs test/e2e/fileprefs.cjs
// Covers: Open JPEG without Background layer, New Document's "Create without Background layer",
// Edit › Customize Save Dialog File Formats and the filters Save As passes to the native dialog, and the
// Pen Input preference with its test pad (driven with synthetic pen pointer events; a real tablet and
// Windows Ink were not available).
const os = require('os');
const fs = require('fs');
const path = require('path');
const { FIXTURES, checker, shotsDir } = require('./lib.cjs');

module.exports = async (win, OUT, errs, electronApp) => {
  const check = checker(errs, 'fileprefs');
  const ev = (f, a) => win.evaluate(f, a);
  const shots = shotsDir('fileprefs');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'strata-fileprefs-'));

  // A flat JPEG written by the app itself, saved twice so it can be opened twice.
  const jpgA = path.join(tmp, 'flat-a.jpg');
  const jpgB = path.join(tmp, 'flat-b.jpg');
  await ev(async (paths) => {
    const c = document.createElement('canvas');
    c.width = 64;
    c.height = 48;
    const g = c.getContext('2d');
    g.fillStyle = '#c84';
    g.fillRect(0, 0, 64, 48);
    const blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.9));
    const bytes = new Uint8Array(await blob.arrayBuffer());
    for (const p of paths) await window.host.writeFile(p, bytes);
  }, [jpgA, jpgB]);

  const openPath = async (p) => {
    await ev((x) => app.commands.openRecent.run(x), p);
    await win.waitForTimeout(400);
    return ev(() => {
      const d = app.doc;
      const L = d.layers[0];
      return { name: d.name, layers: d.layers.length, layer: L.name, bg: !!L.locks.background, pos: !!L.locks.position, history: d.history.length, dirty: d.dirty };
    });
  };

  // 1. Default: a JPEG opens as a locked Background.
  let r = await openPath(jpgA);
  check(r.name === 'flat-a.jpg' && r.layer === 'Background' && r.bg && r.pos, 'JPEG opens as a locked Background by default');

  // 2. With the preference on: a normal Layer 0, still one clean history state.
  await ev(() => { app.settings.openWithoutBackground = true; });
  r = await openPath(jpgB);
  check(r.layer === 'Layer 0' && !r.bg && !r.pos, 'with the preference, a JPEG opens as Layer 0, unlocked');
  check(r.history === 1 && !r.dirty, 'the converted layer is the Open state, document not dirty');
  const undone = await ev(() => { app.commands.undo.run(); const L = app.doc.layers[0]; return L.name + ':' + !!L.locks.background; });
  check(undone === 'Layer 0:false', 'undo does not bring the Background back');

  // A flat PNG follows the same preference; a PSD is never changed.
  r = await openPath(path.join(FIXTURES, 'camera.png'));
  check(r.layer === 'Layer 0' && !r.bg, 'a flat PNG also opens as Layer 0 with the preference');
  await ev(() => { app.settings.openWithoutBackground = false; });

  // 3. New Document: Create without Background layer.
  await ev(() => { app.commands.newDoc.run(); });
  await win.waitForSelector('[data-pref="newDocNoBackground"]');
  check(!(await win.isChecked('[data-pref="newDocNoBackground"]')), 'New Document: the option is off by default');
  await win.check('[data-pref="newDocNoBackground"]');
  await win.screenshot({ path: path.join(shots, '01-newdoc.png') });
  await win.click('.modal .mf button.primary');
  await win.waitForTimeout(400);
  r = await ev(() => {
    const L = app.doc.layers[0];
    const px = L.canvas.getContext('2d').getImageData(5, 5, 1, 1).data;
    return { n: app.doc.layers.length, layer: L.name, bg: !!L.locks.background, white: px[0] === 255 && px[3] === 255, history: app.doc.history.length, hname: app.doc.history[0].name };
  });
  check(r.n === 1 && r.layer === 'Layer 1' && !r.bg && r.white, 'new document has a white, unlocked Layer 1 and no Background');
  check(r.history === 1 && r.hname === 'New', 'its first history state is still New');

  await ev(() => { app.commands.newDoc.run(); });
  await win.waitForSelector('[data-pref="newDocNoBackground"]');
  check(await win.isChecked('[data-pref="newDocNoBackground"]'), 'New Document remembers the option');
  await win.selectOption('.newdoc select >> nth=-1', 'transparent');
  check(await win.isDisabled('[data-pref="newDocNoBackground"]'), 'the option is disabled for a Transparent background');
  await win.click('.modal .mf button.primary');
  await win.waitForTimeout(300);
  r = await ev(() => app.doc.layers[0].name);
  check(r === 'Layer 1', 'Transparent still gives Layer 1');
  // Turn the remembered option back off for later runs in the same profile.
  await ev(() => localStorage.setItem('strata.newDocNoBackground', '0'));

  // 4. Edit › Customize Save Dialog File Formats.
  await ev(() => { app.commands.customizeSaveFormats.run(); });
  await win.waitForSelector('[data-format="psd"]');
  const rows = await win.$$eval('.saveformats [data-format]', (els) => els.map((e) => e.dataset.format));
  check(rows.join() === 'psd,png,jpeg,webp', 'dialog lists the formats in default order: ' + rows.join());
  await win.uncheck('[data-format="psd"]');
  // Move JPEG to the top: two clicks on its Move Up button.
  for (let i = 0; i < 2; i++) {
    await win.click('.saveformats .row:has([data-format="jpeg"]) button[title="Move Up"]');
  }
  await win.screenshot({ path: path.join(shots, '02-saveformats.png') });
  await win.click('.modal .mf button.primary');
  await win.waitForTimeout(300);
  const stored = await ev(async () => (await window.host.getSettings()).saveFormats);
  check(Array.isArray(stored) && stored.map((x) => x.id).join() === 'jpeg,psd,png,webp', 'order is saved: ' + JSON.stringify(stored));
  check(stored && stored.find((x) => x.id === 'psd').on === false, 'Photoshop format is saved as hidden');

  // Save As hands those filters to the native dialog (stubbed in the main process; it returns Cancel).
  await electronApp.evaluate(({ ipcMain }) => {
    ipcMain.removeHandler('dialog:save');
    ipcMain.handle('dialog:save', (_e, opts) => { global.__lastSave = opts; return null; });
  });
  await ev(() => app.commands.saveAs.run());
  await win.waitForTimeout(300);
  const opts = await electronApp.evaluate(() => global.__lastSave);
  const names = (opts && opts.filters || []).map((f) => f.name);
  check(names.length === 3 && /^JPEG/.test(names[0]) && !names.some((n) => /Photoshop/.test(n)), 'Save As offers the chosen formats, JPEG first: ' + names.join(' | '));
  check(opts && /\.jpg$/.test(opts.defaultPath), 'Save As suggests the first format\'s extension: ' + (opts && opts.defaultPath));

  // Restore Defaults and Clear Formats.
  await ev(() => { app.commands.customizeSaveFormats.run(); });
  await win.waitForSelector('[data-format="psd"]');
  await win.click('.modal button:has-text("Clear Formats")');
  check((await win.$$eval('.saveformats [data-format]', (els) => els.filter((e) => e.checked).length)) === 0, 'Clear Formats unchecks every format');
  await win.click('.modal button:has-text("Restore Defaults")');
  const after = await win.$$eval('.saveformats [data-format]', (els) => els.map((e) => e.dataset.format + (e.checked ? '+' : '-')).join());
  check(after === 'psd+,png+,jpeg+,webp+', 'Restore Defaults brings back every format in order: ' + after);
  await win.click('.modal .mf button.primary');
  await win.waitForTimeout(200);

  // 5. Preferences: File Handling and Pen Input.
  await ev(() => { app.commands.preferences.run(); });
  await win.waitForSelector('[data-pref="openWithoutBackground"]');
  check(!(await win.isChecked('[data-pref="openWithoutBackground"]')), 'Open JPEG without Background layer is off by default');
  const pen = await ev(() => {
    const s = document.querySelector('[data-pref="penInput"]');
    return { value: s.value, wintabDisabled: s.querySelector('option[value="wintab"]').disabled };
  });
  check(pen.value === 'ink' && pen.wintabDisabled, 'Pen input shows Windows Ink, with WinTab listed but unavailable');
  const readout = await ev(() => {
    const pad = document.querySelector('[data-pen-pad]');
    pad.scrollIntoView();
    const r = pad.getBoundingClientRect();
    const fire = (type, x, p) => pad.dispatchEvent(new PointerEvent(type, { pointerId: 7, pointerType: 'pen', pressure: p, tiltX: 10, clientX: r.left + x, clientY: r.top + 30, bubbles: true }));
    fire('pointerdown', 20, 0.3);
    fire('pointermove', 80, 0.5);
    fire('pointermove', 140, 0.75);
    fire('pointerup', 140, 0);
    return document.querySelector('[data-pen-readout]').textContent;
  });
  check(/Input: Pen/.test(readout) && /highest 0\.75/.test(readout), 'pen test pad reports pen and pressure: ' + readout);
  await win.screenshot({ path: path.join(shots, '03-preferences.png') });
  await win.check('[data-pref="openWithoutBackground"]');
  await win.click('.modal .mf button.primary');
  await win.waitForTimeout(300);
  const saved = await ev(async () => (await window.host.getSettings()).openWithoutBackground);
  check(saved === true, 'the preference is saved');

  fs.rmSync(tmp, { recursive: true, force: true });
};
