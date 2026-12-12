// Generative features that call a backend: Generative Fill and Expand, and the shared calls later
// features build on (edit by instruction, image to image, upscale, text requests).
// The backends themselves run in the main process (aibackends.js) behind window.host.generate.
// Each backend declares what it can do; a call it cannot do fails before any work with a message
// that names the backends that can, and carries needsProvider so the caller can offer Preferences.
import { createCanvas, ctx2d, canvasToBytes, bytesToImage, alphaBounds } from '../util.js';
import { removeObject } from './remove.js';

// ---------- backend capabilities ----------

let described = null;

// { backends: { id: { label, kinds, local, caps, ready } }, ops, defaults }. Cached until Preferences change.
export async function backendInfo({ refresh = false } = {}) {
  if (!described || refresh) described = await window.host.aiBackends();
  return described;
}

export function forgetBackendInfo() {
  described = null;
}

// The ids of the backends that can run `op` (with `refCount` reference images for 'edit').
export async function backendsThatCan(op, refCount = 0) {
  const { backends } = await backendInfo();
  return Object.values(backends).filter((b) => b.caps[op] && (!refCount || (b.caps.references && b.caps.references.max >= refCount))).map((b) => b.id);
}

// null when the chosen backend (or `provider`) can run `op`; otherwise { message, needsProvider, alternatives }.
export async function checkCapability(op, { provider, refCount = 0 } = {}) {
  return window.host.aiCheck(op, provider, refCount);
}

export function needsProviderError(message) {
  return Object.assign(new Error(message), { needsProvider: true });
}

// Errors from the main process arrive as "Error invoking remote method 'ai:generate': Error: …".
function cleanError(e) {
  const m = String((e && e.message) || e).replace(/^Error invoking remote method '[^']+':\s*(Error:\s*)?/, '');
  const out = new Error(m);
  if (e && e.needsProvider) out.needsProvider = true;
  return out;
}

async function callBackend(req) {
  const refCount = req.op === 'edit' ? (req.references || []).length : 0;
  const problem = await checkCapability(req.op, { provider: req.provider, refCount });
  if (problem) throw needsProviderError(problem.message);
  try {
    return await window.host.generate(req);
  } catch (e) {
    throw cleanError(e);
  }
}

// ---------- canvas helpers ----------

// Scales a canvas so its long side is at most `max` and both sides are multiples of `step`.
function fitCanvas(src, max = 1024, step = 16) {
  const s = Math.min(1, max / Math.max(src.width, src.height));
  const w = Math.max(step, Math.round((src.width * s) / step) * step);
  const h = Math.max(step, Math.round((src.height * s) / step) * step);
  if (w === src.width && h === src.height) return src;
  const c = createCanvas(w, h);
  const g = ctx2d(c);
  g.imageSmoothingQuality = 'high';
  g.drawImage(src, 0, 0, w, h);
  return c;
}

// Decodes PNG bytes from a backend into a canvas of exactly w x h.
async function toCanvas(bytes, w, h) {
  const im = await bytesToImage(bytes, 'image/png');
  const c = createCanvas(w || im.width, h || im.height);
  const g = ctx2d(c);
  g.imageSmoothingQuality = 'high';
  g.drawImage(im, 0, 0, c.width, c.height);
  return c;
}

// ---------- shared calls for later features ----------

// Edit the whole image from an instruction. `references` are extra canvases (style, objects, people).
// Resolves to `count` canvases the size of `canvas`.
export async function editImage(canvas, prompt, { references = [], count = 1, provider, onProgress } = {}) {
  if (!prompt || !prompt.trim()) throw new Error('Type an instruction first.');
  const problem = await checkCapability('edit', { provider, refCount: references.length });
  if (problem) throw needsProviderError(problem.message);
  const src = fitCanvas(canvas);
  const refs = [];
  for (const r of references) refs.push(await canvasToBytes(fitCanvas(r)));
  onProgress && onProgress(0.2, 'Generating…');
  const outs = await callBackend({ op: 'edit', provider, prompt, count, width: src.width, height: src.height, image: await canvasToBytes(src), references: refs });
  if (!outs.length) throw new Error('The backend returned no images.');
  const res = [];
  for (const b of outs) res.push(await toCanvas(b, canvas.width, canvas.height));
  return res;
}

// Image to image. strength 0 keeps the image, 1 replaces it.
export async function imageToImage(canvas, prompt, { strength = 0.6, count = 1, provider, onProgress } = {}) {
  const src = fitCanvas(canvas, 1024, 8);
  onProgress && onProgress(0.2, 'Generating…');
  const outs = await callBackend({ op: 'img2img', provider, prompt: prompt || '', strength, count, width: src.width, height: src.height, image: await canvasToBytes(src) });
  if (!outs.length) throw new Error('The backend returned no images.');
  const res = [];
  for (const b of outs) res.push(await toCanvas(b, canvas.width, canvas.height));
  return res;
}

// Generative upscale. Resolves to one canvas of exactly scale x the input size.
export async function upscaleImage(canvas, scale = 2, { provider, onProgress } = {}) {
  onProgress && onProgress(0.2, 'Upscaling…');
  const outs = await callBackend({ op: 'upscale', provider, scale, width: canvas.width, height: canvas.height, image: await canvasToBytes(canvas) });
  if (!outs.length) throw new Error('The backend returned no image.');
  return toCanvas(outs[0], Math.round(canvas.width * scale), Math.round(canvas.height * scale));
}

// A text (LLM) request. messages: [{ role: 'user' | 'assistant', content }]. `images` are canvases
// attached to the last user message. Resolves to the reply text.
export async function textRequest({ system = '', messages, prompt, images = [], maxTokens, provider } = {}) {
  const imgs = [];
  for (const c of images) imgs.push(await canvasToBytes(fitCanvas(c, 1568, 1)));
  const r = await callBackend({ op: 'text', provider, system, messages, prompt, images: imgs, maxTokens });
  return (r && r.text) || '';
}

// ---------- Generative Fill and Expand ----------

export async function generativeFill(doc, prompt, { count = 3, onProgress } = {}) {
  if (!doc.selection) throw new Error('Make a selection first.');
  const sb = doc.selBounds || alphaBounds(doc.selection);
  const pad = Math.round(Math.max(48, Math.max(sb.w, sb.h) * 0.3));
  const r = { x: Math.max(0, sb.x - pad), y: Math.max(0, sb.y - pad) }; r.w = Math.min(doc.width, sb.x + sb.w + pad) - r.x; r.h = Math.min(doc.height, sb.y + sb.h + pad) - r.y;
  const flat = doc.flatten();
  const crop = createCanvas(r.w, r.h); ctx2d(crop).drawImage(flat, -r.x, -r.y);
  const selC = createCanvas(r.w, r.h); ctx2d(selC).drawImage(doc.selection, -r.x, -r.y);
  const sd = ctx2d(selC).getImageData(0, 0, r.w, r.h).data, mask = new Uint8Array(r.w * r.h);
  for (let i = 0; i < mask.length; i++) mask[i] = sd[i * 4 + 3] > 16 ? 255 : 0;
  const problem = await checkCapability('fill');
  const variants = [];
  if (problem) {
    if (prompt && prompt.trim()) throw needsProviderError(problem.message + ' Leave the prompt empty to remove or fill using local AI.');
    const id = ctx2d(crop).getImageData(0, 0, r.w, r.h);
    const res = await removeObject(id, mask, onProgress);
    const c = createCanvas(r.w, r.h); ctx2d(c).putImageData(new ImageData(new Uint8ClampedArray(res), r.w, r.h), 0, 0);
    variants.push(c);
  } else {
    // scale to provider-friendly size
    const s = Math.min(1, 1024 / Math.max(r.w, r.h)), gw = Math.max(64, Math.round(r.w * s / 8) * 8), gh = Math.max(64, Math.round(r.h * s / 8) * 8);
    const gi = createCanvas(gw, gh), gg = ctx2d(gi); gg.imageSmoothingQuality = 'high'; gg.drawImage(crop, 0, 0, gw, gh);
    const mbw = createCanvas(gw, gh), mg = ctx2d(mbw); mg.fillStyle = '#000'; mg.fillRect(0, 0, gw, gh);
    const mtmp = createCanvas(r.w, r.h), mt = ctx2d(mtmp), mid = mt.createImageData(r.w, r.h); for (let i = 0; i < mask.length; i++) { mid.data[i * 4] = mid.data[i * 4 + 1] = mid.data[i * 4 + 2] = 255; mid.data[i * 4 + 3] = mask[i]; } mt.putImageData(mid, 0, 0);
    mg.filter = 'blur(2px)'; mg.drawImage(mtmp, 0, 0, gw, gh); mg.filter = 'none';
    const ma = createCanvas(gw, gh), mag = ctx2d(ma); mag.drawImage(gi, 0, 0); mag.globalCompositeOperation = 'destination-out'; mag.drawImage(mtmp, 0, 0, gw, gh);
    onProgress && onProgress(0.2, 'Generating…');
    const outs = await callBackend({ op: 'fill', prompt, count, width: gw, height: gh, image: await canvasToBytes(gi), maskBW: await canvasToBytes(mbw), maskAlpha: await canvasToBytes(ma) });
    for (const bytes of outs) {
      const im = await bytesToImage(bytes, 'image/png');
      const c = createCanvas(r.w, r.h), g = ctx2d(c); g.imageSmoothingQuality = 'high'; g.drawImage(im, 0, 0, r.w, r.h);
      variants.push(c);
    }
    if (!variants.length) throw new Error('The provider returned no images.');
  }
  return { rect: r, variants, prompt };
}

