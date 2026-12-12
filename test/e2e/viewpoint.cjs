// E2E for Rotate Object and Camera Angles (P4.9). Run: xvfb-run -a node test/e2e/smoke.cjs test/e2e/viewpoint.cjs
// Only OpenAI and Google Gemini can edit by instruction, and both are hosted, so this flow cannot
// reach a real backend. It checks the refusal path for real (a backend that cannot edit, nothing
// sent), then replaces app.ai.editImage with a stand-in that returns the object flipped on a
// slightly shifted key colour, the way a real backend returns it, and checks everything after that:
// keying, layers, history, Edit Rotation, Generate in Properties, Camera Angles.
const { checker } = require('./lib.cjs');

module.exports = async (win, OUT, errs) => {
  const check = checker(errs, 'viewpoint');
  const ev = (f, a) => win.evaluate(f, a);
  const shot = (n) => win.screenshot({ path: OUT + '/viewpoint-' + n + '.png' });
  const menu = async (top, item) => {
    await win.click(`#menubar .mi:text-is("${top}")`);
    await win.waitForTimeout(150);
    await win.click(`#menus .menu .it:has-text("${item}")`);
    await win.waitForTimeout(250);
  };

  await win.click('text=Web Large');
  await win.waitForTimeout(400);

  // A photo-like background and a red and yellow object on its own layer.
  await ev(() => {
    const d = app.doc;
    const bg = d.layers[0];
    const g = bg.canvas.getContext('2d');
    const grd = g.createLinearGradient(0, 0, 0, d.height);
    grd.addColorStop(0, '#8ab4e8');
    grd.addColorStop(1, '#3d6b3a');
    g.fillStyle = grd;
    g.fillRect(0, 0, d.width, d.height);
    bg.touch(true);
    app.commands.newLayer.run();
    const L = d.active;
    const lg = L.canvas.getContext('2d');
    lg.fillStyle = '#d23a2a';
    lg.beginPath();
    lg.arc(500, 400, 120, 0, Math.PI * 2);
    lg.fill();
    lg.fillStyle = '#f2c230';
    lg.fillRect(560, 340, 90, 60);
    L.touch(true);
    d.commit('Draw', 'brush');
  });

  // Menu items are where they belong and enabled for a pixel layer.
  const menuState = await ev(() => ({
    rot: app.commands.rotateObject.enabled(),
    cam: app.commands.newCameraAnglesLayer.enabled(),
  }));
  check(menuState.rot && menuState.cam, 'both commands enabled with a pixel layer active');

  // 1. A backend that cannot edit by instruction: clear refusal naming the ones that can, nothing sent.
  await ev(async () => {
    Object.assign(app.settings, { genProvider: 'a1111' });
    await window.host.setSettings(app.settings);
    app.ai.forgetBackendInfo();
  });
  await menu('Edit', 'Rotate Object…');
  await win.waitForSelector('.vp-rotate-dialog');
  await win.waitForFunction(() => document.querySelector('.vp-backends').dataset.ok !== undefined);
  const note = await ev(() => document.querySelector('.vp-backends').textContent);
  check(note.startsWith('Works with OpenAI or Google Gemini.') && note.includes("can't do this"), 'dialog says which backends support it: ' + note);
  await shot('1-dialog-cannot');
  await win.click('.vp-rotate-dialog .mf button:has-text("Generate")');
  await win.waitForSelector('.modal .mh:has-text("Rotate Object")');
  const refusal = await ev(() => document.querySelector('.modal .note').textContent);
  check(refusal.includes("can't edit an image from an instruction") && refusal.includes('OpenAI or Google Gemini can'), 'refusal names the backends that can: ' + refusal);
  check(await ev(() => app.doc.all().length === 2), 'no layer added on refusal');
  await win.click('.modal .mf button:has-text("Close")');
  await win.waitForTimeout(200);

  // 2. Stand-in backend.
  await ev(async () => {
    Object.assign(app.settings, { genProvider: 'openai' });
    await window.host.setSettings(app.settings);
    app.ai.forgetBackendInfo();
    window.__calls = [];
    app.ai.editImage = async (canvas, prompt, opts = {}) => {
      window.__calls.push({ prompt, w: canvas.width, h: canvas.height, count: opts.count || 1 });
      const w = canvas.width;
      const h = canvas.height;
      const src = canvas.getContext('2d').getImageData(0, 0, w, h);
      const k = [src.data[0], src.data[1], src.data[2]];
      const outs = [];
      for (let n = 0; n < (opts.count || 1); n++) {
        const c = document.createElement('canvas');
        c.width = w;
        c.height = h;
        const g = c.getContext('2d');
        const out = g.createImageData(w, h);
        for (let y = 0; y < h; y++) {
          for (let x = 0; x < w; x++) {
            const i = (y * w + x) * 4;
            const j = (y * w + (w - 1 - x)) * 4;
            const isKey = Math.abs(src.data[j] - k[0]) + Math.abs(src.data[j + 1] - k[1]) + Math.abs(src.data[j + 2] - k[2]) < 20;
            if (isKey) {
              out.data[i] = Math.min(255, k[0] + 6);
              out.data[i + 1] = Math.max(0, k[1] - 5);
              out.data[i + 2] = Math.min(255, k[2] + 4);
            } else {
              out.data[i] = src.data[j];
              out.data[i + 1] = src.data[j + 1];
              out.data[i + 2] = src.data[j + 2];
            }
            out.data[i + 3] = 255;
          }
        }
        g.putImageData(out, 0, 0);
        outs.push(c);
      }
      return outs;
    };
  });

  await menu('Edit', 'Rotate Object…');
  await win.waitForSelector('.vp-rotate-dialog');
  await win.waitForFunction(() => document.querySelector('.vp-backends').dataset.ok === '1');
  const okNote = await ev(() => document.querySelector('.vp-backends').textContent);
  check(okNote.includes('Uses OpenAI.'), 'note names the chosen backend: ' + okNote);
  // Drag on the preview turns the card.
  const stage = await win.$('.vp-stage');
  const box = await stage.boundingBox();
  await win.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await win.mouse.down();
  await win.mouse.move(box.x + box.width / 2 + 40, box.y + box.height / 2 - 20, { steps: 5 });
  await win.mouse.up();
  const dragged = await ev(() => ({
    r: Number(document.querySelector('.vp-rotate input[type=number]').value),
    t: Number(document.querySelector('.vp-tumble input[type=number]').value),
    tf: document.querySelector('.vp-card').style.transform,
  }));
  check(dragged.r === 30 && dragged.t === 10, 'dragging right and up sets rotate and tumble: ' + JSON.stringify(dragged));
  check(dragged.tf.includes('rotateY(30deg)') && dragged.tf.includes('rotateX(-10deg)'), 'preview card turns: ' + dragged.tf);
  // Exact values through the number fields.
  await win.fill('.vp-rotate input[type=number]', '45');
  await win.press('.vp-rotate input[type=number]', 'Tab');
  await win.fill('.vp-tumble input[type=number]', '0');
  await win.press('.vp-tumble input[type=number]', 'Tab');
  await shot('2-dialog');
  await win.click('.vp-rotate-dialog .mf button:has-text("Generate")');
  await win.waitForFunction(() => app.doc.all().length === 3, null, { timeout: 15000 });
  await win.waitForTimeout(300);

  const res = await ev(() => {
    const d = app.doc;
    const L = d.active;
    const orig = d.layers[1];
    const g = L.canvas.getContext('2d');
    const a = (x, y) => g.getImageData(x, y, 1, 1).data[3];
    const W = L.canvas.width;
    const H = L.canvas.height;
    // Object centre in the layer (the stand-in flips it horizontally around the area's centre).
    const c = g.getImageData(Math.round(W / 2), Math.round(H / 2), 1, 1).data;
    return {
      name: L.name,
      order: d.layers.map((l) => l.name).join('|'),
      origHidden: orig.visible === false,
      square: W === H,
      corner: a(2, 2),
      centre: [c[0], c[1], c[2], c[3]],
      vp: L.generative && L.generative.viewpoint && { type: L.generative.viewpoint.type, rotate: L.generative.viewpoint.rotate, tumble: L.generative.viewpoint.tumble },
      variants: L.generative && L.generative.variants.length,
      hist: d.history[d.hIndex].name,
      call: window.__calls[window.__calls.length - 1],
    };
  });
  check(res.name === 'Layer 1 (Rotated)' && res.order === 'Background|Layer 1|Layer 1 (Rotated)', 'rotated layer added above the original: ' + res.order);
  check(res.origHidden, 'original layer hidden');
  check(res.square && res.corner === 0, 'background keyed out (transparent corner)');
  check(res.centre[3] === 255 && res.centre[0] > 180 && res.centre[1] < 90, 'object kept opaque: ' + res.centre);
  check(res.vp && res.vp.type === 'rotate' && res.vp.rotate === 45 && res.vp.tumble === 0, 'angles stored on the layer: ' + JSON.stringify(res.vp));
  check(res.hist === 'Rotate Object', 'history step is Rotate Object: ' + res.hist);
  check(res.call && res.call.prompt.includes('45 degrees') && /rgb\(\d+, \d+, \d+\) background/.test(res.call.prompt) && res.call.w === res.call.h, 'backend got the angle, the key colour and a square image: ' + (res.call && res.call.prompt.slice(0, 160)));
  await shot('3-rotated');

  // Undo and redo.
  const ur = await ev(() => {
    const d = app.doc;
    d.undo();
    const after = { n: d.all().length, vis: d.layers[1].visible };
    d.redo();
    return { after, back: d.all().length, hidden: d.layers[1].visible === false };
  });
  check(ur.after.n === 2 && ur.after.vis === true && ur.back === 3 && ur.hidden, 'undo restores the original, redo brings the rotation back: ' + JSON.stringify(ur));

  // 3. Edit Rotation: reopen on the rotated layer with its angles, add a variation.
  await menu('Edit', 'Rotate Object…');
  await win.waitForSelector('.vp-rotate-dialog');
  const editing = await ev(() => ({
    title: document.querySelector('.vp-rotate-dialog .mh').textContent,
    r: Number(document.querySelector('.vp-rotate input[type=number]').value),
  }));
  check(editing.title.includes('Edit Rotation') && editing.r === 45, 'Edit Rotation reopens with the last angles: ' + JSON.stringify(editing));
  await win.click('.vp-views button:has-text("Back")');
  await win.click('.vp-rotate-dialog .mf button:has-text("Generate")');
  await win.waitForFunction(() => app.doc.history[app.doc.hIndex].name === 'Edit Rotation', null, { timeout: 15000 });
  const ed = await ev(() => {
    const G = app.doc.active.generative;
    return { n: G.variants.length, idx: G.index, r: G.viewpoint.rotate, layers: app.doc.all().length, prompt: window.__calls[window.__calls.length - 1].prompt };
  });
  check(ed.n === 2 && ed.idx === 1 && ed.r === 180 && ed.layers === 3, 'Edit Rotation adds a variation on the same layer: ' + JSON.stringify(ed));
  check(ed.prompt.includes('180 degrees') && ed.prompt.includes('back'), 'back view asked for');

  // 4. Generate in the Properties panel.
  await ev(() => app.commands.generateMore.run(app.doc.activeId, app.doc.active.generative.prompt));
  await win.waitForFunction(() => app.doc.active.generative.variants.length === 3, null, { timeout: 15000 });
  check(await ev(() => app.doc.active.generative.index === 2 && app.doc.history[app.doc.hIndex].name === 'Generate'), 'Generate adds a third variation');
  await ev(() => app.commands.pickVariant.run(app.doc.activeId, 0));
  check(await ev(() => app.doc.active.generative.index === 0), 'variations can be picked');
  await shot('4-properties');

  // Rotate Object is off for layers it cannot use.
  const off = await ev(() => {
    app.commands.newAdjustmentLayer.run('invert');
    return app.commands.rotateObject.enabled();
  });
  check(off === false, 'Rotate Object disabled on an adjustment layer');
  await win.keyboard.press('Escape');
  await win.waitForTimeout(200);

  // A Smart Object works too, even while hidden (the original is hidden after the first rotation).
  await ev(() => {
    const d = app.doc;
    d.setActive(d.layers[1].id);
    d.active.visible = true;
    app.commands.convertToSmart.run();
    d.active.visible = false;
    d.active.touch();
    d.invalidate();
  });
  const smart = await ev(() => ({ kind: app.doc.active.kind, en: app.commands.rotateObject.enabled() }));
  check(smart.kind === 'smart' && smart.en, 'Rotate Object enabled on a Smart Object: ' + JSON.stringify(smart));
  await menu('Edit', 'Rotate Object…');
  await win.waitForSelector('.vp-rotate-dialog');
  const prev = await ev(() => {
    const c = document.querySelector('.vp-card');
    const g = c.getContext('2d');
    return { w: c.width, cornerA: g.getImageData(1, 1, 1, 1).data[3], midA: g.getImageData(c.width >> 1, c.height >> 1, 1, 1).data[3] };
  });
  check(prev.w > 50 && prev.cornerA === 0 && prev.midA === 255, 'dialog previews the hidden Smart Object as a cut-out: ' + JSON.stringify(prev));
  await win.click('.vp-rotate-dialog .mf button:has-text("Cancel")');
  await win.waitForTimeout(200);
  check(await ev(() => app.doc.layers[1].visible === false), 'cancel leaves the hidden layer hidden');

  // 5. Camera Angles.
  const before = await ev(() => app.doc.all().length);
  await menu('Layer', 'New Camera Angles Layer…');
  await win.waitForSelector('.vp-camera-dialog');
  const presets = await ev(() => [...document.querySelectorAll('.vp-preset b')].map((b) => b.textContent).join('|'));
  check(presets === 'Level horizon|Close-up|Wide shot|Centered reframe|High angle|Low angle', 'six presets: ' + presets);
  // Generate with no preset chosen is refused and the dialog stays open.
  await win.click('.vp-camera-dialog .mf button:has-text("Generate")');
  await win.waitForTimeout(200);
  check(await ev(() => !!document.querySelector('.vp-camera-dialog')), 'Generate needs a preset first');
  await win.click('.vp-preset[data-preset="highAngle"]');
  check(await ev(() => document.querySelector('.vp-preset[data-preset="highAngle"]').classList.contains('on')), 'preset is highlighted');
  await win.selectOption('.vp-camera-dialog .vp-count', '2');
  await shot('5-camera-dialog');
  await win.click('.vp-camera-dialog .mf button:has-text("Generate")');
  await win.waitForFunction((n) => app.doc.all().length === n + 1, before, { timeout: 15000 });
  const cam = await ev(() => {
    const d = app.doc;
    const L = d.active;
    const call = window.__calls[window.__calls.length - 1];
    return {
      name: L.name,
      top: d.layers[d.layers.length - 1] === L,
      size: L.canvas.width + 'x' + L.canvas.height,
      doc: d.width + 'x' + d.height,
      variants: L.generative.variants.length,
      preset: L.generative.viewpoint.preset,
      hist: d.history[d.hIndex].name,
      prompt: call.prompt,
      count: call.count,
      sent: call.w + 'x' + call.h,
      othersVisible: d.layers.filter((l) => l !== L && l.name !== 'Layer 1').every((l) => l.visible),
    };
  });
  check(cam.name === 'Camera Angles (High angle)' && cam.top, 'new layer at the top: ' + cam.name);
  check(cam.size === cam.doc && cam.sent === cam.doc, 'layer and request are document sized: ' + cam.size);
  check(cam.variants === 2 && cam.count === 2, 'two variations asked for and kept');
  check(cam.preset === 'highAngle' && cam.prompt.includes('high camera angle'), 'preset prompt sent');
  check(cam.hist === 'New Camera Angles Layer', 'history step: ' + cam.hist);
  check(cam.othersVisible, 'existing layers left as they are');
  await shot('6-camera');
  await ev(() => app.commands.generateMore.run(app.doc.activeId, ''));
  await win.waitForFunction(() => app.doc.active.generative.variants.length === 3, null, { timeout: 15000 });
  check(await ev(() => window.__calls[window.__calls.length - 1].prompt.includes('high camera angle')), 'Generate on a Camera Angles layer reuses its preset prompt');
};
