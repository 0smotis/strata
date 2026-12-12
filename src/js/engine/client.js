// Promise wrapper around the inpainting worker (falls back to main thread if workers fail).
let worker = null, seq = 1;
const pending = new Map();
function getWorker() {
  if (worker) return worker;
  try {
    worker = new Worker(new URL('./inpaint.worker.js', import.meta.url), { type: 'module' });
    worker.onmessage = ({ data }) => {
      const p = pending.get(data.id); if (!p) return;
      if (data.progress != null && !('ok' in data)) { p.onProgress && p.onProgress(data.progress); return; }
      pending.delete(data.id);
      data.ok ? p.resolve(data.result) : p.reject(new Error(data.error || 'Retouch failed'));
    };
    worker.onerror = (e) => { console.error('inpaint worker error', e); for (const p of pending.values()) p.reject(new Error('Retouch worker crashed')); pending.clear(); worker = null; };
  } catch (e) { console.warn('worker unavailable', e); worker = null; }
  return worker;
}
export async function retouch(op, args, onProgress) {
  const w = getWorker();
  if (!w) return runLocal(op, args, onProgress);
  const id = seq++;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject, onProgress });
    const transfer = [];
    w.postMessage({ id, op, args }, transfer);
  });
}

// Main-thread fallback when workers are unavailable.
async function runLocal(op, args, onProgress) {
  const m = await import('./inpaint.js');
  const o = { ...(args.opts || {}), onProgress };
  switch (op) {
    case 'heal': return m.heal(args.target, args.source, args.mask, args.opts);
    case 'inpaint': return m.inpaint(args.img, args.mask, o);
    case 'spotHeal': return m.spotHeal(args.img, args.mask, o);
    case 'findSourceOffset': return m.findSourceOffset(args.img, args.mask, args.opts);
    case 'patchHeal': return m.patchHeal(args.img, args.mask, args.sx, args.sy, args.opts);
    case 'contentAwarePatch': return m.contentAwarePatch(args.img, args.mask, args.sx, args.sy, o);
    case 'contentAwareFill': return m.contentAwareFill(args.img, args.mask, o);
    case 'contentAwareScale': { const r = await import('./retarget.js'); return r.contentAwareScale(args.img, args.width, args.height, o); }
    default: throw new Error(`retouch: unknown op "${op}"`);
  }
}
