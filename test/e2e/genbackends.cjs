// E2E for generative backend capabilities (P4.5). Run: xvfb-run -a node test/e2e/smoke.cjs test/e2e/genbackends.cjs
// A mock server on 127.0.0.1 stands in for a local Stable Diffusion (AUTOMATIC1111) API and an
// OpenAI-compatible local LLM server, so the real request path through the main process is exercised
// offline. Hosted backends (Stability AI, OpenAI, Gemini, Anthropic) are covered for request shape by
// test/engine/aibackends.test.mjs only.
const http = require('http');
const fs = require('fs');
const path = require('path');
const { FIXTURES, checker } = require('./lib.cjs');

const PNG_B64 = fs.readFileSync(path.join(FIXTURES, 'coffee.png')).toString('base64');

function startMock() {
  const seen = [];
  const server = http.createServer((req, res) => {
    let raw = '';
    req.on('data', (c) => { raw += c; });
    req.on('end', () => {
      let body = {};
      try { body = JSON.parse(raw || '{}'); } catch {}
      seen.push({ url: req.url, body });
      res.setHeader('Content-Type', 'application/json');
      if (req.url === '/sdapi/v1/img2img') {
        const n = body.batch_size || 1;
        res.end(JSON.stringify({ images: Array.from({ length: n }, () => PNG_B64) }));
      } else if (req.url === '/sdapi/v1/extra-single-image') {
        res.end(JSON.stringify({ image: PNG_B64 }));
      } else if (req.url === '/v1/chat/completions') {
        const last = body.messages[body.messages.length - 1];
        const hasImage = Array.isArray(last.content) && last.content.some((c) => c.type === 'image_url');
        res.end(JSON.stringify({ choices: [{ message: { content: 'mock reply' + (hasImage ? ' with image' : '') } }] }));
      } else {
        res.statusCode = 404;
        res.end('{}');
      }
    });
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve({ server, seen, port: server.address().port })));
}

module.exports = async (win, OUT, errs) => {
  const check = checker(errs, 'genbackends');
  const ev = (f, a) => win.evaluate(f, a);
  const mock = await startMock();
  const base = 'http://127.0.0.1:' + mock.port;
  try {
    await win.click('text=Web Large');
    await win.waitForTimeout(400);

    // Capability description from the main process.
    const info = await ev(() => window.host.aiBackends());
    check(info.backends.openai.caps.edit && !info.backends.stability.caps.edit, 'backends declare capabilities');
    check(info.backends.anthropic.kinds.join() === 'text' && info.backends.gemini.kinds.includes('image'), 'backends declare kinds');

    // Choose the mock as image and text backend.
    await ev(async (b) => {
      Object.assign(app.settings, { genProvider: 'a1111', a1111Url: b, textProvider: 'localllm', localLlmUrl: b + '/v1' });
      await window.host.setSettings(app.settings);
      app.ai.forgetBackendInfo();
    }, base);

    const r = await ev(async () => {
      const c = document.createElement('canvas');
      c.width = 300;
      c.height = 200;
      const g = c.getContext('2d');
      g.fillStyle = '#3a6';
      g.fillRect(0, 0, 300, 200);
      const out = {};
      const i2i = await app.ai.imageToImage(c, 'oil painting', { strength: 0.4, count: 2 });
      out.i2i = i2i.map((x) => x.width + 'x' + x.height);
      const up = await app.ai.upscaleImage(c, 2);
      out.up = up.width + 'x' + up.height;
      out.text = await app.ai.textRequest({ system: 'Be brief.', prompt: 'hello' });
      out.textImg = await app.ai.textRequest({ prompt: 'what is this', images: [c] });
      try {
        await app.ai.editImage(c, 'make it night');
        out.edit = 'no error';
      } catch (e) {
        out.edit = e.message;
        out.editNeeds = !!e.needsProvider;
      }
      out.canEdit = await app.ai.backendsThatCan('edit');
      return out;
    });
    check(r.i2i.join() === '300x200,300x200', 'image to image returns 2 variants at the source size: ' + r.i2i);
    const i2iReq = mock.seen.find((s) => s.url === '/sdapi/v1/img2img');
    check(i2iReq && i2iReq.body.denoising_strength === 0.4 && !i2iReq.body.mask && i2iReq.body.prompt === 'oil painting', 'image to image sends strength and no mask');
    check(r.up === '600x400', 'upscale 2x gives exactly twice the size: ' + r.up);
    check(r.text === 'mock reply', 'text request reaches the local LLM server');
    check(r.textImg === 'mock reply with image', 'text request can carry an image');
    const chat = mock.seen.find((s) => s.url === '/v1/chat/completions');
    check(chat && chat.body.messages[0].role === 'system' && chat.body.messages[0].content === 'Be brief.', 'system prompt sent');
    check(r.editNeeds && r.edit === "Local Stable Diffusion (AUTOMATIC1111 / Forge) can't edit an image from an instruction. OpenAI or Google Gemini can. Choose one in Edit › Preferences › Generative AI.", 'edit on a backend that cannot fails with a clear message: ' + r.edit);
    check(r.canEdit.join() === 'openai,gemini', 'backendsThatCan names the edit backends');
    check(!mock.seen.some((s) => s.body && s.body.prompt === 'make it night'), 'nothing was sent for the refused edit');

    // Generative Fill through the backend, from a selection.
    const fill = await ev(async () => {
      const d = app.doc;
      app.commands.selectAll.run();
      const res = await app.ai.generativeFill(d, 'a red balloon', { count: 2 });
      return { n: res.variants.length, w: res.variants[0].width, rw: res.rect.w };
    });
    check(fill.n === 2 && fill.w === fill.rw, 'Generative Fill still works through the backend: ' + JSON.stringify(fill));
    check(mock.seen.some((s) => s.url === '/sdapi/v1/img2img' && s.body.mask && s.body.prompt === 'a red balloon'), 'fill sends a mask and the prompt');

    // A backend that cannot fill: a prompt fails clearly.
    const noFill = await ev(async () => {
      app.settings.genProvider = 'gemini';
      await window.host.setSettings(app.settings);
      try {
        await app.ai.generativeFill(app.doc, 'a red balloon');
        return 'no error';
      } catch (e) {
        return (e.needsProvider ? 'needs: ' : '') + e.message;
      }
    });
    check(noFill.startsWith("needs: Google Gemini can't do Generative Fill. Local Stable Diffusion (AUTOMATIC1111 / Forge), Stability AI or OpenAI can."), 'fill on Gemini names the backends that can: ' + noFill);

    // Preferences shows both backend lists and what the chosen one can do.
    ev(() => app.commands.preferences.run());
    await win.waitForSelector('select[data-pref="genProvider"]');
    const prefs = await ev(() => {
      const gen = document.querySelector('select[data-pref="genProvider"]');
      const txt = document.querySelector('select[data-pref="textProvider"]');
      const note = () => document.querySelector('[data-caps="image"]').textContent;
      const before = note();
      gen.value = 'a1111';
      gen.dispatchEvent(new Event('change'));
      const after = note();
      return { gen: [...gen.options].map((o) => o.value).join(), txt: [...txt.options].map((o) => o.value).join(), before, after, textNote: document.querySelector('[data-caps="text"]').textContent };
    });
    check(prefs.gen === 'none,a1111,stability,openai,gemini', 'image backend list: ' + prefs.gen);
    check(prefs.txt === 'none,openai,gemini,anthropic,localllm', 'text backend list: ' + prefs.txt);
    check(prefs.before.includes('Editing by instruction') && prefs.before.includes('reference images'), 'Gemini capabilities shown: ' + prefs.before);
    check(prefs.after.includes('Generative upscaling (2x, 3x, 4x)') && prefs.after.includes('Image to image'), 'note updates on change: ' + prefs.after);
    check(prefs.textNote.includes('Text requests'), 'text backend capabilities shown: ' + prefs.textNote);
    await win.screenshot({ path: OUT + '/genbackends-prefs.png' });
    await win.keyboard.press('Escape');
    await win.waitForTimeout(300);
  } finally {
    mock.server.close();
  }
};
