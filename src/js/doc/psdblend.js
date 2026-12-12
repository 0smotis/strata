// Blend If ranges in PSD files.
//
// ag-psd reads each layer record's "blending ranges" and throws them away,
// and writes default ranges. This module walks the layer records of a PSD or
// PSB file to read the ranges, and patches them in place in a file ag-psd has
// written (ag-psd writes room for gray plus four channels when the file's
// `channels` field is 4, so the patch never changes the file's length).
//
// Pure module: works on Uint8Array, no DOM. Records come in file order,
// bottom layer first, with group end markers included; use flattenForRecords
// to line them up with a layer tree.

const u16 = (b, o) => (b[o] << 8) | b[o + 1];
const u32 = (b, o) => ((b[o] << 24) >>> 0) + (b[o + 1] << 16) + (b[o + 2] << 8) + b[o + 3];
const u64 = (b, o) => u32(b, o) * 4294967296 + u32(b, o + 4);

// Find the blending range section of every layer record.
// Returns [{ offset, length }] (offset of the section's data) or null when the
// file has no layer records that can be read.
export function findBlendRangeSections(bytes) {
  const b = bytes;
  if (b.length < 26 || b[0] !== 0x38 || b[1] !== 0x42 || b[2] !== 0x50 || b[3] !== 0x53) return null;
  const psb = u16(b, 4) === 2;
  let o = 26;
  o += 4 + u32(b, o); // colour mode data
  o += 4 + u32(b, o); // image resources
  const lmLen = psb ? u64(b, o) : u32(b, o);
  o += psb ? 8 : 4;
  if (!lmLen) return [];
  const liLen = psb ? u64(b, o) : u32(b, o);
  o += psb ? 8 : 4;
  if (!liLen) return [];
  let count = (b[o] << 8) | b[o + 1];
  if (count & 0x8000) count = 0x10000 - count;
  o += 2;
  const out = [];
  for (let i = 0; i < count; i++) {
    if (o + 18 > b.length) return null;
    o += 16; // rectangle
    const nch = u16(b, o);
    o += 2 + nch * (psb ? 10 : 6);
    o += 12; // signature, blend key, opacity, clipping, flags, filler
    const extraLen = u32(b, o);
    o += 4;
    const extraEnd = o + extraLen;
    o += 4 + u32(b, o); // layer mask data
    const brLen = u32(b, o);
    out.push({ offset: o + 4, length: brLen });
    o = extraEnd;
    if (o > b.length) return null;
  }
  return out;
}

// [b0, b1, w0, w1] from one 32-bit range value.
const unpack = (b, o) => [b[o], b[o + 1], b[o + 2], b[o + 3]];
const pack = (b, o, r) => { for (let i = 0; i < 4; i++) b[o + i] = Math.max(0, Math.min(255, Math.round(r[i]))); };
const CHANNELS = ['gray', 'r', 'g', 'b'];

// Blend If of every record: [{ gray: {src, dst}, r: ..., g: ..., b: ... } | null].
export function readBlendRanges(bytes) {
  const secs = findBlendRangeSections(bytes);
  if (!secs) return null;
  return secs.map(({ offset, length }) => {
    if (length < 8) return null;
    const out = {};
    for (let c = 0; c < 4 && (c + 1) * 8 <= length; c++) out[CHANNELS[c]] = { src: unpack(bytes, offset + c * 8), dst: unpack(bytes, offset + c * 8 + 4) };
    return out;
  });
}

// Write Blend If into the records (list in the same order as the records,
// null entries left as they are). Returns the number of records patched.
export function writeBlendRanges(bytes, list) {
  const secs = findBlendRangeSections(bytes);
  if (!secs || secs.length !== list.length) return 0;
  let n = 0;
  secs.forEach(({ offset, length }, i) => {
    const bi = list[i];
    if (!bi) return;
    for (let c = 0; c < 4 && (c + 1) * 8 <= length; c++) {
      const r = bi[CHANNELS[c]];
      if (!r) continue;
      pack(bytes, offset + c * 8, r.src);
      pack(bytes, offset + c * 8 + 4, r.dst);
    }
    n++;
  });
  return n;
}

// Flatten a layer tree (children bottom to top, groups have `children`) into
// the order PSD stores layer records: for a group, its end marker, then its
// children, then the group itself. End markers are returned as null.
export function flattenForRecords(children, out = []) {
  for (const c of children || []) {
    if (c.children) { out.push(null); flattenForRecords(c.children, out); out.push(c); }
    else out.push(c);
  }
  return out;
}
