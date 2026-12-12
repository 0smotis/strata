// Minimal MP4 (ISO BMFF) muxer for one video track.
//
// Pure: no DOM, no globals. Runs in Node, a Web Worker or the renderer.
// Takes encoded samples (for example EncodedVideoChunk bytes from WebCodecs) and returns
// the bytes of a "fast start" .mp4 file: ftyp, then moov, then one mdat holding every sample.
//
// Supported codecs:
//   'avc' : H.264. `description` is the avcC record (WebCodecs decoderConfig.description with avc.format 'avc').
//   'vp9' : VP9. A vpcC box is written from `vp9` ({ profile, level, bitDepth }); `description` is ignored.
//
// Samples may have any duration (variable frame rate). Used by Timelapse (P1.17); P5.1 can reuse it.

const MAX_U32 = 0xffffffff;

// ---------- byte writer ----------
class Writer {
  constructor() {
    this.parts = [];
    this.size = 0;
  }
  bytes(b) {
    this.parts.push(b);
    this.size += b.length;
  }
  u8(v) {
    this.bytes(Uint8Array.of(v & 0xff));
  }
  u16(v) {
    this.bytes(Uint8Array.of((v >>> 8) & 0xff, v & 0xff));
  }
  i16(v) {
    this.u16(v < 0 ? v + 0x10000 : v);
  }
  u24(v) {
    this.bytes(Uint8Array.of((v >>> 16) & 0xff, (v >>> 8) & 0xff, v & 0xff));
  }
  u32(v) {
    this.bytes(Uint8Array.of((v >>> 24) & 0xff, (v >>> 16) & 0xff, (v >>> 8) & 0xff, v & 0xff));
  }
  ascii(s) {
    const b = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i) & 0x7f;
    this.bytes(b);
  }
  zeros(n) {
    this.bytes(new Uint8Array(n));
  }
  done() {
    const out = new Uint8Array(this.size);
    let o = 0;
    for (const p of this.parts) {
      out.set(p, o);
      o += p.length;
    }
    return out;
  }
}

// A box: 4-byte size, 4-byte type, then the content written by fill(w).
function box(type, fill) {
  const w = new Writer();
  fill(w);
  const body = w.done();
  const out = new Writer();
  out.u32(body.length + 8);
  out.ascii(type);
  out.bytes(body);
  return out.done();
}

// A full box: a box whose content starts with version (1 byte) and flags (3 bytes).
function fullBox(type, version, flags, fill) {
  return box(type, (w) => {
    w.u8(version);
    w.u24(flags);
    fill(w);
  });
}

const MATRIX = [0x00010000, 0, 0, 0, 0x00010000, 0, 0, 0, 0x40000000];

function writeMatrix(w) {
  for (const v of MATRIX) w.u32(v);
}

// ---------- sample tables ----------
// Run-length encode the durations for stts.
export function durationRuns(durations) {
  const runs = [];
  for (const d of durations) {
    const last = runs[runs.length - 1];
    if (last && last.delta === d) last.count++;
    else runs.push({ count: 1, delta: d });
  }
  return runs;
}

function sampleEntry(opts) {
  const { codec, width, height } = opts;
  const type = codec === 'vp9' ? 'vp09' : 'avc1';
  return box(type, (w) => {
    w.zeros(6); // reserved
    w.u16(1); // data_reference_index
    w.u16(0); // pre_defined
    w.u16(0); // reserved
    w.zeros(12); // pre_defined
    w.u16(width);
    w.u16(height);
    w.u32(0x00480000); // 72 dpi horizontal
    w.u32(0x00480000); // 72 dpi vertical
    w.u32(0); // reserved
    w.u16(1); // frame_count
    const name = new Uint8Array(32);
    const label = 'Strata';
    name[0] = label.length;
    for (let i = 0; i < label.length; i++) name[i + 1] = label.charCodeAt(i);
    w.bytes(name); // compressorname (Pascal string, 32 bytes)
    w.u16(0x0018); // depth
    w.i16(-1); // pre_defined
    if (codec === 'vp9') {
      const v = opts.vp9 || {};
      w.bytes(fullBox('vpcC', 1, 0, (b) => {
        b.u8(v.profile ?? 0);
        b.u8(v.level ?? 51);
        const bitDepth = v.bitDepth ?? 8;
        const chroma = 1; // 4:2:0 colocated with luma (0) or vertical (1); 1 is what encoders give for 4:2:0
        b.u8(((bitDepth & 0x0f) << 4) | ((chroma & 0x07) << 1) | 0); // video_full_range_flag = 0
        b.u8(1); // colour_primaries: BT.709
        b.u8(1); // transfer_characteristics: BT.709
        b.u8(1); // matrix_coefficients: BT.709
        b.u16(0); // codecInitializationDataSize
      }));
    } else {
      if (!opts.description || !opts.description.length) throw new Error('MP4: H.264 needs the avcC description');
      w.bytes(box('avcC', (b) => b.bytes(opts.description)));
    }
    // Colour information: BT.709, limited range (what WebCodecs encoders produce from sRGB canvases).
    w.bytes(box('colr', (b) => {
      b.ascii('nclx');
      b.u16(1);
      b.u16(1);
      b.u16(1);
      b.u8(0);
    }));
    w.bytes(box('pasp', (b) => {
      b.u32(1);
      b.u32(1);
    }));
  });
}

function buildMoov(opts, samples, mdatDataOffset) {
  const { width, height, timescale } = opts;
  const duration = samples.reduce((s, x) => s + x.duration, 0);
  if (duration > MAX_U32) throw new Error('MP4: video is too long');

  const mvhd = fullBox('mvhd', 0, 0, (w) => {
    w.u32(0); // creation_time
    w.u32(0); // modification_time
    w.u32(timescale);
    w.u32(duration);
    w.u32(0x00010000); // rate 1.0
    w.u16(0x0100); // volume 1.0
    w.zeros(10); // reserved
    writeMatrix(w);
    w.zeros(24); // pre_defined
    w.u32(2); // next_track_ID
  });

  const tkhd = fullBox('tkhd', 0, 3, (w) => {
    w.u32(0);
    w.u32(0);
    w.u32(1); // track_ID
    w.u32(0); // reserved
    w.u32(duration);
    w.zeros(8);
    w.u16(0); // layer
    w.u16(0); // alternate_group
    w.u16(0); // volume (0 for video)
    w.u16(0);
    writeMatrix(w);
    w.u32(width * 0x10000);
    w.u32(height * 0x10000);
  });

  const mdhd = fullBox('mdhd', 0, 0, (w) => {
    w.u32(0);
    w.u32(0);
    w.u32(timescale);
    w.u32(duration);
    w.u16(0x55c4); // language 'und'
    w.u16(0);
  });

  const hdlr = fullBox('hdlr', 0, 0, (w) => {
    w.u32(0);
    w.ascii('vide');
    w.zeros(12);
    w.ascii('VideoHandler');
    w.u8(0);
  });

  const vmhd = fullBox('vmhd', 0, 1, (w) => {
    w.u16(0);
    w.zeros(6);
  });

  const dinf = box('dinf', (w) => {
    w.bytes(fullBox('dref', 0, 0, (b) => {
      b.u32(1);
      b.bytes(fullBox('url ', 0, 1, () => {}));
    }));
  });

  const stsd = fullBox('stsd', 0, 0, (w) => {
    w.u32(1);
    w.bytes(sampleEntry(opts));
  });

  const runs = durationRuns(samples.map((s) => s.duration));
  const stts = fullBox('stts', 0, 0, (w) => {
    w.u32(runs.length);
    for (const r of runs) {
      w.u32(r.count);
      w.u32(r.delta);
    }
  });

  const keys = [];
  samples.forEach((s, i) => {
    if (s.key) keys.push(i + 1);
  });
  const stss = keys.length === samples.length ? null : fullBox('stss', 0, 0, (w) => {
    w.u32(keys.length);
    for (const k of keys) w.u32(k);
  });

  // Every sample in one chunk.
  const stsc = fullBox('stsc', 0, 0, (w) => {
    w.u32(1);
    w.u32(1); // first_chunk
    w.u32(samples.length); // samples_per_chunk
    w.u32(1); // sample_description_index
  });

  const stsz = fullBox('stsz', 0, 0, (w) => {
    w.u32(0); // sample_size: sizes follow
    w.u32(samples.length);
    for (const s of samples) w.u32(s.data.length);
  });

  const stco = fullBox('stco', 0, 0, (w) => {
    w.u32(1);
    w.u32(mdatDataOffset);
  });

  const stbl = box('stbl', (w) => {
    for (const b of [stsd, stts, stss, stsc, stsz, stco]) if (b) w.bytes(b);
  });
  const minf = box('minf', (w) => {
    w.bytes(vmhd);
    w.bytes(dinf);
    w.bytes(stbl);
  });
  const mdia = box('mdia', (w) => {
    w.bytes(mdhd);
    w.bytes(hdlr);
    w.bytes(minf);
  });
  const trak = box('trak', (w) => {
    w.bytes(tkhd);
    w.bytes(mdia);
  });
  return box('moov', (w) => {
    w.bytes(mvhd);
    w.bytes(trak);
  });
}

// Build an .mp4 file.
//   opts.codec       'avc' or 'vp9'
//   opts.width, opts.height   coded size in pixels
//   opts.timescale   ticks per second for durations (for example 90000)
//   opts.description avcC bytes (H.264 only)
//   opts.vp9         { profile, level, bitDepth } (VP9 only)
//   opts.samples     [{ data: Uint8Array, duration: ticks, key: boolean }] in decode order; the first must be a key frame
// Returns a Uint8Array.
export function muxMP4(opts) {
  const { width, height, timescale, samples } = opts;
  if (opts.codec !== 'avc' && opts.codec !== 'vp9') throw new Error('MP4: unsupported codec ' + opts.codec);
  if (!(width > 0 && height > 0 && width <= 0xffff && height <= 0xffff)) throw new Error('MP4: bad frame size');
  if (!(timescale > 0)) throw new Error('MP4: bad timescale');
  if (!samples || !samples.length) throw new Error('MP4: no samples');
  if (!samples[0].key) throw new Error('MP4: the first sample must be a key frame');
  for (const s of samples) {
    if (!(s.duration > 0) || !Number.isInteger(s.duration)) throw new Error('MP4: sample durations must be positive whole ticks');
  }

  const brands = opts.codec === 'vp9' ? ['isom', 'iso2', 'vp09', 'mp41'] : ['isom', 'iso2', 'avc1', 'mp41'];
  const ftyp = box('ftyp', (w) => {
    w.ascii('isom');
    w.u32(0x200);
    for (const b of brands) w.ascii(b);
  });

  const dataSize = samples.reduce((s, x) => s + x.data.length, 0);
  // moov's size does not depend on the offset value (stco is fixed width), so build it once to measure.
  const probe = buildMoov(opts, samples, 0);
  const mdatDataOffset = ftyp.length + probe.length + 8;
  if (mdatDataOffset + dataSize > MAX_U32) throw new Error('MP4: video is larger than 4 GB');
  const moov = buildMoov(opts, samples, mdatDataOffset);

  const out = new Uint8Array(ftyp.length + moov.length + 8 + dataSize);
  let o = 0;
  out.set(ftyp, o);
  o += ftyp.length;
  out.set(moov, o);
  o += moov.length;
  const size = dataSize + 8;
  out[o] = (size >>> 24) & 0xff;
  out[o + 1] = (size >>> 16) & 0xff;
  out[o + 2] = (size >>> 8) & 0xff;
  out[o + 3] = size & 0xff;
  out.set([0x6d, 0x64, 0x61, 0x74], o + 4); // 'mdat'
  o += 8;
  for (const s of samples) {
    out.set(s.data, o);
    o += s.data.length;
  }
  return out;
}

// Read the box tree of an MP4 (for tests and diagnostics). Returns [{ type, start, size, children? }].
const CONTAINERS = new Set(['moov', 'trak', 'mdia', 'minf', 'stbl', 'dinf', 'edts']);
export function readBoxes(bytes, start = 0, end = bytes.length) {
  const out = [];
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let o = start;
  while (o + 8 <= end) {
    const size = dv.getUint32(o);
    const type = String.fromCharCode(bytes[o + 4], bytes[o + 5], bytes[o + 6], bytes[o + 7]);
    if (size < 8 || o + size > end) throw new Error('MP4: bad box ' + type + ' at ' + o);
    const b = { type, start: o, size };
    if (CONTAINERS.has(type)) b.children = readBoxes(bytes, o + 8, o + size);
    out.push(b);
    o += size;
  }
  return out;
}
