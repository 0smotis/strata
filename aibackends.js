// Strata — generative AI backends (main process).
//
// Each backend declares what it can do in BACKENDS[id].caps. A request names an operation:
//   fill     Generative Fill: image + mask + prompt
//   edit     edit the whole image from a typed instruction, optionally with reference images
//   img2img  image to image with a strength (0 keeps the image, 1 replaces it)
//   upscale  generative upscale by a factor
//   text     a text (LLM) request: system prompt + messages, optionally with images
// checkRequest() refuses an operation the chosen backend cannot do, with a message that names
// the backends that can. Nothing here touches Electron, so it runs in Node tests with a stub fetch.
// API keys arrive in `settings` already decrypted by main.js; they are never logged.

const PREFS = 'Edit › Preferences › Generative AI';

// What each operation is called in messages: "<Backend> can't <phrase>."
const OPS = {
  fill: { phrase: 'do Generative Fill', feature: 'Generative Fill' },
  edit: { phrase: 'edit an image from an instruction', feature: 'Editing by instruction' },
  img2img: { phrase: 'do image to image', feature: 'Image to image' },
  upscale: { phrase: 'do generative upscaling', feature: 'Generative upscaling' },
  text: { phrase: 'answer text requests', feature: 'Text requests', plural: true },
};

// kind: 'image' backends are chosen in the Image backend list (genProvider),
// 'text' backends in the Text backend list (textProvider). A backend with both kinds appears in both.
const BACKENDS = {
  a1111: {
    label: 'Local Stable Diffusion (AUTOMATIC1111 / Forge)',
    kinds: ['image'],
    local: true,
    caps: { fill: true, img2img: true, upscale: { scales: [2, 3, 4] } },
  },
  stability: {
    label: 'Stability AI',
    kinds: ['image'],
    key: 'stabilityKey',
    caps: { fill: true, img2img: true, upscale: { scales: [4] } },
  },
  openai: {
    label: 'OpenAI',
    kinds: ['image', 'text'],
    key: 'openaiKey',
    caps: { fill: true, edit: true, references: { max: 15 }, text: { images: true } },
  },
  gemini: {
    label: 'Google Gemini',
    kinds: ['image', 'text'],
    key: 'geminiKey',
    caps: { edit: true, references: { max: 9 }, text: { images: true } },
  },
  anthropic: {
    label: 'Anthropic Claude',
    kinds: ['text'],
    key: 'anthropicKey',
    caps: { text: { images: true } },
  },
  localllm: {
    label: 'Local LLM server (Ollama, LM Studio)',
    kinds: ['text'],
    local: true,
    caps: { text: { images: true } },
  },
};

// Settings keys that hold secrets. main.js encrypts these with safeStorage.
const SECRET_KEYS = ['stabilityKey', 'openaiKey', 'geminiKey', 'anthropicKey'];

const DEFAULTS = {
  a1111Url: 'http://127.0.0.1:7860',
  a1111Upscaler: 'R-ESRGAN 4x+',
  stabilityModel: 'sd3.5-large',
  openaiModel: 'gpt-image-2',
  openaiTextModel: 'gpt-6.2-astra',
  geminiImageModel: 'gemini-3.1-flash-image',
  geminiTextModel: 'gemini-3.8-flash',
  anthropicModel: 'claude-opus-5-5',
  localLlmUrl: 'http://127.0.0.1:11434/v1',
  localLlmModel: 'llama3.2',
  negativePrompt: 'blurry, low quality, watermark, text',
};

const setting = (s, k) => (s && s[k]) || DEFAULTS[k];

// The backend a request goes to: the one it names, or the user's choice for its kind.
function providerFor(op, settings, requested) {
  if (requested) return requested;
  if (op === 'text') return (settings && settings.textProvider) || 'none';
  return (settings && settings.genProvider) || 'none';
}

function can(id, op) {
  const b = BACKENDS[id];
  return !!(b && b.caps[op]);
}

function backendsThatCan(op, refCount = 0) {
  return Object.keys(BACKENDS).filter((id) => can(id, op) && (!refCount || (BACKENDS[id].caps.references && BACKENDS[id].caps.references.max >= refCount)));
}

function listNames(ids) {
  const names = ids.map((id) => BACKENDS[id].label);
  if (names.length <= 1) return names.join('');
  return names.slice(0, -1).join(', ') + ' or ' + names[names.length - 1];
}

// Returns null when the request can run, otherwise { message, needsProvider, op, provider, alternatives }.
// `refCount` is the number of reference images sent with an edit.
function checkRequest(op, provider, refCount = 0) {
  const info = OPS[op];
  if (!info) return { message: 'Unknown generative operation "' + op + '".', op, provider, alternatives: [] };
  const alternatives = backendsThatCan(op, refCount);
  const choose = alternatives.length ? ' ' + listNames(alternatives) + ' can. Choose ' + (alternatives.length > 1 ? 'one' : 'it') + ' in ' + PREFS + '.' : '';
  if (!provider || provider === 'none' || !BACKENDS[provider]) {
    const kind = op === 'text' ? 'a text backend' : 'an image backend';
    return { message: info.feature + (info.plural ? ' need ' : ' needs ') + kind + '.' + (alternatives.length ? ' Choose ' + listNames(alternatives) + ' in ' + PREFS + '.' : ''), needsProvider: true, op, provider, alternatives };
  }
  const b = BACKENDS[provider];
  if (!b.caps[op]) {
    return { message: b.label + " can't " + info.phrase + '.' + choose, needsProvider: true, op, provider, alternatives };
  }
  if (refCount > 0) {
    const max = b.caps.references ? b.caps.references.max : 0;
    if (refCount > max) {
      const what = max ? 'more than ' + max + ' reference image' + (max > 1 ? 's' : '') : 'reference images';
      return { message: b.label + " can't use " + what + '.' + choose, needsProvider: true, op, provider, alternatives };
    }
  }
  return null;
}

// Public description for the renderer (Preferences, feature dialogs). No secrets.
function describeBackends(settings) {
  const out = {};
  for (const [id, b] of Object.entries(BACKENDS)) {
    out[id] = {
      id,
      label: b.label,
      kinds: b.kinds.slice(),
      local: !!b.local,
      caps: JSON.parse(JSON.stringify(b.caps)),
      ready: !b.key || !!(settings && settings[b.key]),
    };
  }
  return { backends: out, ops: Object.fromEntries(Object.entries(OPS).map(([k, v]) => [k, v.feature])), defaults: { ...DEFAULTS } };
}

// ---------- helpers ----------

const b64 = (u8) => Buffer.from(u8).toString('base64');
const fromB64 = (s) => new Uint8Array(Buffer.from(String(s).split(',').pop(), 'base64'));
const pngBlob = (u8) => new Blob([u8], { type: 'image/png' });
const clampCount = (n) => Math.max(1, Math.min(4, n || 1));

async function failWith(r, name) {
  let body = '';
  try {
    body = (await r.text()).slice(0, 300);
  } catch {}
  throw new Error(name + ' error ' + r.status + (body ? ': ' + body : ''));
}

function needKey(settings, id) {
  const b = BACKENDS[id];
  if (b.key && !(settings && settings[b.key])) throw new Error('Add your ' + b.label + ' API key in ' + PREFS + '.');
}

// OpenAI output size: the gpt-image-2 family accepts any size with sides divisible by 16 up to 3840x2160.
function openaiSize(w, h) {
  if (!w || !h) return 'auto';
  return w > h * 1.2 ? '1536x1024' : h > w * 1.2 ? '1024x1536' : '1024x1024';
}

// ---------- operations per backend ----------

const IMPL = {
  a1111: {
    async fill(req, s, f) {
      const base = setting(s, 'a1111Url').replace(/\/$/, '');
      const body = {
        init_images: [b64(req.image)], mask: b64(req.maskBW), prompt: req.prompt || '', negative_prompt: setting(s, 'negativePrompt'),
        denoising_strength: req.prompt ? 1.0 : 0.9, inpainting_fill: 1, inpaint_full_res: false, mask_blur: 4,
        batch_size: clampCount(req.count), n_iter: 1, steps: s.a1111Steps || 28, cfg_scale: 6, width: req.width, height: req.height, sampler_name: s.a1111Sampler || undefined,
      };
      const r = await f(base + '/sdapi/v1/img2img', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      if (!r.ok) await failWith(r, 'Stable Diffusion server');
      const j = await r.json();
      return (j.images || []).slice(0, clampCount(req.count)).map(fromB64);
    },
    async img2img(req, s, f) {
      const base = setting(s, 'a1111Url').replace(/\/$/, '');
      const body = {
        init_images: [b64(req.image)], prompt: req.prompt || '', negative_prompt: setting(s, 'negativePrompt'),
        denoising_strength: strengthOf(req), batch_size: clampCount(req.count), n_iter: 1, steps: s.a1111Steps || 28, cfg_scale: 6,
        width: req.width, height: req.height, sampler_name: s.a1111Sampler || undefined,
      };
      const r = await f(base + '/sdapi/v1/img2img', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      if (!r.ok) await failWith(r, 'Stable Diffusion server');
      const j = await r.json();
      return (j.images || []).slice(0, clampCount(req.count)).map(fromB64);
    },
    async upscale(req, s, f) {
      const base = setting(s, 'a1111Url').replace(/\/$/, '');
      const body = { image: b64(req.image), resize_mode: 0, upscaling_resize: req.scale || 2, upscaler_1: setting(s, 'a1111Upscaler') };
      const r = await f(base + '/sdapi/v1/extra-single-image', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      if (!r.ok) await failWith(r, 'Stable Diffusion server');
      const j = await r.json();
      if (!j.image) throw new Error('The Stable Diffusion server returned no image.');
      return [fromB64(j.image)];
    },
  },

  stability: {
    async fill(req, s, f) {
      const outs = [];
      for (let i = 0; i < clampCount(req.count); i++) {
        const fd = new FormData();
        fd.append('image', pngBlob(req.image), 'image.png');
        fd.append('mask', pngBlob(req.maskBW), 'mask.png');
        fd.append('prompt', req.prompt || 'seamless natural background, matching surroundings');
        fd.append('output_format', 'png');
        fd.append('seed', String(Math.floor(Math.random() * 4294967294)));
        const r = await f('https://api.stability.ai/v2beta/stable-image/edit/inpaint', { method: 'POST', headers: { Authorization: 'Bearer ' + s.stabilityKey, Accept: 'image/*' }, body: fd });
        if (!r.ok) await failWith(r, 'Stability AI');
        outs.push(new Uint8Array(await r.arrayBuffer()));
      }
      return outs;
    },
    async img2img(req, s, f) {
      const outs = [];
      for (let i = 0; i < clampCount(req.count); i++) {
        const fd = new FormData();
        fd.append('image', pngBlob(req.image), 'image.png');
        fd.append('prompt', req.prompt || 'high quality photo');
        fd.append('mode', 'image-to-image');
        fd.append('strength', String(strengthOf(req)));
        fd.append('model', setting(s, 'stabilityModel'));
        fd.append('output_format', 'png');
        fd.append('seed', String(Math.floor(Math.random() * 4294967294)));
        const r = await f('https://api.stability.ai/v2beta/stable-image/generate/sd3', { method: 'POST', headers: { Authorization: 'Bearer ' + s.stabilityKey, Accept: 'image/*' }, body: fd });
        if (!r.ok) await failWith(r, 'Stability AI');
        outs.push(new Uint8Array(await r.arrayBuffer()));
      }
      return outs;
    },
    async upscale(req, s, f) {
      // The Fast Upscaler always returns 4x; the renderer resamples to the size asked for.
      const fd = new FormData();
      fd.append('image', pngBlob(req.image), 'image.png');
      fd.append('output_format', 'png');
      const r = await f('https://api.stability.ai/v2beta/stable-image/upscale/fast', { method: 'POST', headers: { Authorization: 'Bearer ' + s.stabilityKey, Accept: 'image/*' }, body: fd });
      if (!r.ok) await failWith(r, 'Stability AI');
      return [new Uint8Array(await r.arrayBuffer())];
    },
  },

  openai: {
    async fill(req, s, f) {
      const fd = new FormData();
      fd.append('model', setting(s, 'openaiModel'));
      fd.append('image', pngBlob(req.image), 'image.png');
      fd.append('mask', pngBlob(req.maskAlpha), 'mask.png');
      fd.append('prompt', req.prompt || 'Fill the masked area so it blends seamlessly with the surroundings. Remove any object there.');
      fd.append('n', String(clampCount(req.count)));
      fd.append('size', openaiSize(req.width, req.height));
      return openaiImages(fd, s, f);
    },
    async edit(req, s, f) {
      const fd = new FormData();
      fd.append('model', setting(s, 'openaiModel'));
      fd.append('image[]', pngBlob(req.image), 'image.png');
      (req.references || []).forEach((ref, i) => fd.append('image[]', pngBlob(ref), 'reference' + (i + 1) + '.png'));
      fd.append('prompt', req.prompt);
      fd.append('n', String(clampCount(req.count)));
      fd.append('size', openaiSize(req.width, req.height));
      return openaiImages(fd, s, f);
    },
    async text(req, s, f) {
      const input = toMessages(req).map((m) => ({
        role: m.role,
        content: m.role === 'assistant'
          ? [{ type: 'output_text', text: m.text }]
          : [{ type: 'input_text', text: m.text }, ...m.images.map((im) => ({ type: 'input_image', image_url: 'data:image/png;base64,' + b64(im) }))],
      }));
      const body = { model: setting(s, 'openaiTextModel'), input, max_output_tokens: req.maxTokens || 4096 };
      if (req.system) body.instructions = req.system;
      const r = await f('https://api.openai.com/v1/responses', { method: 'POST', headers: { Authorization: 'Bearer ' + s.openaiKey, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      if (!r.ok) await failWith(r, 'OpenAI');
      const j = await r.json();
      const parts = [];
      for (const item of j.output || []) {
        if (item.type !== 'message') continue;
        for (const c of item.content || []) {
          if (c.type === 'output_text' && c.text) parts.push(c.text);
          if (c.type === 'refusal' && c.refusal) throw new Error('OpenAI declined the request: ' + c.refusal);
        }
      }
      if (!parts.length && typeof j.output_text === 'string') parts.push(j.output_text);
      return { text: parts.join('') };
    },
  },

  gemini: {
    async edit(req, s, f) {
      const outs = [];
      const parts = [{ text: req.prompt }, { inline_data: { mime_type: 'image/png', data: b64(req.image) } }];
      for (const ref of req.references || []) parts.push({ inline_data: { mime_type: 'image/png', data: b64(ref) } });
      // One call returns one image, so run the call once per variation.
      for (let i = 0; i < clampCount(req.count); i++) {
        const j = await geminiCall(setting(s, 'geminiImageModel'), { contents: [{ role: 'user', parts }], generationConfig: { responseModalities: ['TEXT', 'IMAGE'] } }, s, f);
        const img = geminiParts(j).find((p) => p.inlineData && !p.thought);
        if (img) outs.push(fromB64(img.inlineData.data));
      }
      if (!outs.length) throw new Error('Google Gemini returned no image. Try rewording the instruction.');
      return outs;
    },
    async text(req, s, f) {
      const contents = toMessages(req).map((m) => ({
        role: m.role === 'assistant' ? 'model' : 'user',
        parts: [{ text: m.text }, ...m.images.map((im) => ({ inline_data: { mime_type: 'image/png', data: b64(im) } }))],
      }));
      const body = { contents, generationConfig: { maxOutputTokens: req.maxTokens || 4096 } };
      if (req.system) body.systemInstruction = { parts: [{ text: req.system }] };
      const j = await geminiCall(setting(s, 'geminiTextModel'), body, s, f);
      return { text: geminiParts(j).filter((p) => p.text && !p.thought).map((p) => p.text).join('') };
    },
  },

  anthropic: {
    async text(req, s, f) {
      const messages = toMessages(req).map((m) => ({
        role: m.role,
        content: m.role === 'assistant'
          ? m.text
          : [...m.images.map((im) => ({ type: 'image', source: { type: 'base64', media_type: 'image/png', data: b64(im) } })), { type: 'text', text: m.text }],
      }));
      // fallbacks: "default" lets the API re-run a declined request on another model inside the same call.
      const body = { model: setting(s, 'anthropicModel'), max_tokens: req.maxTokens || 16000, messages, fallbacks: 'default' };
      if (req.system) body.system = req.system;
      const r = await f('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: { 'x-api-key': s.anthropicKey, 'anthropic-version': '2023-06-01', 'anthropic-beta': 'server-side-fallback-2026-07-01', 'content-type': 'application/json' },
        body: JSON.stringify(body),
      });
      if (!r.ok) await failWith(r, 'Anthropic');
      const j = await r.json();
      if (j.stop_reason === 'refusal') throw new Error('Claude declined the request.' + (j.stop_details && j.stop_details.explanation ? ' ' + j.stop_details.explanation : ''));
      return { text: (j.content || []).filter((c) => c.type === 'text').map((c) => c.text).join('') };
    },
  },

  localllm: {
    async text(req, s, f) {
      // OpenAI-compatible Chat Completions, which Ollama, LM Studio and llama.cpp's server all offer.
      const base = setting(s, 'localLlmUrl').replace(/\/$/, '');
      const messages = [];
      if (req.system) messages.push({ role: 'system', content: req.system });
      for (const m of toMessages(req)) {
        if (m.role === 'assistant' || !m.images.length) messages.push({ role: m.role, content: m.text });
        else messages.push({ role: m.role, content: [{ type: 'text', text: m.text }, ...m.images.map((im) => ({ type: 'image_url', image_url: { url: 'data:image/png;base64,' + b64(im) } }))] });
      }
      let r;
      try {
        r = await f(base + '/chat/completions', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ model: setting(s, 'localLlmModel'), messages, max_tokens: req.maxTokens || 4096, stream: false }) });
      } catch (e) {
        throw new Error('Could not reach the local LLM server at ' + base + '. Start Ollama or LM Studio, or check the address in ' + PREFS + '.');
      }
      if (!r.ok) await failWith(r, 'Local LLM server');
      const j = await r.json();
      return { text: (j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content) || '' };
    },
  },
};

function strengthOf(req) {
  const v = Number(req.strength);
  return Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : 0.6;
}

// Normalises a text request to [{ role, text, images }]. `prompt` is shorthand for one user message;
// `images` attach to the last user message.
function toMessages(req) {
  let list = Array.isArray(req.messages) && req.messages.length ? req.messages : [{ role: 'user', content: req.prompt || '' }];
  list = list.map((m) => ({ role: m.role === 'assistant' ? 'assistant' : 'user', text: String(m.content ?? m.text ?? ''), images: [] }));
  if (req.images && req.images.length) {
    for (let i = list.length - 1; i >= 0; i--) {
      if (list[i].role === 'user') {
        list[i].images = req.images;
        break;
      }
    }
  }
  return list;
}

async function openaiImages(fd, s, f) {
  const r = await f('https://api.openai.com/v1/images/edits', { method: 'POST', headers: { Authorization: 'Bearer ' + s.openaiKey }, body: fd });
  if (!r.ok) await failWith(r, 'OpenAI');
  const j = await r.json();
  return (j.data || []).map((d) => fromB64(d.b64_json));
}

async function geminiCall(model, body, s, f) {
  const url = 'https://generativelanguage.googleapis.com/v1/models/' + encodeURIComponent(model) + ':generateContent';
  const r = await f(url, { method: 'POST', headers: { 'x-goog-api-key': s.geminiKey, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  if (!r.ok) await failWith(r, 'Google Gemini');
  const j = await r.json();
  const fb = j.promptFeedback && j.promptFeedback.blockReason;
  if (fb) throw new Error('Google Gemini declined the request (' + fb + ').');
  return j;
}

// Response parts, with REST's inline_data normalised to inlineData.
function geminiParts(j) {
  const c = j.candidates && j.candidates[0];
  const parts = (c && c.content && c.content.parts) || [];
  return parts.map((p) => (p.inline_data && !p.inlineData ? { ...p, inlineData: p.inline_data } : p));
}

// Runs one request. Returns an array of image bytes, or { text } for op 'text'.
// `deps.fetch` replaces the global fetch (tests).
async function runRequest(req, settings, deps = {}) {
  const s = settings || {};
  const op = req.op || 'fill';
  const provider = providerFor(op, s, req.provider);
  const refs = op === 'edit' ? (req.references || []).length : 0;
  const problem = checkRequest(op, provider, refs);
  if (problem) throw new Error(problem.message);
  if (op === 'edit' && !(req.prompt && req.prompt.trim())) throw new Error('Type an instruction first.');
  if (op === 'upscale') {
    const scales = BACKENDS[provider].caps.upscale.scales;
    if (!scales.some((x) => x >= (req.scale || 2))) throw new Error(BACKENDS[provider].label + " can't upscale by " + req.scale + 'x.');
  }
  needKey(s, provider);
  const f = deps.fetch || fetch;
  return IMPL[provider][op](req, s, f);
}

module.exports = { BACKENDS, OPS, SECRET_KEYS, DEFAULTS, PREFS, providerFor, checkRequest, backendsThatCan, describeBackends, runRequest };
