// Select Subject, Remove Background (through selectSubject) and Select Sky, on device.
import { app } from '../state.js';
import { createCanvas, ctx2d, clamp } from '../util.js';
import { toast } from '../ui/common.js';
import { tf, device, progressCb, friendly } from './runtime.js';

// ---------- Subject segmentation ----------
const models = {};
async function subjectModel(onProgress) {
  const id = app.settings.subjectModel || 'briaai/RMBG-1.4';
  if (models[id]) return models[id];
  const t = await tf();
  const dev = await device();
  const cb = progressCb(onProgress, 'subject');
  let model, processor;
  if (id === 'briaai/RMBG-1.4') {
    model = await t.AutoModel.from_pretrained(id, { config: { model_type: 'custom' }, device: dev, dtype: 'fp32', progress_callback: cb }).catch(async (e) => { if (dev === 'webgpu') return t.AutoModel.from_pretrained(id, { config: { model_type: 'custom' }, device: 'wasm', progress_callback: cb }); throw e; });
    processor = await t.AutoProcessor.from_pretrained(id, { config: { do_normalize: true, do_pad: false, do_rescale: true, do_resize: true, image_mean: [0.5, 0.5, 0.5], feature_extractor_type: 'ImageFeatureExtractor', image_std: [1, 1, 1], resample: 2, rescale_factor: 0.00392156862745098, size: { width: 1024, height: 1024 } }, progress_callback: cb });
  } else {
    model = await t.AutoModel.from_pretrained(id, { device: dev, progress_callback: cb });
    processor = await t.AutoProcessor.from_pretrained(id, { progress_callback: cb });
  }
  return (models[id] = { model, processor });
}
async function segmentSubject(canvas, onProgress) {
  const t = await tf();
  const { model, processor } = await subjectModel(onProgress);
  onProgress && onProgress(0.9, 'Analyzing image…');
  const w = canvas.width, h = canvas.height;
  const id = ctx2d(canvas).getImageData(0, 0, w, h);
  const img = new t.RawImage(new Uint8ClampedArray(id.data), w, h, 4).rgb();
  const { pixel_values } = await processor(img);
  const out = await model({ input: pixel_values });
  const tensor = out.output || out.logits || Object.values(out)[0];
  let m = await t.RawImage.fromTensor(tensor[0].mul(255).to('uint8')).resize(w, h);
  const res = new Uint8Array(w * h);
  const ch = m.channels || 1;
  for (let i = 0; i < res.length; i++) res[i] = m.data[i * ch];
  return res;
}

function sourceCanvas(doc, sampleAll = true) {
  if (sampleAll || !doc.active || !doc.active.canvas) return doc.flatten();
  const c = createCanvas(doc.width, doc.height), L = doc.active, ct = doc.layerContent(L); ctx2d(c).drawImage(ct.canvas, ct.x, ct.y); return c;
}

export async function selectSubject(doc, { region = null, sampleAll = true, onProgress } = {}) {
  try {
    const src = sourceCanvas(doc, sampleAll);
    let r = region ? { x: Math.floor(region.x), y: Math.floor(region.y), w: Math.ceil(region.w), h: Math.ceil(region.h) } : { x: 0, y: 0, w: doc.width, h: doc.height };
    if (region) { const pad = Math.round(Math.max(r.w, r.h) * 0.08); r = { x: Math.max(0, r.x - pad), y: Math.max(0, r.y - pad), w: Math.min(doc.width, r.x + r.w + pad) - Math.max(0, r.x - pad), h: Math.min(doc.height, r.y + r.h + pad) - Math.max(0, r.y - pad) }; }
    const crop = createCanvas(r.w, r.h); ctx2d(crop).drawImage(src, -r.x, -r.y);
    const m = await segmentSubject(crop, onProgress);
    const full = new Uint8Array(doc.width * doc.height);
    for (let y = 0; y < r.h; y++) for (let x = 0; x < r.w; x++) {
      let v = m[y * r.w + x];
      if (region) { const inBox = x + r.x >= region.x && y + r.y >= region.y && x + r.x <= region.x + region.w && y + r.y <= region.y + region.h; if (!inBox) v = 0; }
      full[(y + r.y) * doc.width + x + r.x] = v;
    }
    // tighten soft matte a bit (Photoshop-like crisp edge) while keeping anti-aliasing
    for (let i = 0; i < full.length; i++) { const v = full[i] / 255; full[i] = clamp(Math.round((v - 0.15) / 0.7 * 255), 0, 255); }
    if (!full.some(v => v > 128)) { toast('No subject was found.', 'err'); return null; }
    return full;
  } catch (e) { throw friendly(e); }
}

let skySeg = null;
export async function selectSky(doc, onProgress) {
  try {
    const t = await tf();
    if (!skySeg) skySeg = await t.pipeline('image-segmentation', 'Xenova/segformer-b2-finetuned-ade-512-512', { device: await device(), progress_callback: progressCb(onProgress, 'sky') }).catch(() => t.pipeline('image-segmentation', 'Xenova/segformer-b0-finetuned-ade-512-512', { progress_callback: progressCb(onProgress, 'sky') }));
    onProgress && onProgress(0.9, 'Finding sky…');
    const src = doc.flatten(), w = src.width, h = src.height;
    const s = Math.min(1, 1024 / Math.max(w, h)), sw = Math.round(w * s), sh = Math.round(h * s);
    const small = createCanvas(sw, sh); ctx2d(small).drawImage(src, 0, 0, sw, sh);
    const id = ctx2d(small).getImageData(0, 0, sw, sh);
    const img = new t.RawImage(new Uint8ClampedArray(id.data), sw, sh, 4).rgb();
    const res = await skySeg(img);
    const sky = res.find(r => r.label === 'sky');
    if (!sky) { toast('No sky was found in this image.', 'err'); return null; }
    const m = await sky.mask.resize(w, h);
    const out = new Uint8Array(w * h); const ch = m.channels || 1;
    for (let i = 0; i < out.length; i++) out[i] = m.data[i * ch];
    // soften the edge
    const c = createCanvas(w, h), g = ctx2d(c), im = g.createImageData(w, h);
    for (let i = 0; i < out.length; i++) { im.data[i * 4 + 3] = out[i]; im.data[i * 4] = im.data[i * 4 + 1] = im.data[i * 4 + 2] = 255; }
    g.putImageData(im, 0, 0); const c2 = createCanvas(w, h), g2 = ctx2d(c2); g2.filter = `blur(${Math.max(1, Math.round(Math.max(w, h) / 800))}px)`; g2.drawImage(c, 0, 0);
    const d2 = g2.getImageData(0, 0, w, h).data; for (let i = 0; i < out.length; i++) out[i] = d2[i * 4 + 3];
    return out;
  } catch (e) { throw friendly(e); }
}
