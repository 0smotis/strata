// E2E for Prompt to Edit, Dynamic Layer and Markup (P4.6).
// Run: xvfb-run -a node test/e2e/smoke.cjs test/e2e/promptedit.cjs
// The backends that can edit by instruction are hosted (OpenAI, Gemini), so the flow stands in for
// app.ai.editImage with a stub that records each call and returns a flat colour: full blue for the
// edit, and a blue level equal to the percentage for each Dynamic Layer in-between state. The real
// capability check (no key set up) is exercised at the end.
const { checker } = require('./lib.cjs');

module.exports = async (win, OUT, errs) => {
  const check = checker(errs, 'promptedit');
  const ev = (f, a) => win.evaluate(f, a);
  const shot = (n) => win.screenshot({ path: OUT + '/promptedit-' + n + '.png' });

  await win.click('text=Web Large');
  await win.waitForTimeout(400);

  // Stand in for the backend.
  await ev(() => {
    window.__peCalls = [];
    window.__peFail = false;
    window.__peReal = app.ai.editImage;
    app.ai.editImage = async (canvas, prompt, opts = {}) => {
      window.__peCalls.push({ w: canvas.width, h: canvas.height, prompt, refs: (opts.references || []).length, provider: opts.provider || null, count: opts.count || 1 });
      const m = /about (\d+)% of its full strength/.exec(prompt);
      if (m && window.__peFail) throw new Error('mock backend refused');
      const out = [];
      for (let k = 0; k < (opts.count || 1); k++) {
        const c = document.createElement('canvas');
        c.width = canvas.width;
        c.height = canvas.height;
        const g = c.getContext('2d');
        g.fillStyle = m ? `rgb(0,0,${Math.round(Number(m[1]) * 2.55)})` : 'rgb(0,0,255)';
        g.fillRect(0, 0, c.width, c.height);
        out.push(c);
      }
      return out;
    };
  });

  const state = () => ev(() => {
    const d = app.doc;
    const L = d.active;
    const G = L && L.generative;
    const px = L && L.canvas ? Array.from(L.canvas.getContext('2d').getImageData(10, 10, 1, 1).data) : null;
    const tb = document.querySelector('#taskbar');
    return {
      layers: d.layers.length,
      name: L && L.name,
      mode: G && G.mode,
      amount: G && G.dynamic ? G.dynamic.amount : null,
      frames: G && G.dynamic ? G.dynamic.frames.map((f) => f.t) : null,
      generated: G && G.dynamic ? G.dynamic.generated : null,
      variants: G ? G.variants.length : 0,
      px,
      tool: app.tool,
      peOpen: !!(app.promptEdit && app.promptEdit.open),
      tbHidden: tb.classList.contains('hidden'),
      tbText: tb.textContent,
      hist: d.history[d.hIndex] && d.history[d.hIndex].name,
    };
  });

  // The task bar offers Prompt to edit with no selection.
  let s = await state();
  check(!s.tbHidden && s.tbText.includes('Prompt to edit'), 'task bar offers Prompt to edit on a pixel layer: ' + s.tbText);

  // Edit › Prompt to Edit… opens the prompt on the task bar.
  await win.click('#menubar .mi:text-is("Edit")');
  await win.click('.menu .it:has-text("Prompt to Edit…")');
  await win.waitForSelector('#taskbar select.pe-model option[value="gemini"]', { state: 'attached' });
  s = await state();
  check(s.peOpen, 'Edit › Prompt to Edit opens the prompt');
  const models = await ev(() => [...document.querySelectorAll('#taskbar select.pe-model option')].map((o) => o.value).join());
  check(models === 'openai,gemini', 'model picker lists the backends that can edit by instruction: ' + models);
  const focused = await ev(() => document.activeElement && document.activeElement.classList.contains('prompt'));
  check(focused, 'the instruction field has focus: ' + (await ev(() => document.activeElement && document.activeElement.outerHTML.slice(0, 80))));
  await win.keyboard.type('make it night');
  await win.selectOption('#taskbar select.pe-model', 'gemini');

  // Markup: draw a stroke.
  await win.click('#taskbar .pe-markupBrush');
  s = await state();
  check(s.tool === 'markupBrush', 'Markup brush becomes the active tool');
  const box = await win.locator('#viewport').boundingBox();
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  await win.mouse.move(cx - 80, cy - 40);
  await win.mouse.down();
  for (let k = 1; k <= 10; k++) await win.mouse.move(cx - 80 + k * 16, cy - 40 + k * 4);
  await win.mouse.up();
  const strokes = await ev(() => {
    const m = app.promptEdit.markup;
    const d = m.canvas.getContext('2d').getImageData(0, 0, m.canvas.width, m.canvas.height).data;
    let n = 0;
    for (let i = 3; i < d.length; i += 4) if (d[i]) n++;
    return { flag: m.strokes, painted: n };
  });
  check(strokes.flag && strokes.painted > 200, 'a markup stroke is drawn: ' + JSON.stringify(strokes));
  const layerUntouched = await ev(() => {
    const d = app.doc.layers[0].canvas.getContext('2d').getImageData(0, 0, app.doc.width, app.doc.height).data;
    for (let i = 0; i < d.length; i += 4) if (d[i] !== 255 || d[i + 1] !== 255 || d[i + 2] !== 255) return false;
    return true;
  });
  check(layerUntouched, 'markup does not paint on the layer');

  // Markup: add a note.
  await win.click('#taskbar .pe-markupText');
  s = await state();
  check(s.tool === 'markupText', 'Markup note becomes the active tool');
  await win.mouse.click(cx + 60, cy + 60);
  await win.waitForSelector('.modal input[type=text]');
  await win.fill('.modal input[type=text]', 'add a full moon here');
  await win.click('.modal button:has-text("OK")');
  await win.waitForTimeout(200);
  const notes = await ev(() => app.promptEdit.markup.notes.map((n) => n.text));
  check(notes.join() === 'add a full moon here', 'a markup note is placed: ' + notes);
  await win.waitForSelector('#taskbar .pe-clear');
  await shot('1-markup');

  // Generate.
  await win.click('#taskbar button.gen:has-text("Generate")');
  await win.waitForFunction(() => app.doc.layers.length === 2);
  s = await state();
  const call = await ev(() => window.__peCalls[window.__peCalls.length - 1]);
  check(s.mode === 'edit' && s.name === 'make it night', 'Generate makes a generative layer named after the prompt: ' + s.name);
  check(s.hist === 'Prompt to Edit', 'history state is Prompt to Edit: ' + s.hist);
  check(call.w === 1920 && call.h === 1080, 'the whole image is sent: ' + call.w + 'x' + call.h);
  check(call.provider === 'gemini', 'the chosen model is used: ' + call.provider);
  check(call.refs === 1, 'the clean image goes along as a reference');
  check(call.prompt.includes('"add a full moon here"') && call.prompt.includes('Overall instruction: make it night') && call.prompt.includes('Brush strokes'), 'the instruction carries the markup: ' + call.prompt.slice(0, 80));
  check(!s.peOpen && s.tool === 'move', 'the prompt closes and the previous tool comes back: ' + s.tool);
  check(s.px.join() === '0,0,255,255', 'the layer shows the edit');
  await win.waitForFunction(() => document.querySelector('#taskbar').textContent.includes('Dynamic layer'));
  const propsGen = await ev(() => document.querySelector('.props').textContent);
  check(propsGen.includes('Prompt to Edit') && propsGen.includes('Dynamic layer'), 'Properties shows the Prompt to Edit layer');

  // Dynamic layer from the task bar.
  const before = await ev(() => window.__peCalls.length);
  await win.click('#taskbar button:has-text("Dynamic layer")');
  await win.waitForFunction(() => app.doc.active.generative.dynamic);
  s = await state();
  const steps = await ev((n) => window.__peCalls.slice(n).map((c) => (/about (\d+)%/.exec(c.prompt) || [])[1]).join(), before);
  check(steps === '25,50,75', 'Dynamic layer generates three in-between states: ' + steps);
  check(s.frames.join() === '0,0.25,0.5,0.75,1' && s.generated && s.amount === 100, 'Dynamic layer holds five frames at 100%');
  check(s.hist === 'Dynamic Layer', 'history state is Dynamic Layer');
  await win.waitForSelector('#taskbar .pe-amount');

  // Intensity slider on the task bar.
  await win.fill('#taskbar .pe-amount', '50');
  await win.waitForTimeout(150);
  s = await state();
  check(s.amount === 50 && s.px.join() === '0,0,127,255', 'Intensity 50% shows the middle state: ' + s.px);
  check(s.hist === 'Dynamic Layer Intensity', 'the slider change is undoable: ' + s.hist);
  await win.fill('#taskbar .pe-amount', '0');
  await win.waitForTimeout(150);
  s = await state();
  check(s.px.join() === '255,255,255,255', 'Intensity 0% shows the original: ' + s.px);

  // Undo and redo.
  await ev(() => app.commands.undo.run());
  s = await state();
  check(s.amount === 50 && s.px.join() === '0,0,127,255', 'undo returns to 50%: ' + s.amount + ' ' + s.px);
  await ev(() => app.commands.undo.run());
  s = await state();
  check(s.amount === 100 && s.px.join() === '0,0,255,255', 'undo again returns to 100%: ' + s.amount);
  await ev(() => app.commands.redo.run());
  s = await state();
  check(s.amount === 50, 'redo returns to 50%');

  // Properties slider.
  const propSlider = await ev(() => {
    const rows = [...document.querySelectorAll('.props .row, .props div')];
    const r = rows.find((x) => x.textContent.startsWith('Intensity') && x.querySelector('input[type=range]'));
    if (!r) return null;
    const rng = r.querySelector('input[type=range]');
    rng.value = 75;
    rng.dispatchEvent(new Event('input'));
    rng.dispatchEvent(new Event('change'));
    return rng.value;
  });
  s = await state();
  check(propSlider === '75' && s.amount === 75 && s.px.join() === '0,0,191,255', 'Properties Intensity slider works: ' + s.px);
  await shot('2-dynamic');

  // More variations from Properties: a new prompt drops the in-between states.
  await ev(() => app.commands.promptEditMore.run(app.doc.active.id, 'make it dusk'));
  s = await state();
  check(s.variants === 2 && s.amount === null && s.name === 'make it dusk', 'a new prompt adds a variation and resets the Dynamic Layer');
  await ev(() => app.commands.promptEditVariant.run(app.doc.active.id, 0));
  s = await state();
  check(s.hist === 'Generative Variation', 'picking a variation is undoable');

  // When the backend fails on the in-between states, the slider blends instead.
  await ev(() => { window.__peFail = true; app.doc.layers[1].visible = false; app.doc.invalidate(); });
  await ev(() => app.commands.promptToEdit.run('second edit', {}));
  await win.waitForFunction(() => app.doc.layers.length === 3);
  await ev(() => app.commands.dynamicLayer.run());
  s = await state();
  check(s.frames.join() === '0,1' && s.generated === false, 'failed in-between states fall back to a plain blend');
  await ev(() => app.commands.dynamicLayerAmount.run(app.doc.active.id, 50, true));
  s = await state();
  check(s.px.join() === '128,128,255,255', 'the fallback blend is halfway between original and edit: ' + s.px);
  const toast = await ev(() => document.querySelector('#toast-root').textContent);
  check(toast.includes('Could not generate in-between states'), 'the fallback is explained');

  // Without the stub, a backend with no key is refused before anything is sent.
  await ev(() => { app.ai.editImage = window.__peReal; });
  await ev(() => { app.commands.promptToEdit.run('real call', { provider: 'gemini' }); });
  await win.waitForFunction(() => document.querySelector('#toast-root').textContent.includes('API key'));
  const keyMsg = await ev(() => document.querySelector('#toast-root').textContent);
  check(keyMsg.includes('Add your Google Gemini API key'), 'a backend without a key says so: ' + keyMsg.slice(-90));
  await ev(() => { app.commands.promptToEdit.run('real call', { provider: 'a1111' }); });
  await win.waitForSelector('.modal');
  const dlg = await ev(() => document.querySelector('.modal').textContent);
  check(dlg.includes('Prompt to Edit') && dlg.includes('Open Preferences'), 'a backend that is not set up shows a clear dialog: ' + dlg.slice(0, 160));
  await shot('3-needs-backend');
  await win.click('.modal button:has-text("Close")');
  s = await state();
  check(s.layers === 3, 'nothing is added when the backend refuses');

  // Escape closes the prompt and drops the markup.
  await ev(() => app.commands.promptToEdit.run());
  await win.waitForSelector('#taskbar input.prompt');
  await win.click('#taskbar .pe-markupBrush');
  await win.click('#taskbar input.prompt');
  await win.keyboard.press('Escape');
  s = await state();
  check(!s.peOpen && s.tool === 'move', 'Escape closes Prompt to Edit and restores the tool');
};
