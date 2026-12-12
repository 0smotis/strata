// Timeline (frame animation) commands.
import { D, hasDoc } from './shared.js';
import { app, cmd, defineCommands } from '../state.js';
import { el, createCanvas, ctx2d, cloneCanvas, clamp } from '../util.js';
import { toast, modal, withBusy, sliderRow } from '../ui/common.js';
import { basename } from '../doc/io.js';

// ================= Timeline (frame animation) =================
function captureFrame(d) {
  const f = { delay: 0.1, layers: {} };
  for (const L of d.all()) f.layers[L.id] = { v: L.visible, o: L.opacity, x: L.x, y: L.y, tx: L.tx ? [...L.tx] : null };
  return f;
}
export function applyFrame(d, f) {
  for (const L of d.all()) {
    const s = f.layers[L.id]; if (!s) { continue; }
    L.visible = s.v; L.opacity = s.o;
    if (L.kind === 'pixel' && (L.x !== s.x || L.y !== s.y)) { L.x = s.x; L.y = s.y; }
    if (s.tx && L.tx && L.kind !== 'pixel') L.tx = [...s.tx];
    L.touch();
  }
  d.invalidate();
}
export function syncFrame(d) { if (!d.frames || d.frameIndex == null || d._applyingFrame) return; const f = d.frames[d.frameIndex]; if (!f) return; const nf = captureFrame(d); nf.delay = f.delay; d.frames[d.frameIndex] = nf; }
export function selectFrame(d, k) { d.frameIndex = clamp(k, 0, d.frames.length - 1); d._applyingFrame = true; applyFrame(d, d.frames[d.frameIndex]); d._applyingFrame = false; app.emit('timeline'); }
function renderFrame(d, f) { d._applyingFrame = true; const saved = captureFrame(d); applyFrame(d, f); const c = cloneCanvas(d.render(true)); applyFrame(d, saved); d._applyingFrame = false; d.invalidate(); return c; }
defineCommands({
  timelineCreate: { enabled: hasDoc, run: () => { const d = D(); if (!d.frames) { d.frames = [captureFrame(d)]; d.frameIndex = 0; d.loop = 0; d.commit('Create Frame Animation', 'history'); } app.emit('show-timeline'); app.emit('timeline'); } },
  frameNew: { enabled: () => !!D()?.frames, run: () => { const d = D(); syncFrame(d); const f = captureFrame(d); f.delay = d.frames[d.frameIndex].delay; d.frames.splice(d.frameIndex + 1, 0, f); d.frameIndex++; d.commit('Duplicate Frame', 'history'); app.emit('timeline'); } },
  frameDelete: { enabled: () => D()?.frames?.length > 1, run: () => { const d = D(); d.frames.splice(d.frameIndex, 1); selectFrame(d, Math.min(d.frameIndex, d.frames.length - 1)); d.commit('Delete Frame', 'trash'); } },
  frameDelay: { run: (k, v) => { const d = D(); d.frames[k].delay = v; app.emit('timeline'); } },
  framesFromLayers: { enabled: hasDoc, run: () => {
    const d = D(); const ls = d.layers.filter(l => !l.locks.background && !l.children);
    const bg = d.layers.find(l => l.locks.background);
    d.frames = ls.map(L => { const f = captureFrame(d); for (const id in f.layers) f.layers[id].v = (id === L.id) || (bg && id === bg.id); return f; });
    if (!d.frames.length) d.frames = [captureFrame(d)];
    selectFrame(d, 0); d.commit('Make Frames From Layers', 'history');
  } },
  frameTween: { enabled: () => D()?.frames?.length > 1, run: async () => {
    const d = D(); let n = 5;
    const r = await modal({ title: 'Tween', body: el('div', {}, el('div', { class: 'muted' }, 'Tween from the selected frame to the next frame.'), sliderRow({ label: 'Frames to Add:', value: 5, min: 1, max: 60, onInput: (v) => n = v })) }); if (!r) return;
    const a = d.frames[d.frameIndex], b = d.frames[(d.frameIndex + 1) % d.frames.length]; const out = [];
    for (let k = 1; k <= n; k++) {
      const t = k / (n + 1), f = { delay: a.delay, layers: {} };
      for (const id in a.layers) { const A = a.layers[id], B = b.layers[id] || A; const vis = A.v || B.v; f.layers[id] = { v: vis, o: (A.v ? A.o : 0) * (1 - t) + (B.v ? B.o : 0) * t, x: Math.round(A.x + (B.x - A.x) * t), y: Math.round(A.y + (B.y - A.y) * t), tx: A.tx && B.tx ? A.tx.map((v, i) => v + (B.tx[i] - v) * t) : A.tx }; }
      out.push(f);
    }
    d.frames.splice(d.frameIndex + 1, 0, ...out); d.commit('Tween', 'history'); app.emit('timeline');
  } },
  framePlay: { enabled: () => !!D()?.frames, run: () => {
    const d = D(); if (app._playTimer) { clearTimeout(app._playTimer); app._playTimer = null; app.emit('timeline'); return; }
    let loops = 0;
    const step = () => { let k = d.frameIndex + 1; if (k >= d.frames.length) { k = 0; loops++; if (d.loop && loops >= d.loop) { app._playTimer = null; app.emit('timeline'); return; } } selectFrame(d, k); app._playTimer = setTimeout(step, Math.max(20, d.frames[k].delay * 1000)); };
    app._playTimer = setTimeout(step, d.frames[d.frameIndex].delay * 1000); app.emit('timeline');
  } },
  exportGif: { enabled: () => !!D(), run: async () => {
    const d = D(); if (!d.frames) cmd('timelineCreate');
    const p = await window.host.saveDialog({ title: 'Export Animated GIF', defaultPath: d.name.replace(/\.[^.]+$/, '') + '.gif', filters: [{ name: 'GIF', extensions: ['gif'] }] }); if (!p) return;
    await withBusy('Encoding GIF…', async (prog) => {
      const { GIFEncoder, quantize, applyPalette } = await import('../../vendor/gifenc.js');
      syncFrame(d); const enc = GIFEncoder();
      for (let k = 0; k < d.frames.length; k++) {
        const c = renderFrame(d, d.frames[k]); const id = ctx2d(c).getImageData(0, 0, c.width, c.height);
        const pal = quantize(id.data, 256, { format: 'rgba4444', oneBitAlpha: true }); const idx = applyPalette(id.data, pal, 'rgba4444');
        const ti = pal.findIndex(c => c[3] === 0);
        enc.writeFrame(idx, c.width, c.height, { palette: pal, delay: Math.round(d.frames[k].delay * 1000), repeat: d.loop ? d.loop : 0, transparent: ti >= 0, transparentIndex: Math.max(0, ti) });
        prog((k + 1) / d.frames.length); await new Promise(r => setTimeout(r, 0));
      }
      enc.finish(); await window.host.writeFile(p, enc.bytes());
    });
    toast('Exported ' + basename(p), 'ok');
  } },
  exportVideo: { enabled: () => !!D()?.frames, run: async () => {
    const d = D(); const p = await window.host.saveDialog({ title: 'Render Video', defaultPath: d.name.replace(/\.[^.]+$/, '') + '.webm', filters: [{ name: 'WebM Video', extensions: ['webm'] }] }); if (!p) return;
    await withBusy('Rendering video…', async (prog) => {
      syncFrame(d);
      const c = createCanvas(d.width - (d.width % 2), d.height - (d.height % 2)), g = ctx2d(c);
      const stream = c.captureStream(30); const rec = new MediaRecorder(stream, { mimeType: MediaRecorder.isTypeSupported('video/webm;codecs=vp9') ? 'video/webm;codecs=vp9' : 'video/webm', videoBitsPerSecond: 12e6 });
      const chunks = []; rec.ondataavailable = (e) => chunks.push(e.data);
      const done = new Promise(r => rec.onstop = r);
      rec.start();
      const loops = d.loop || 1;
      for (let L = 0; L < loops; L++) for (let k = 0; k < d.frames.length; k++) { const fc = renderFrame(d, d.frames[k]); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(fc, 0, 0); await new Promise(r => setTimeout(r, Math.max(34, d.frames[k].delay * 1000))); prog((L * d.frames.length + k + 1) / (loops * d.frames.length)); }
      rec.stop(); await done;
      await window.host.writeFile(p, new Uint8Array(await new Blob(chunks).arrayBuffer()));
    });
    toast('Rendered ' + basename(p), 'ok');
  } },
  timelineDelete: { enabled: () => !!D()?.frames, run: () => { const d = D(); d.frames = null; d.frameIndex = null; d.commit('Delete Animation', 'trash'); app.emit('timeline'); } },
});
app.on('doc', (d) => { if (d && !d._frameHook) { d._frameHook = true; d.on('history', () => { if (!d._applyingFrame && d.frames) syncFrame(d); app.emit('timeline'); }); } app.emit('timeline'); });
