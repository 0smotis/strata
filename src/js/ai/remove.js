// Remove tool and empty-prompt Generative Fill: LaMa on device, with Content-Aware Fill as fallback.
import { createCanvas, ctx2d } from '../util.js';
import { retouch } from '../engine/client.js';
import { toast } from '../ui/common.js';
import { base, device, fetchCached } from './runtime.js';

// ---------- LaMa object removal ----------
let ort = null, lama = null, lamaFailed = false;
const LAMA_URL = 'https://huggingface.co/Carve/LaMa-ONNX/resolve/main/lama_fp32.onnx';
async function lamaSession(onProgress) {
  if (lama) return lama;
  if (!ort) { ort = await import(base + 'ort/ort.all.min.mjs'); ort.env.wasm.wasmPaths = base + 'ort/'; }
  const bytes = await fetchCached(LAMA_URL, onProgress, 'Remove Tool (LaMa)');
  const eps = (await device()) === 'webgpu' ? ['webgpu', 'wasm'] : ['wasm'];
  lama = await ort.InferenceSession.create(bytes, { executionProviders: eps, graphOptimizationLevel: 'all' });
  return lama;
}
export async function removeObject(img /*ImageData*/, mask /*Uint8Array*/, onProgress) {
  const W = img.width, H = img.height;
  if (!lamaFailed) {
    try {
      const sess = await lamaSession(onProgress);
      onProgress && onProgress(0.95, 'Removing…');
      const S = 512;
      const src = createCanvas(W, H); ctx2d(src).putImageData(img, 0, 0);
      const sc = createCanvas(S, S), sg = ctx2d(sc); sg.imageSmoothingQuality = 'high'; sg.drawImage(src, 0, 0, S, S);
      const mc = createCanvas(W, H), mg = ctx2d(mc), mid = mg.createImageData(W, H); for (let i = 0; i < mask.length; i++) mid.data[i * 4 + 3] = mask[i]; mg.putImageData(mid, 0, 0);
      const ms = createCanvas(S, S), msg = ctx2d(ms); msg.drawImage(mc, 0, 0, S, S);
      const pd = sg.getImageData(0, 0, S, S).data, md = msg.getImageData(0, 0, S, S).data;
      const imT = new Float32Array(3 * S * S), mT = new Float32Array(S * S);
      for (let i = 0; i < S * S; i++) { imT[i] = pd[i * 4] / 255; imT[S * S + i] = pd[i * 4 + 1] / 255; imT[2 * S * S + i] = pd[i * 4 + 2] / 255; mT[i] = md[i * 4 + 3] > 20 ? 1 : 0; }
      const names = sess.inputNames;
      const feeds = { [names[0]]: new ort.Tensor('float32', imT, [1, 3, S, S]), [names[1]]: new ort.Tensor('float32', mT, [1, 1, S, S]) };
      const out = await sess.run(feeds);
      const o = out[sess.outputNames[0]].data;
      let mx = 0; for (let i = 0; i < 2000; i++) mx = Math.max(mx, o[i * 37 % o.length]);
      const k = mx > 2 ? 1 : 255;
      const oc = createCanvas(S, S), og = ctx2d(oc), oid = og.createImageData(S, S);
      for (let i = 0; i < S * S; i++) { oid.data[i * 4] = o[i] * k; oid.data[i * 4 + 1] = o[S * S + i] * k; oid.data[i * 4 + 2] = o[2 * S * S + i] * k; oid.data[i * 4 + 3] = 255; }
      og.putImageData(oid, 0, 0);
      const back = createCanvas(W, H), bg = ctx2d(back); bg.imageSmoothingQuality = 'high'; bg.drawImage(oc, 0, 0, W, H);
      const bd = bg.getImageData(0, 0, W, H).data, res = new Uint8ClampedArray(img.data);
      for (let i = 0; i < mask.length; i++) if (mask[i]) { const j = i * 4; res[j] = bd[j]; res[j + 1] = bd[j + 1]; res[j + 2] = bd[j + 2]; res[j + 3] = 255; }
      // add back fine grain lost by the 512px model pass
      if (Math.max(W, H) > 700) { try { const det = await retouch('inpaint', { img: { data: new Uint8ClampedArray(img.data), width: W, height: H }, mask, opts: {} }); return blendDetail(res, det, mask, W, H); } catch { } }
      return res;
    } catch (e) {
      console.warn('LaMa unavailable, falling back to Content-Aware', e);
      lamaFailed = true;
      toast('AI Remove model unavailable — using Content-Aware instead.', '', 4000);
    }
  }
  return retouch('inpaint', { img: { data: img.data, width: W, height: H }, mask, opts: {} }, (f) => onProgress && onProgress(f, 'Content-Aware Fill…'));
}
// Use LaMa's structure + PatchMatch's high-frequency texture
function blendDetail(lamaRes, pm, mask, W, H) {
  const blur = (arr) => { const c = createCanvas(W, H), g = ctx2d(c); g.putImageData(new ImageData(new Uint8ClampedArray(arr), W, H), 0, 0); const b = createCanvas(W, H), bg = ctx2d(b); bg.filter = 'blur(3px)'; bg.drawImage(c, 0, 0); return bg.getImageData(0, 0, W, H).data; };
  const bl = blur(lamaRes), bp = blur(pm), out = new Uint8ClampedArray(lamaRes);
  for (let i = 0; i < mask.length; i++) if (mask[i]) { const j = i * 4; for (let c = 0; c < 3; c++) out[j + c] = bl[j + c] + (pm[j + c] - bp[j + c]) * 0.8; }
  return out;
}
