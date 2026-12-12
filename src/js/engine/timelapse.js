// Timelapse planning maths (P1.17). Pure: no DOM, no globals.

// Resolutions offered in the Timelapse panel: the long edge of the video in pixels.
export const TIMELAPSE_RESOLUTIONS = [
  { value: 2560, label: '2K (2560)' },
  { value: 1920, label: '1080p (1920)' },
];

export const TIMELAPSE_QUALITIES = [
  { value: 'high', label: 'High' },
  { value: 'medium', label: 'Medium' },
  { value: 'low', label: 'Low' },
];

// Speed slider positions 1 (relaxed) to 10 (quick): recorded edits shown per second of video.
export const TIMELAPSE_SPEEDS = [1, 2, 3, 4, 6, 8, 10, 15, 20, 30];
export const TIMELAPSE_DEFAULT_SPEED = 6;

// How long the finished image stays on screen at the end, in seconds.
export const TIMELAPSE_END_HOLD = 1.5;

// Most frames kept for one document. Past this, every other frame is dropped (the newest is always kept).
export const TIMELAPSE_MAX_FRAMES = 3000;

// The video size for a document of w × h at a resolution setting: the long edge is at most `res`,
// the image is never enlarged, and both sides are even (H.264 needs 4:2:0 whole macroblock pairs).
export function fitVideoSize(w, h, res) {
  const s = Math.min(1, res / Math.max(w, h));
  const even = (v) => Math.max(2, Math.floor((v * s) / 2) * 2);
  return { width: even(w), height: even(h) };
}

export function editsPerSecond(speed) {
  const k = Math.min(TIMELAPSE_SPEEDS.length, Math.max(1, Math.round(speed))) - 1;
  return TIMELAPSE_SPEEDS[k];
}

// Durations (in timescale ticks) for `count` recorded frames at a speed setting.
// The last frame also holds for TIMELAPSE_END_HOLD seconds. Returns { durations, seconds }.
export function planTimelapse(count, speed, timescale = 90000) {
  if (count <= 0) return { durations: [], seconds: 0 };
  const per = Math.max(1, Math.round(timescale / editsPerSecond(speed)));
  const durations = new Array(count).fill(per);
  durations[count - 1] += Math.round(TIMELAPSE_END_HOLD * timescale);
  const total = durations.reduce((a, b) => a + b, 0);
  return { durations, seconds: total / timescale };
}

// Target bitrate in bits per second for a quality setting, as if the video ran at 30 frames a second.
export function timelapseBitrate(width, height, quality) {
  const bpp = quality === 'low' ? 0.04 : quality === 'medium' ? 0.08 : 0.15;
  return Math.round(Math.max(250000, width * height * 30 * bpp));
}

// Drop every other frame until the list fits `max`, always keeping the first and the newest.
export function thinFrames(frames, max = TIMELAPSE_MAX_FRAMES) {
  let out = frames;
  while (out.length > max && out.length > 2) {
    const last = out[out.length - 1];
    out = out.filter((_, i) => i % 2 === 0);
    if (out[out.length - 1] !== last) out.push(last);
  }
  return out;
}

// True when two small RGBA thumbnails (same size) look the same, so an edit that changed nothing
// visible (a selection, a layer rename) does not add a frame. `tol` is the largest per-channel difference ignored.
export function sameThumb(a, b, tol = 2) {
  if (!a || !b || a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (Math.abs(a[i] - b[i]) > tol) return false;
  }
  return true;
}

// "m:ss" for a length in seconds.
export function formatDuration(seconds) {
  const s = Math.round(seconds);
  return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
}
