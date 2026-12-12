// Content-Aware Scale: seam carving with protection masks.
//
// Pure ES module: no DOM, no canvas. Runs in Node and in Web Workers.
// Images are { data: Uint8ClampedArray (RGBA, non-premultiplied), width, height }.
// Masks are Uint8Array(width * height); a value above 0 protects that pixel in proportion.
//
// Method (public literature): Avidan and Shamir, "Seam Carving for Content-Aware Image Resizing"
// (2007), with the forward energy of Rubinstein, Shamir and Avidan, "Improved Seam Carving for
// Video Retargeting" (2008). Enlarging duplicates the k lowest-energy seams, in steps of at most
// half the current size.
//
// Exports:
//   contentAwareScale(img, width, height, { amount, protect, protectSkin, onProgress }) -> img
//   seamCarve(img, width, height, { protect, onProgress })                               -> img
//   skinMask(img)                                                                        -> Uint8Array
//   resample(img, width, height)                                                         -> img (bilinear)

const PROTECT_COST = 1e7;

/** Rough skin-tone detector (RGB rules of Peer et al. 2003), used by "Protect Skin Tones". */
export function skinMask(img) {
  const n = img.width * img.height;
  const d = img.data;
  const m = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const r = d[i * 4];
    const g = d[i * 4 + 1];
    const b = d[i * 4 + 2];
    const a = d[i * 4 + 3];
    const mx = Math.max(r, g, b);
    const mn = Math.min(r, g, b);
    if (a > 127 && r > 95 && g > 40 && b > 20 && mx - mn > 15 && Math.abs(r - g) > 15 && r > g && r > b) m[i] = 255;
  }
  return m;
}

/** Bilinear resample (sampling at pixel centres). */
export function resample(img, w, h) {
  const W = img.width;
  const H = img.height;
  const s = img.data;
  const out = new Uint8ClampedArray(w * h * 4);
  if (w === W && h === H) {
    out.set(s);
    return { data: out, width: w, height: h };
  }
  const sx = W / w;
  const sy = H / h;
  for (let y = 0; y < h; y++) {
    let fy = (y + 0.5) * sy - 0.5;
    if (fy < 0) fy = 0;
    const y0 = Math.min(H - 1, Math.floor(fy));
    const y1 = Math.min(H - 1, y0 + 1);
    const ty = fy - y0;
    for (let x = 0; x < w; x++) {
      let fx = (x + 0.5) * sx - 0.5;
      if (fx < 0) fx = 0;
      const x0 = Math.min(W - 1, Math.floor(fx));
      const x1 = Math.min(W - 1, x0 + 1);
      const tx = fx - x0;
      const a = (y0 * W + x0) * 4;
      const b = (y0 * W + x1) * 4;
      const c = (y1 * W + x0) * 4;
      const e = (y1 * W + x1) * 4;
      const o = (y * w + x) * 4;
      // premultiplied interpolation so transparent pixels do not darken edges
      const wa = (1 - tx) * (1 - ty) * s[a + 3];
      const wb = tx * (1 - ty) * s[b + 3];
      const wc = (1 - tx) * ty * s[c + 3];
      const we = tx * ty * s[e + 3];
      const ws = wa + wb + wc + we;
      out[o + 3] = (1 - tx) * (1 - ty) * s[a + 3] + tx * (1 - ty) * s[b + 3] + (1 - tx) * ty * s[c + 3] + tx * ty * s[e + 3];
      if (ws > 0) {
        for (let k = 0; k < 3; k++) out[o + k] = (s[a + k] * wa + s[b + k] * wb + s[c + k] * wc + s[e + k] * we) / ws;
      }
    }
  }
  return { data: out, width: w, height: h };
}

function transpose(img) {
  const W = img.width;
  const H = img.height;
  const s = img.data;
  const out = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 4;
      const o = (x * H + y) * 4;
      out[o] = s[i];
      out[o + 1] = s[i + 1];
      out[o + 2] = s[i + 2];
      out[o + 3] = s[i + 3];
    }
  }
  return { data: out, width: H, height: W };
}

function transposeMask(m, W, H) {
  if (!m) return null;
  const out = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) out[x * H + y] = m[y * W + x];
  return out;
}

// Working state for one horizontal carve. Rows keep a fixed stride (the original width).
class Carver {
  constructor(img, protect) {
    this.W = img.width;
    this.H = img.height;
    this.cw = img.width;
    this.rgba = new Uint8ClampedArray(img.data);
    this.lum = new Float32Array(this.W * this.H);
    this.prot = new Float32Array(this.W * this.H);
    this.idx = new Int32Array(this.W * this.H);
    for (let i = 0; i < this.W * this.H; i++) {
      const a = img.data[i * 4 + 3] / 255;
      const r = img.data[i * 4] * a + 255 * (1 - a);
      const g = img.data[i * 4 + 1] * a + 255 * (1 - a);
      const b = img.data[i * 4 + 2] * a + 255 * (1 - a);
      this.lum[i] = 0.299 * r + 0.587 * g + 0.114 * b;
      this.prot[i] = protect ? protect[i] / 255 * PROTECT_COST : 0;
      this.idx[i] = i % this.W;
    }
    this.M = new Float64Array(this.W * this.H);
    this.seam = new Int32Array(this.H);
  }

  // Forward-energy dynamic programme; fills this.seam with the column of the cheapest seam per row.
  findSeam() {
    const { W, H, cw, lum, prot, M, seam } = this;
    for (let y = 0; y < H; y++) {
      const r = y * W;
      const rp = (y - 1) * W;
      for (let x = 0; x < cw; x++) {
        const l = lum[r + (x > 0 ? x - 1 : x)];
        const rr = lum[r + (x < cw - 1 ? x + 1 : x)];
        const cu = Math.abs(rr - l);
        const p = prot[r + x];
        if (y === 0) {
          M[r + x] = cu + p;
          continue;
        }
        const up = lum[rp + x];
        const cl = cu + Math.abs(up - l);
        const cr = cu + Math.abs(up - rr);
        let best = M[rp + x] + cu;
        if (x > 0) {
          const v = M[rp + x - 1] + cl;
          if (v < best) best = v;
        }
        if (x < cw - 1) {
          const v = M[rp + x + 1] + cr;
          if (v < best) best = v;
        }
        M[r + x] = best + p;
      }
    }
    let bx = 0;
    const last = (H - 1) * W;
    for (let x = 1; x < cw; x++) if (M[last + x] < M[last + bx]) bx = x;
    seam[H - 1] = bx;
    for (let y = H - 1; y > 0; y--) {
      const rp = (y - 1) * W;
      const x = seam[y];
      let nx = x;
      let v = M[rp + x];
      if (x > 0 && M[rp + x - 1] < v) {
        v = M[rp + x - 1];
        nx = x - 1;
      }
      if (x < cw - 1 && M[rp + x + 1] < v) nx = x + 1;
      seam[y - 1] = nx;
    }
    return seam;
  }

  removeSeam() {
    const { W, H, cw, seam, rgba, lum, prot, idx } = this;
    for (let y = 0; y < H; y++) {
      const r = y * W;
      const x = seam[y];
      if (x < cw - 1) {
        rgba.copyWithin((r + x) * 4, (r + x + 1) * 4, (r + cw) * 4);
        lum.copyWithin(r + x, r + x + 1, r + cw);
        prot.copyWithin(r + x, r + x + 1, r + cw);
        idx.copyWithin(r + x, r + x + 1, r + cw);
      }
    }
    this.cw--;
  }

  image() {
    const { W, H, cw, rgba } = this;
    const out = new Uint8ClampedArray(cw * H * 4);
    for (let y = 0; y < H; y++) out.set(rgba.subarray(y * W * 4, (y * W + cw) * 4), y * cw * 4);
    return { data: out, width: cw, height: H };
  }
}

function carveWidth(img, newW, protect, tick) {
  const W = img.width;
  const H = img.height;
  if (newW === W) return { img, protect };
  if (newW < W) {
    const c = new Carver(img, protect);
    while (c.cw > newW) {
      c.findSeam();
      c.removeSeam();
      tick();
    }
    let p = null;
    if (protect) {
      p = new Uint8Array(newW * H);
      for (let y = 0; y < H; y++) for (let x = 0; x < newW; x++) p[y * newW + x] = protect[y * W + c.idx[y * W + x]];
    }
    return { img: c.image(), protect: p };
  }
  // enlarge in steps of at most half the current width
  let cur = img;
  let curP = protect;
  while (cur.width < newW) {
    const cw = cur.width;
    const k = Math.min(newW - cw, Math.max(1, Math.floor(cw / 2)));
    const c = new Carver(cur, curP);
    const dup = new Uint8Array(cw * H);
    for (let s = 0; s < k; s++) {
      c.findSeam();
      for (let y = 0; y < H; y++) dup[y * cw + c.idx[y * c.W + c.seam[y]]] = 1;
      c.removeSeam();
      tick();
    }
    const nw = cw + k;
    const out = new Uint8ClampedArray(nw * H * 4);
    const np = curP ? new Uint8Array(nw * H) : null;
    const s = cur.data;
    for (let y = 0; y < H; y++) {
      let o = y * nw;
      for (let x = 0; x < cw; x++) {
        const i = y * cw + x;
        out.set(s.subarray(i * 4, i * 4 + 4), o * 4);
        if (np) np[o] = curP[i];
        o++;
        if (dup[i]) {
          const j = x < cw - 1 ? i + 1 : i;
          for (let q = 0; q < 4; q++) out[o * 4 + q] = (s[i * 4 + q] + s[j * 4 + q]) / 2;
          if (np) np[o] = curP[i];
          o++;
        }
      }
    }
    cur = { data: out, width: nw, height: H };
    curP = np;
  }
  return { img: cur, protect: curP };
}

/**
 * Seam carving to an exact size. Width is carved first, then height.
 * opts: { protect: Uint8Array, onProgress(fraction) }
 */
export function seamCarve(img, width, height, opts = {}) {
  width = Math.max(1, Math.round(width));
  height = Math.max(1, Math.round(height));
  const total = Math.abs(width - img.width) + Math.abs(height - img.height) || 1;
  let done = 0;
  const tick = () => {
    done++;
    if (opts.onProgress && (done % 4 === 0 || done === total)) opts.onProgress(done / total);
  };
  let r = carveWidth(img, width, opts.protect || null, tick);
  if (height !== img.height) {
    const t = transpose(r.img);
    const tp = transposeMask(r.protect, r.img.width, r.img.height);
    const rr = carveWidth(t, height, tp, tick);
    r = { img: transpose(rr.img), protect: null };
  }
  return r.img;
}

/**
 * Content-Aware Scale. `amount` 0..1 mixes seam carving (1) with normal scaling (0): the image is
 * carved part of the way and the rest is plain resampling, as Photoshop's Amount option does.
 * opts: { amount = 1, protect: Uint8Array, protectSkin: boolean, onProgress }
 */
export function contentAwareScale(img, width, height, opts = {}) {
  width = Math.max(1, Math.round(width));
  height = Math.max(1, Math.round(height));
  const amount = Math.min(1, Math.max(0, opts.amount ?? 1));
  let protect = opts.protect || null;
  if (opts.protectSkin) {
    const skin = skinMask(img);
    if (protect) {
      const p = new Uint8Array(protect.length);
      for (let i = 0; i < p.length; i++) p[i] = Math.max(protect[i], skin[i]);
      protect = p;
    } else protect = skin;
  }
  const cw = Math.max(1, Math.round(img.width + (width - img.width) * amount));
  const ch = Math.max(1, Math.round(img.height + (height - img.height) * amount));
  const carved = amount > 0 ? seamCarve(img, cw, ch, { protect, onProgress: opts.onProgress }) : img;
  return resample(carved, width, height);
}
