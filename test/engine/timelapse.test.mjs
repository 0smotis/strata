// Node tests for src/js/engine/mp4.js and src/js/engine/timelapse.js (Timelapse, P1.17)
// Run: node test/engine/timelapse.test.mjs
import { muxMP4, readBoxes, durationRuns } from '../../src/js/engine/mp4.js';
import {
  fitVideoSize, planTimelapse, editsPerSecond, thinFrames, sameThumb, timelapseBitrate, formatDuration,
  TIMELAPSE_SPEEDS, TIMELAPSE_END_HOLD, TIMELAPSE_MAX_FRAMES,
} from '../../src/js/engine/timelapse.js';

let failures = 0;
let passes = 0;
const check = (c, msg) => {
  if (c) passes++;
  else {
    failures++;
    console.log('  FAIL:', msg);
  }
};
const section = (s) => console.log('-', s);
const throws = (fn) => {
  try {
    fn();
    return false;
  } catch {
    return true;
  }
};

// Find a box by path, for example ['moov', 'trak', 'mdia', 'minf', 'stbl', 'stsz'].
function find(tree, path) {
  let list = tree;
  let b = null;
  for (const t of path) {
    b = list.find((x) => x.type === t);
    if (!b) return null;
    list = b.children || [];
  }
  return b;
}
const u32 = (bytes, o) => ((bytes[o] << 24) | (bytes[o + 1] << 16) | (bytes[o + 2] << 8) | bytes[o + 3]) >>> 0;
const u16 = (bytes, o) => (bytes[o] << 8) | bytes[o + 1];
const type4 = (bytes, o) => String.fromCharCode(bytes[o], bytes[o + 1], bytes[o + 2], bytes[o + 3]);

// Fake samples: the muxer does not look inside them.
function samples(n, { keyEvery = 3, dur = 3000, sizeBase = 50 } = {}) {
  const out = [];
  for (let i = 0; i < n; i++) {
    const data = new Uint8Array(sizeBase + i * 7);
    data.fill(i & 0xff);
    out.push({ data, key: i % keyEvery === 0, duration: dur + (i === n - 1 ? 1000 : 0) });
  }
  return out;
}
const AVCC = Uint8Array.of(1, 0x64, 0, 0x33, 0xff, 0xe1, 0, 4, 0x67, 0x64, 0, 0x33, 1, 0, 4, 0x68, 0xee, 0x3c, 0x80);

// ------------------------------------------------------------ durationRuns
section('durationRuns');
{
  const r = durationRuns([5, 5, 5, 7, 5, 5]);
  check(r.length === 3, 'three runs');
  check(r[0].count === 3 && r[0].delta === 5 && r[1].count === 1 && r[1].delta === 7 && r[2].count === 2, 'run contents');
  check(durationRuns([]).length === 0, 'empty list has no runs');
}

// ------------------------------------------------------------ muxMP4 (H.264)
section('muxMP4 H.264 structure');
{
  const ss = samples(10);
  const bytes = muxMP4({ codec: 'avc', width: 1920, height: 1080, timescale: 90000, description: AVCC, samples: ss });
  const tree = readBoxes(bytes);
  check(tree.map((b) => b.type).join(',') === 'ftyp,moov,mdat', 'top level is ftyp, moov, mdat (fast start)');
  check(tree.reduce((s, b) => s + b.size, 0) === bytes.length, 'boxes cover the whole file');
  check(type4(bytes, 8) === 'isom', 'major brand isom');
  const ftyp = tree[0];
  const brands = [];
  for (let o = ftyp.start + 16; o < ftyp.start + ftyp.size; o += 4) brands.push(type4(bytes, o));
  check(brands.includes('avc1') && brands.includes('mp41'), 'compatible brands include avc1 and mp41');

  const totalDur = ss.reduce((s, x) => s + x.duration, 0);
  const mvhd = find(tree, ['moov', 'mvhd']);
  check(u32(bytes, mvhd.start + 20) === 90000, 'mvhd timescale');
  check(u32(bytes, mvhd.start + 24) === totalDur, 'mvhd duration is the sum of sample durations');
  const tkhd = find(tree, ['moov', 'trak', 'tkhd']);
  check(u32(bytes, tkhd.start + 84) === 1920 * 65536 && u32(bytes, tkhd.start + 88) === 1080 * 65536, 'tkhd width and height (16.16)');
  const mdhd = find(tree, ['moov', 'trak', 'mdia', 'mdhd']);
  check(u32(bytes, mdhd.start + 24) === totalDur, 'mdhd duration');
  const hdlr = find(tree, ['moov', 'trak', 'mdia', 'hdlr']);
  check(type4(bytes, hdlr.start + 16) === 'vide', 'handler is vide');

  const stbl = ['moov', 'trak', 'mdia', 'minf', 'stbl'];
  const stsd = find(tree, [...stbl, 'stsd']);
  const entry = stsd.start + 16;
  check(type4(bytes, entry + 4) === 'avc1', 'sample entry is avc1');
  check(u16(bytes, entry + 32) === 1920 && u16(bytes, entry + 34) === 1080, 'sample entry width and height');
  const avcCAt = entry + 8 + 78;
  check(type4(bytes, avcCAt + 4) === 'avcC' && u32(bytes, avcCAt) === AVCC.length + 8, 'avcC follows the visual sample entry');
  check(bytes.slice(avcCAt + 8, avcCAt + 8 + AVCC.length).every((v, i) => v === AVCC[i]), 'avcC holds the description bytes');

  const stts = find(tree, [...stbl, 'stts']);
  check(u32(bytes, stts.start + 12) === 2, 'stts has two runs (equal frames, longer last frame)');
  check(u32(bytes, stts.start + 16) === 9 && u32(bytes, stts.start + 20) === 3000, 'stts first run');
  check(u32(bytes, stts.start + 24) === 1 && u32(bytes, stts.start + 28) === 4000, 'stts last run');

  const stss = find(tree, [...stbl, 'stss']);
  const keyCount = u32(bytes, stss.start + 12);
  const keys = [];
  for (let i = 0; i < keyCount; i++) keys.push(u32(bytes, stss.start + 16 + i * 4));
  check(keys.join(',') === '1,4,7,10', 'stss lists the key frames, 1-based');

  const stsz = find(tree, [...stbl, 'stsz']);
  check(u32(bytes, stsz.start + 16) === 10, 'stsz sample count');
  let sizesOk = true;
  for (let i = 0; i < 10; i++) if (u32(bytes, stsz.start + 20 + i * 4) !== ss[i].data.length) sizesOk = false;
  check(sizesOk, 'stsz sample sizes');

  const stco = find(tree, [...stbl, 'stco']);
  const off = u32(bytes, stco.start + 16);
  const mdat = tree[2];
  check(off === mdat.start + 8, 'stco points at the first byte of mdat data');
  let o = off;
  let dataOk = true;
  for (const s of ss) {
    for (let i = 0; i < s.data.length; i++) if (bytes[o + i] !== s.data[i]) dataOk = false;
    o += s.data.length;
  }
  check(dataOk && o === bytes.length, 'mdat holds every sample in order');
}

section('muxMP4 all key frames omits stss');
{
  const ss = samples(4, { keyEvery: 1 });
  const bytes = muxMP4({ codec: 'avc', width: 64, height: 64, timescale: 1000, description: AVCC, samples: ss });
  const tree = readBoxes(bytes);
  check(!find(tree, ['moov', 'trak', 'mdia', 'minf', 'stbl', 'stss']), 'no stss when every sample is a key frame');
}

// ------------------------------------------------------------ muxMP4 (VP9)
section('muxMP4 VP9');
{
  const bytes = muxMP4({ codec: 'vp9', width: 2560, height: 1440, timescale: 90000, vp9: { profile: 0, level: 51, bitDepth: 8 }, samples: samples(3) });
  const tree = readBoxes(bytes);
  const stsd = find(tree, ['moov', 'trak', 'mdia', 'minf', 'stbl', 'stsd']);
  const entry = stsd.start + 16;
  check(type4(bytes, entry + 4) === 'vp09', 'sample entry is vp09');
  const vpcC = entry + 8 + 78;
  check(type4(bytes, vpcC + 4) === 'vpcC', 'vpcC box present');
  check(bytes[vpcC + 8] === 1, 'vpcC is version 1');
  check(bytes[vpcC + 12] === 0 && bytes[vpcC + 13] === 51, 'vpcC profile and level');
  check(bytes[vpcC + 14] >> 4 === 8, 'vpcC bit depth 8');
}

// ------------------------------------------------------------ muxMP4 errors
section('muxMP4 rejects bad input');
{
  const ok = { codec: 'avc', width: 16, height: 16, timescale: 1000, description: AVCC, samples: samples(2) };
  check(throws(() => muxMP4({ ...ok, samples: [] })), 'no samples');
  check(throws(() => muxMP4({ ...ok, codec: 'hevc' })), 'unknown codec');
  check(throws(() => muxMP4({ ...ok, description: null })), 'H.264 without avcC');
  check(throws(() => muxMP4({ ...ok, samples: [{ data: new Uint8Array(4), key: false, duration: 10 }] })), 'first sample not a key frame');
  check(throws(() => muxMP4({ ...ok, samples: [{ data: new Uint8Array(4), key: true, duration: 0 }] })), 'zero duration');
  check(throws(() => muxMP4({ ...ok, samples: [{ data: new Uint8Array(4), key: true, duration: 1.5 }] })), 'fractional duration');
  check(throws(() => muxMP4({ ...ok, width: 0 })), 'zero width');
  check(throws(() => readBoxes(Uint8Array.of(0, 0, 0, 99, 0x66, 0x74, 0x79, 0x70))), 'readBoxes rejects a box past the end');
}

// ------------------------------------------------------------ fitVideoSize
section('fitVideoSize');
{
  let s = fitVideoSize(4000, 2250, 1920);
  check(s.width === 1920 && s.height === 1080, '16:9 document scales to 1920 × 1080');
  s = fitVideoSize(3000, 4000, 2560);
  check(s.width === 1920 && s.height === 2560, 'portrait: long edge is the resolution');
  s = fitVideoSize(801, 601, 2560);
  check(s.width === 800 && s.height === 600, 'never enlarged, sides made even');
  s = fitVideoSize(5000, 1, 1920);
  check(s.width === 1920 && s.height === 2, 'sides are at least 2');
  s = fitVideoSize(2561, 1441, 2560);
  check(s.width % 2 === 0 && s.height % 2 === 0 && s.width <= 2560, 'odd sizes made even and inside the limit');
}

// ------------------------------------------------------------ planTimelapse
section('planTimelapse');
{
  check(editsPerSecond(1) === TIMELAPSE_SPEEDS[0] && editsPerSecond(10) === TIMELAPSE_SPEEDS[9], 'speed ends map to the table ends');
  check(editsPerSecond(0) === TIMELAPSE_SPEEDS[0] && editsPerSecond(99) === TIMELAPSE_SPEEDS[9], 'speed is clamped');
  for (let k = 1; k < TIMELAPSE_SPEEDS.length; k++) check(TIMELAPSE_SPEEDS[k] > TIMELAPSE_SPEEDS[k - 1], 'speeds increase at ' + k);
  const p = planTimelapse(10, 10, 90000);
  check(p.durations.length === 10, 'one duration per frame');
  check(p.durations[0] === 3000, 'quick speed: 30 edits a second at 90 kHz is 3000 ticks');
  check(p.durations[9] === 3000 + TIMELAPSE_END_HOLD * 90000, 'last frame holds the finished image');
  check(Math.abs(p.seconds - (10 / 30 + TIMELAPSE_END_HOLD)) < 1e-9, 'total length in seconds');
  const slow = planTimelapse(10, 1);
  check(slow.seconds > p.seconds, 'a relaxed speed makes a longer video');
  check(planTimelapse(0, 5).durations.length === 0 && planTimelapse(0, 5).seconds === 0, 'no frames, no video');
  check(planTimelapse(7, 4).durations.every((d) => Number.isInteger(d) && d > 0), 'durations are positive whole ticks');
}

// ------------------------------------------------------------ thinFrames
section('thinFrames');
{
  const list = Array.from({ length: 10 }, (_, i) => i);
  check(thinFrames(list, 20) === list, 'short list unchanged');
  const t = thinFrames(list, 6);
  check(t.length <= 6, 'thinned to the limit');
  check(t[0] === 0 && t[t.length - 1] === 9, 'first and newest frames kept');
  for (let k = 1; k < t.length; k++) check(t[k] > t[k - 1], 'order kept at ' + k);
  const big = Array.from({ length: TIMELAPSE_MAX_FRAMES + 1 }, (_, i) => i);
  const tb = thinFrames(big);
  check(tb.length <= TIMELAPSE_MAX_FRAMES && tb[tb.length - 1] === TIMELAPSE_MAX_FRAMES, 'default limit');
}

// ------------------------------------------------------------ sameThumb, bitrate, format
section('sameThumb, timelapseBitrate, formatDuration');
{
  const a = new Uint8ClampedArray([10, 20, 30, 255, 40, 50, 60, 255]);
  check(sameThumb(a, new Uint8ClampedArray(a)), 'identical thumbnails are the same');
  check(sameThumb(a, new Uint8ClampedArray([11, 21, 29, 255, 40, 50, 62, 255])), 'small noise is ignored');
  check(!sameThumb(a, new Uint8ClampedArray([10, 20, 30, 255, 40, 50, 90, 255])), 'a visible change is not the same');
  check(!sameThumb(a, null) && !sameThumb(a, new Uint8ClampedArray(4)), 'missing or different size is not the same');
  const hi = timelapseBitrate(1920, 1080, 'high');
  const md = timelapseBitrate(1920, 1080, 'medium');
  const lo = timelapseBitrate(1920, 1080, 'low');
  check(hi > md && md > lo, 'quality orders the bitrate');
  check(timelapseBitrate(16, 16, 'low') >= 250000, 'bitrate floor for tiny videos');
  check(formatDuration(0) === '0:00' && formatDuration(65.4) === '1:05' && formatDuration(600) === '10:00', 'm:ss formatting');
}

console.log(`\n${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
