// Shared loading helpers for the on-device AI features: Transformers.js, ONNX Runtime Web,
// device choice, download progress, the model cache and friendly download errors.
import { app } from '../state.js';

export const base = new URL('../../vendor/', import.meta.url).href;
let T = null;
export async function tf() {
  if (T) return T;
  T = await import(base + 'transformers/transformers.min.js');
  T.env.allowLocalModels = false;
  T.env.useBrowserCache = true;
  T.env.backends.onnx.wasm.wasmPaths = base + 'transformers/';
  return T;
}
export const device = async () => (app.settings.useGPU !== false && navigator.gpu && (await navigator.gpu.requestAdapter().catch(() => null))) ? 'webgpu' : 'wasm';
export function progressCb(onProgress, label) {
  const files = {};
  return (p) => {
    if (p.status === 'progress' && p.total) { files[p.file] = [p.loaded, p.total]; const L = Object.values(files).reduce((a, [l]) => a + l, 0), Tt = Object.values(files).reduce((a, [, t]) => a + t, 0); onProgress && onProgress(L / Tt, `Downloading ${label} model… ${(L / 1048576).toFixed(0)}/${(Tt / 1048576).toFixed(0)} MB`); }
  };
}
export function friendly(e) {
  const m = String(e && e.message || e);
  if (/fetch|network|Failed to load|ERR_|404|403/i.test(m)) return new Error('Could not download the AI model. Check your internet connection (models download once from huggingface.co, then work offline).');
  return e instanceof Error ? e : new Error(m);
}

// Downloads a model file once and keeps it in the browser cache.
export async function fetchCached(url, onProgress, label) {
  let cache = null;
  try { cache = await caches.open('strata-models'); const hit = await cache.match(url); if (hit) return new Uint8Array(await hit.arrayBuffer()); } catch {}
  const r = await fetch(url);
  if (!r.ok) throw new Error('download failed ' + r.status);
  const total = Number(r.headers.get('content-length')) || 0, reader = r.body.getReader(), chunks = []; let got = 0;
  for (;;) { const { done, value } = await reader.read(); if (done) break; chunks.push(value); got += value.length; onProgress && total && onProgress(got / total, `Downloading ${label} model… ${(got / 1048576).toFixed(0)}/${(total / 1048576).toFixed(0)} MB`); }
  const buf = new Uint8Array(got); let o = 0; for (const c of chunks) { buf.set(c, o); o += c.length; }
  try { await cache?.put(url, new Response(buf)); } catch {}
  return buf;
}
