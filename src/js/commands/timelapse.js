// Timelapse (P1.17): record the canvas as the document changes, then export the recording as an MP4.
//
// Recording keeps one JPEG frame per visible edit in memory, on the document (`doc.timelapse`).
// Edits that change nothing visible (selections, renames) add no frame, and idle time is never recorded.
// Export encodes the frames with WebCodecs (H.264, or VP9 when H.264 is unavailable) and muxes them
// with engine/mp4.js.
import { D } from './shared.js';
import { app, cmd, defineCommands } from '../state.js';
import { createCanvas, ctx2d } from '../util.js';
import { toast, withBusy, confirmBox } from '../ui/common.js';
import { basename } from '../doc/io.js';
import { muxMP4 } from '../engine/mp4.js';
import {
  fitVideoSize,
  planTimelapse,
  thinFrames,
  sameThumb,
  timelapseBitrate,
  TIMELAPSE_DEFAULT_SPEED,
} from '../engine/timelapse.js';

const TIMESCALE = 90000;
const THUMB = 24;
const SETTINGS_KEY = 'strata.timelapse';

// ---------- settings (shared by every document) ----------
function loadSettings() {
  const s = { res: 2560, quality: 'high', recordAll: false, speed: TIMELAPSE_DEFAULT_SPEED };
  try {
    Object.assign(s, JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}'));
  } catch {
    // keep the defaults
  }
  return s;
}
app.timelapse = loadSettings();

export function setTimelapseSetting(key, value) {
  app.timelapse[key] = value;
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(app.timelapse));
  } catch {
    // settings are a convenience; ignore storage errors
  }
  if (key === 'recordAll' && value) {
    for (const d of app.docs) startRecording(d);
  }
  app.emit('timelapse');
}

// ---------- recording ----------
function stateOf(d) {
  if (!d.timelapse) d.timelapse = { recording: false, frames: [], thumb: null, pending: false };
  return d.timelapse;
}

export function timelapseInfo(d) {
  const tl = d?.timelapse;
  return { recording: !!tl?.recording, count: tl?.frames.length || 0 };
}

function startRecording(d) {
  const tl = stateOf(d);
  if (tl.recording) return;
  tl.recording = true;
  scheduleCapture(d);
  app.emit('timelapse');
}

function stopRecording(d) {
  const tl = stateOf(d);
  if (!tl.recording) return;
  tl.recording = false;
  app.emit('timelapse');
}

function scheduleCapture(d) {
  const tl = stateOf(d);
  if (!tl.recording || tl.pending) return;
  tl.pending = true;
  // Let the edit finish rendering, and fold bursts of history events into one frame.
  setTimeout(() => {
    tl.pending = false;
    captureFrame(d).catch((e) => console.error('Timelapse capture failed', e));
  }, 40);
}

async function captureFrame(d) {
  const tl = stateOf(d);
  if (!tl.recording || !app.docs.includes(d)) return;
  const comp = d.render();
  const { width, height } = fitVideoSize(comp.width, comp.height, app.timelapse.res);
  const c = createCanvas(width, height);
  const g = ctx2d(c);
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, width, height);
  g.imageSmoothingQuality = 'high';
  g.drawImage(comp, 0, 0, width, height);

  const t = createCanvas(THUMB, THUMB);
  const tg = ctx2d(t);
  tg.drawImage(c, 0, 0, THUMB, THUMB);
  const thumb = tg.getImageData(0, 0, THUMB, THUMB).data;
  if (tl.frames.length && sameThumb(thumb, tl.thumb)) return;
  tl.thumb = thumb;

  const blob = await new Promise((resolve) => c.toBlob(resolve, 'image/jpeg', 0.92));
  if (!blob) return;
  tl.frames.push({ blob, w: width, h: height });
  tl.frames = thinFrames(tl.frames);
  app.emit('timelapse');
}

function hookDoc(d) {
  if (!d || d._timelapseHook) return;
  d._timelapseHook = true;
  stateOf(d);
  d.on('history', () => scheduleCapture(d));
  if (app.timelapse.recordAll) startRecording(d);
}
app.on('doc', (d) => {
  hookDoc(d);
  app.emit('timelapse');
});

// ---------- export ----------
const CODECS = [
  { codec: 'avc1.640033', kind: 'avc' },
  { codec: 'avc1.4D4033', kind: 'avc' },
  { codec: 'avc1.42E033', kind: 'avc' },
  { codec: 'vp09.00.51.08', kind: 'vp9' },
];

async function pickEncoderConfig(width, height, bitrate, latencyMode) {
  if (typeof VideoEncoder === 'undefined') return null;
  for (const c of CODECS) {
    const config = { codec: c.codec, width, height, bitrate, framerate: 30, latencyMode };
    if (c.kind === 'avc') config.avc = { format: 'avc' };
    try {
      const r = await VideoEncoder.isConfigSupported(config);
      if (r.supported) return { config: r.config || config, kind: c.kind };
    } catch {
      // try the next codec
    }
  }
  return null;
}

async function encodeFrames(frames, speed, quality, latencyMode, prog) {
  const last = frames[frames.length - 1];
  const width = last.w;
  const height = last.h;
  const picked = await pickEncoderConfig(width, height, timelapseBitrate(width, height, quality), latencyMode);
  if (!picked) throw new Error('This computer cannot encode MP4 video (no H.264 or VP9 encoder is available).');

  const plan = planTimelapse(frames.length, speed, TIMESCALE);
  const startTicks = [];
  let acc = 0;
  for (const dur of plan.durations) {
    startTicks.push(acc);
    acc += dur;
  }
  const totalTicks = acc;
  const toMicros = (ticks) => Math.round((ticks * 1e6) / TIMESCALE);

  const chunks = [];
  let description = null;
  let failure = null;
  const encoder = new VideoEncoder({
    output: (chunk, meta) => {
      const data = new Uint8Array(chunk.byteLength);
      chunk.copyTo(data);
      chunks.push({ data, key: chunk.type === 'key', ts: chunk.timestamp });
      const desc = meta?.decoderConfig?.description;
      if (desc && !description) {
        description = desc instanceof ArrayBuffer ? new Uint8Array(desc.slice(0)) : new Uint8Array(desc.buffer.slice(desc.byteOffset, desc.byteOffset + desc.byteLength));
      }
    },
    error: (e) => {
      failure = e;
    },
  });
  encoder.configure(picked.config);

  const canvas = createCanvas(width, height);
  const g = ctx2d(canvas);
  g.imageSmoothingQuality = 'high';
  for (let i = 0; i < frames.length; i++) {
    if (failure) break;
    const f = frames[i];
    const bmp = await createImageBitmap(f.blob);
    g.fillStyle = '#000000';
    g.fillRect(0, 0, width, height);
    // A frame recorded before a crop or canvas resize is fitted inside the final size.
    const s = Math.min(width / bmp.width, height / bmp.height);
    const dw = Math.round(bmp.width * s);
    const dh = Math.round(bmp.height * s);
    g.drawImage(bmp, Math.round((width - dw) / 2), Math.round((height - dh) / 2), dw, dh);
    bmp.close();
    const vf = new VideoFrame(canvas, { timestamp: toMicros(startTicks[i]), duration: toMicros(plan.durations[i]) });
    encoder.encode(vf, { keyFrame: i % 60 === 0 });
    vf.close();
    while (encoder.encodeQueueSize > 4 && !failure) await new Promise((r) => setTimeout(r, 5));
    prog(((i + 1) / frames.length) * 0.95);
  }
  if (!failure) await encoder.flush().catch((e) => { failure = e; });
  try {
    encoder.close();
  } catch {
    // already closed after an error
  }
  if (failure) throw failure;
  if (!chunks.length) throw new Error('The video encoder produced no frames.');

  // Durations come from the chunk timestamps, so a frame the encoder dropped just lengthens the one before.
  for (let i = 1; i < chunks.length; i++) {
    if (chunks[i].ts <= chunks[i - 1].ts) return { reordered: true };
  }
  const ticksOf = (us) => Math.round((us * TIMESCALE) / 1e6);
  const samples = chunks.map((c, i) => {
    const start = ticksOf(c.ts);
    const end = i + 1 < chunks.length ? ticksOf(chunks[i + 1].ts) : totalTicks;
    return { data: c.data, key: c.key, duration: Math.max(1, end - start) };
  });
  samples[0].key = true;
  return {
    bytes: muxMP4({
      codec: picked.kind,
      width,
      height,
      timescale: TIMESCALE,
      description,
      vp9: { profile: 0, level: 51, bitDepth: 8 },
      samples,
    }),
    seconds: totalTicks / TIMESCALE,
  };
}

// Encode a document's recording. Returns { bytes, seconds }.
export async function renderTimelapse(d, speed, quality, prog = () => {}) {
  const frames = d.timelapse?.frames || [];
  if (!frames.length) throw new Error('Nothing has been recorded for this document.');
  let r = await encodeFrames(frames, speed, quality, 'quality', prog);
  // Encoders that reorder frames (B-frames) need composition offsets this muxer does not write; ask for none.
  if (r.reordered) r = await encodeFrames(frames, speed, quality, 'realtime', prog);
  if (r.reordered) throw new Error('The video encoder returned frames out of order.');
  prog(1);
  return r;
}

const hasRecording = () => (D()?.timelapse?.frames.length || 0) > 0;

defineCommands({
  timelapseStart: {
    enabled: () => !!D() && !D().timelapse?.recording,
    run: () => {
      startRecording(D());
    },
  },
  timelapseStop: {
    enabled: () => !!D()?.timelapse?.recording,
    run: () => {
      stopRecording(D());
    },
  },
  timelapseToggle: {
    enabled: () => !!D(),
    run: () => {
      const d = D();
      if (stateOf(d).recording) stopRecording(d);
      else startRecording(d);
    },
  },
  timelapseDelete: {
    enabled: hasRecording,
    run: async (opts = {}) => {
      const d = D();
      if (!opts.force && !(await confirmBox('Delete the timelapse recorded for "' + d.name + '"? This cannot be undone.', 'Delete', 'Timelapse'))) return;
      const tl = stateOf(d);
      tl.frames = [];
      tl.thumb = null;
      if (tl.recording) scheduleCapture(d);
      app.emit('timelapse');
    },
  },
  timelapseExport: {
    enabled: hasRecording,
    run: async () => {
      const d = D();
      const { exportTimelapseDialog } = await import('../ui/dialogs/timelapse.js');
      const speed = await exportTimelapseDialog(d);
      if (speed == null) return;
      setTimelapseSetting('speed', speed);
      const p = await window.host.saveDialog({
        title: 'Export Timelapse',
        defaultPath: d.name.replace(/\.[^.]+$/, '') + ' Timelapse.mp4',
        filters: [{ name: 'MP4 Video', extensions: ['mp4'] }],
      });
      if (!p) return;
      try {
        await withBusy('Exporting timelapse…', async (prog) => {
          const r = await renderTimelapse(d, speed, app.timelapse.quality, prog);
          await window.host.writeFile(p, r.bytes);
        });
        toast('Exported ' + basename(p), 'ok');
      } catch (e) {
        console.warn('Timelapse export failed', e);
        toast('Could not export the timelapse. ' + (e?.message || e), 'err', 7000);
      }
    },
  },
});
