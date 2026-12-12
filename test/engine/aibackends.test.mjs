// Node tests for aibackends.js (capability checks and request shapes, with a stub fetch).
// Run: node test/engine/aibackends.test.mjs
// No network: every backend call goes to the stub, so hosted backends are checked for request shape only.
import { createRequire } from 'module';

const require = createRequire(import.meta.url);
const ai = require('../../aibackends.js');

let failures = 0;
let passes = 0;
const check = (c, m) => {
  if (c) passes++;
  else {
    failures++;
    console.log('  FAIL:', m);
  }
};
const section = (n) => console.log('-', n);
const rejects = async (p, re, m) => {
  try {
    await p;
    check(false, m + ' (did not throw)');
  } catch (e) {
    check(re.test(e.message), m + ' — got: ' + e.message);
  }
};

const PNG = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 1, 2, 3]);
const PNG_B64 = Buffer.from(PNG).toString('base64');

// A stub fetch that records calls and answers from `respond(url, init)`.
function stub(respond) {
  const calls = [];
  const f = async (url, init = {}) => {
    calls.push({ url, init });
    const r = respond(url, init);
    const status = r.status || 200;
    return {
      ok: status < 400,
      status,
      json: async () => r.json,
      text: async () => (r.text != null ? r.text : JSON.stringify(r.json || {})),
      arrayBuffer: async () => (r.bytes || PNG).buffer.slice(0),
    };
  };
  f.calls = calls;
  return f;
}
const body = (call) => JSON.parse(call.init.body);
const formEntries = (call, name) => call.init.body.getAll(name);

section('capability table');
{
  for (const [id, b] of Object.entries(ai.BACKENDS)) {
    check(b.label && b.kinds.length, 'backend ' + id + ' has a label and kinds');
    for (const op of Object.keys(b.caps)) check(op === 'references' || ai.OPS[op], id + ' declares a known op ' + op);
  }
  check(ai.backendsThatCan('fill').join() === 'a1111,stability,openai', 'fill backends ' + ai.backendsThatCan('fill'));
  check(ai.backendsThatCan('edit').join() === 'openai,gemini', 'edit backends');
  check(ai.backendsThatCan('img2img').join() === 'a1111,stability', 'img2img backends');
  check(ai.backendsThatCan('upscale').join() === 'a1111,stability', 'upscale backends');
  check(ai.backendsThatCan('text').join() === 'openai,gemini,anthropic,localllm', 'text backends');
  check(ai.backendsThatCan('edit', 12).join() === 'openai', 'only OpenAI takes 12 references');
  for (const k of ['stabilityKey', 'openaiKey', 'geminiKey', 'anthropicKey']) check(ai.SECRET_KEYS.includes(k), 'secret ' + k);
  const d = ai.describeBackends({ openaiKey: 'sk-x' });
  check(d.backends.openai.ready && !d.backends.gemini.ready && d.backends.a1111.ready, 'ready reflects keys');
  check(!JSON.stringify(d).includes('sk-x'), 'describeBackends never includes a key');
  check(d.ops.edit && d.defaults.anthropicModel === 'claude-opus-5-5', 'ops and defaults described');
}

section('checkRequest messages');
{
  check(ai.checkRequest('fill', 'openai') === null, 'OpenAI can fill');
  const e1 = ai.checkRequest('edit', 'stability');
  check(e1 && e1.needsProvider, 'Stability cannot edit');
  check(e1.message === "Stability AI can't edit an image from an instruction. OpenAI or Google Gemini can. Choose one in Edit › Preferences › Generative AI.", 'edit message: ' + e1.message);
  const e2 = ai.checkRequest('upscale', 'openai');
  check(/OpenAI can't do generative upscaling\. Local Stable Diffusion .* or Stability AI can\./.test(e2.message), 'upscale message: ' + e2.message);
  const e3 = ai.checkRequest('text', 'none');
  check(/^Text requests need a text backend\. Choose OpenAI, Google Gemini, Anthropic Claude or Local LLM server/.test(e3.message), 'no text backend: ' + e3.message);
  const e4 = ai.checkRequest('edit', 'gemini', 12);
  check(e4.message === "Google Gemini can't use more than 9 reference images. OpenAI can. Choose it in Edit › Preferences › Generative AI.", 'reference limit: ' + e4.message);
  check(ai.checkRequest('edit', 'gemini', 3) === null, 'Gemini takes 3 references');
  check(ai.checkRequest('nope', 'openai').message.includes('Unknown'), 'unknown op');
  check(ai.providerFor('text', { genProvider: 'a1111', textProvider: 'anthropic' }) === 'anthropic', 'text uses textProvider');
  check(ai.providerFor('edit', { genProvider: 'gemini', textProvider: 'anthropic' }) === 'gemini', 'edit uses genProvider');
  check(ai.providerFor('edit', { genProvider: 'gemini' }, 'openai') === 'openai', 'a request may name its backend');
}

section('runRequest refusals happen before any call');
{
  const f = stub(() => ({ json: {} }));
  await rejects(ai.runRequest({ op: 'edit', prompt: 'x', image: PNG }, { genProvider: 'stability', stabilityKey: 'k' }, { fetch: f }), /can't edit/, 'edit on Stability');
  await rejects(ai.runRequest({ op: 'edit', prompt: 'x', image: PNG }, { genProvider: 'openai' }, { fetch: f }), /Add your OpenAI API key/, 'missing key');
  await rejects(ai.runRequest({ op: 'edit', prompt: '  ', image: PNG }, { genProvider: 'openai', openaiKey: 'k' }, { fetch: f }), /instruction/, 'empty instruction');
  await rejects(ai.runRequest({ op: 'upscale', scale: 8, image: PNG }, { genProvider: 'stability', stabilityKey: 'k' }, { fetch: f }), /can't upscale by 8x/, 'scale too big');
  check(f.calls.length === 0, 'no request sent');
}

section('a1111 fill, img2img, upscale');
{
  const f = stub((url) => (url.endsWith('/extra-single-image') ? { json: { image: PNG_B64 } } : { json: { images: [PNG_B64, PNG_B64, PNG_B64] } }));
  const s = { genProvider: 'a1111', a1111Url: 'http://127.0.0.1:9999/' };
  const fill = await ai.runRequest({ prompt: 'a cat', count: 2, width: 64, height: 64, image: PNG, maskBW: PNG }, s, { fetch: f });
  check(fill.length === 2 && fill[0][0] === 137, 'fill (no op means fill) returns 2 images');
  check(f.calls[0].url === 'http://127.0.0.1:9999/sdapi/v1/img2img' && body(f.calls[0]).mask === PNG_B64, 'fill sends mask to img2img');
  await ai.runRequest({ op: 'img2img', prompt: 'oil painting', strength: 0.35, image: PNG, width: 64, height: 64 }, s, { fetch: f });
  const b = body(f.calls[1]);
  check(b.denoising_strength === 0.35 && !b.mask && b.prompt === 'oil painting', 'img2img strength, no mask');
  await ai.runRequest({ op: 'img2img', strength: 7, image: PNG }, s, { fetch: f });
  check(body(f.calls[2]).denoising_strength === 1, 'strength clamped to 1');
  const up = await ai.runRequest({ op: 'upscale', scale: 2, image: PNG }, s, { fetch: f });
  check(up.length === 1 && f.calls[3].url.endsWith('/sdapi/v1/extra-single-image') && body(f.calls[3]).upscaling_resize === 2, 'upscale request');
  const bad = stub(() => ({ status: 500, text: 'boom' }));
  await rejects(ai.runRequest({ op: 'img2img', image: PNG }, s, { fetch: bad }), /Stable Diffusion server error 500: boom/, 'server error surfaces');
}

section('Stability img2img and upscale');
{
  const f = stub(() => ({ bytes: PNG }));
  const s = { genProvider: 'stability', stabilityKey: 'sk-stab' };
  const out = await ai.runRequest({ op: 'img2img', prompt: 'p', strength: 0.5, count: 2, image: PNG }, s, { fetch: f });
  check(out.length === 2 && f.calls.length === 2, 'one call per variation');
  const c = f.calls[0];
  check(c.url === 'https://api.stability.ai/v2beta/stable-image/generate/sd3', 'sd3 endpoint');
  check(formEntries(c, 'mode')[0] === 'image-to-image' && formEntries(c, 'strength')[0] === '0.5' && formEntries(c, 'model')[0] === 'sd3.5-large', 'img2img form');
  check(c.init.headers.Authorization === 'Bearer sk-stab', 'bearer key');
  await ai.runRequest({ op: 'upscale', scale: 2, image: PNG }, s, { fetch: f });
  check(f.calls[2].url.endsWith('/v2beta/stable-image/upscale/fast'), 'fast upscaler');
}

section('OpenAI edit with references, and text');
{
  const f = stub((url) => (url.endsWith('/responses')
    ? { json: { output: [{ type: 'reasoning' }, { type: 'message', content: [{ type: 'output_text', text: 'Hello ' }, { type: 'output_text', text: 'there' }] }] } }
    : { json: { data: [{ b64_json: PNG_B64 }] } }));
  const s = { genProvider: 'openai', textProvider: 'openai', openaiKey: 'sk-o' };
  const out = await ai.runRequest({ op: 'edit', prompt: 'make it night', references: [PNG, PNG], width: 1200, height: 800, image: PNG }, s, { fetch: f });
  check(out.length === 1, 'edit returns image');
  const c = f.calls[0];
  check(c.url === 'https://api.openai.com/v1/images/edits', 'edits endpoint');
  check(formEntries(c, 'image[]').length === 3 && formEntries(c, 'mask').length === 0, 'image plus 2 references, no mask');
  check(formEntries(c, 'model')[0] === 'gpt-image-2' && formEntries(c, 'size')[0] === '1536x1024', 'model and size');
  const t = await ai.runRequest({ op: 'text', system: 'Be brief.', messages: [{ role: 'user', content: 'hi' }, { role: 'assistant', content: 'hey' }, { role: 'user', content: 'what is this' }], images: [PNG] }, s, { fetch: f });
  check(t.text === 'Hello there', 'text joined: ' + t.text);
  const tb = body(f.calls[1]);
  check(tb.instructions === 'Be brief.' && tb.model === 'gpt-6.2-astra' && tb.input.length === 3, 'responses body');
  check(tb.input[2].content[1].type === 'input_image' && tb.input[1].content[0].type === 'output_text', 'image on last user turn, assistant as output_text');
}

section('Gemini edit and text');
{
  let n = 0;
  const f = stub((url, init) => {
    const b = JSON.parse(init.body);
    if (b.generationConfig && b.generationConfig.responseModalities) {
      n++;
      return { json: { candidates: [{ content: { parts: [{ text: 'here', thought: false }, { inline_data: { mime_type: 'image/png', data: PNG_B64 } }] } }] } };
    }
    return { json: { candidates: [{ content: { parts: [{ text: 'thinking', thought: true }, { text: 'Answer' }] } }] } };
  });
  const s = { genProvider: 'gemini', textProvider: 'gemini', geminiKey: 'g-key' };
  const out = await ai.runRequest({ op: 'edit', prompt: 'add a hat', count: 2, references: [PNG], image: PNG }, s, { fetch: f });
  check(out.length === 2 && n === 2, 'one call per variation');
  const c = f.calls[0];
  check(c.url === 'https://generativelanguage.googleapis.com/v1/models/gemini-3.1-flash-image:generateContent', 'image model URL ' + c.url);
  check(c.init.headers['x-goog-api-key'] === 'g-key', 'key header');
  const parts = body(c).contents[0].parts;
  check(parts[0].text === 'add a hat' && parts.length === 3 && parts[1].inline_data.data === PNG_B64, 'instruction, image, reference');
  const t = await ai.runRequest({ op: 'text', system: 'S', prompt: 'Q' }, s, { fetch: f });
  check(t.text === 'Answer', 'thought parts dropped');
  check(body(f.calls[2]).systemInstruction.parts[0].text === 'S' && f.calls[2].url.includes('gemini-3.8-flash'), 'text body');
  const blocked = stub(() => ({ json: { promptFeedback: { blockReason: 'SAFETY' } } }));
  await rejects(ai.runRequest({ op: 'edit', prompt: 'x', image: PNG }, s, { fetch: blocked }), /declined the request \(SAFETY\)/, 'blocked prompt');
  const none = stub(() => ({ json: { candidates: [{ content: { parts: [{ text: 'no' }] } }] } }));
  await rejects(ai.runRequest({ op: 'edit', prompt: 'x', image: PNG }, s, { fetch: none }), /returned no image/, 'no image');
}

section('Anthropic text');
{
  const f = stub(() => ({ json: { stop_reason: 'end_turn', content: [{ type: 'thinking', thinking: '' }, { type: 'text', text: 'Done.' }] } }));
  const s = { textProvider: 'anthropic', anthropicKey: 'sk-ant-x' };
  const t = await ai.runRequest({ op: 'text', system: 'Sys', prompt: 'Plan it', images: [PNG] }, s, { fetch: f });
  check(t.text === 'Done.', 'text blocks only');
  const c = f.calls[0];
  const b = body(c);
  check(c.url === 'https://api.anthropic.com/v1/messages' && c.init.headers['x-api-key'] === 'sk-ant-x', 'endpoint and key');
  check(b.model === 'claude-opus-5-5' && b.system === 'Sys' && b.fallbacks === 'default', 'model, system, fallbacks');
  check(c.init.headers['anthropic-beta'] === 'server-side-fallback-2026-07-01', 'fallback beta header');
  check(!('thinking' in b) && !('temperature' in b), 'no thinking or sampling parameters');
  check(b.messages[0].content[0].type === 'image' && b.messages[0].content[1].text === 'Plan it', 'image before text');
  const refused = stub(() => ({ json: { stop_reason: 'refusal', stop_details: { explanation: 'Not allowed.' }, content: [] } }));
  await rejects(ai.runRequest({ op: 'text', prompt: 'x' }, s, { fetch: refused }), /Claude declined the request\. Not allowed\./, 'refusal');
}

section('Local LLM text');
{
  const f = stub(() => ({ json: { choices: [{ message: { content: 'local reply' } }] } }));
  const s = { textProvider: 'localllm', localLlmUrl: 'http://127.0.0.1:1234/v1/' };
  const t = await ai.runRequest({ op: 'text', system: 'S', prompt: 'hi' }, s, { fetch: f });
  check(t.text === 'local reply', 'reply');
  const b = body(f.calls[0]);
  check(f.calls[0].url === 'http://127.0.0.1:1234/v1/chat/completions' && b.messages[0].role === 'system' && b.model === 'llama3.2', 'chat completions body');
  const down = async () => {
    throw new TypeError('fetch failed');
  };
  await rejects(ai.runRequest({ op: 'text', prompt: 'hi' }, s, { fetch: down }), /Could not reach the local LLM server at http:\/\/127\.0\.0\.1:1234\/v1/, 'server down message');
}

console.log(`\n${passes} passed, ${failures} failed`);
if (failures) process.exit(1);
