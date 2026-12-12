// Live-wire edge tracing for the Magnetic Lasso tool.
//
// Pure ES module: no DOM, no canvas. Runs in Node and in Web Workers.
// Images are { data: Uint8ClampedArray (RGBA, non-premultiplied), width, height }.
//
// The method follows Mortensen and Barrett, "Intelligent Scissors for Image Composition" (1995):
// a per-pixel cost that is low on strong edges, and a shortest path (Dijkstra) between the last
// fastening point and the pointer.
//
// Exports:
//   edgeMap(img, { contrast })                   -> { width, height, edge, cost }
//   snapToEdge(map, x, y, radius)                -> { x, y, strength }
//   tracePath(map, from, to, { margin, maxPixels }) -> [{ x, y }, ...] from `from` to `to`
//   pathLength(points)                           -> length in pixels

/**
 * Builds the edge strength and path cost maps.
 * contrast: 0..1 (Photoshop's Contrast option as a fraction). Edges whose step is weaker than
 * this fraction of full range are treated as no edge.
 */
export function edgeMap(img, opts = {}) {
  const W = img.width;
  const H = img.height;
  const d = img.data;
  const contrast = Math.min(0.99, Math.max(0, opts.contrast ?? 0.1));
  const edge = new Float32Array(W * H);
  const cost = new Float32Array(W * H);
  const full = 4 * 255;
  // channels composited over white, so transparent areas count as background
  const ch = [new Float32Array(W * H), new Float32Array(W * H), new Float32Array(W * H)];
  for (let i = 0; i < W * H; i++) {
    const a = d[i * 4 + 3] / 255;
    for (let c = 0; c < 3; c++) ch[c][i] = d[i * 4 + c] * a + 255 * (1 - a);
  }
  for (let y = 0; y < H; y++) {
    const r0 = (y > 0 ? y - 1 : y) * W;
    const r1 = y * W;
    const r2 = (y < H - 1 ? y + 1 : y) * W;
    for (let x = 0; x < W; x++) {
      const x0 = x > 0 ? x - 1 : x;
      const x1 = x < W - 1 ? x + 1 : x;
      let best = 0;
      for (let c = 0; c < 3; c++) {
        const p = ch[c];
        const gx = (p[r0 + x1] + 2 * p[r1 + x1] + p[r2 + x1]) - (p[r0 + x0] + 2 * p[r1 + x0] + p[r2 + x0]);
        const gy = (p[r2 + x0] + 2 * p[r2 + x] + p[r2 + x1]) - (p[r0 + x0] + 2 * p[r0 + x] + p[r0 + x1]);
        const m = gx * gx + gy * gy;
        if (m > best) best = m;
      }
      const g = Math.min(1, Math.sqrt(best) / full);
      const e = g <= contrast ? 0 : (g - contrast) / (1 - contrast);
      const i = r1 + x;
      edge[i] = e;
      cost[i] = 1 - Math.sqrt(e) + 0.02;
    }
  }
  return { width: W, height: H, edge, cost };
}

/**
 * Finds the strongest edge pixel within `radius` of (x, y), preferring closer pixels when strengths
 * are similar. Returns the input point (rounded) with strength 0 when there is no edge nearby.
 */
export function snapToEdge(map, x, y, radius) {
  const W = map.width;
  const H = map.height;
  const cx = Math.round(x);
  const cy = Math.round(y);
  const r = Math.max(0, Math.round(radius));
  let bx = Math.min(W - 1, Math.max(0, cx));
  let by = Math.min(H - 1, Math.max(0, cy));
  let best = 0;
  let bestScore = 0;
  for (let yy = Math.max(0, cy - r); yy <= Math.min(H - 1, cy + r); yy++) {
    for (let xx = Math.max(0, cx - r); xx <= Math.min(W - 1, cx + r); xx++) {
      const dd = (xx - cx) * (xx - cx) + (yy - cy) * (yy - cy);
      if (dd > r * r) continue;
      const e = map.edge[yy * W + xx];
      const score = e * (1 - 0.35 * Math.sqrt(dd) / (r + 1));
      if (score > bestScore) {
        bestScore = score;
        best = e;
        bx = xx;
        by = yy;
      }
    }
  }
  if (best < 0.02) return { x: Math.min(W - 1, Math.max(0, cx)), y: Math.min(H - 1, Math.max(0, cy)), strength: 0 };
  return { x: bx, y: by, strength: best };
}

// Binary min-heap of node indices keyed by a Float64Array of distances.
class Heap {
  constructor(n) {
    this.items = new Int32Array(Math.max(16, n));
    this.keys = new Float64Array(Math.max(16, n));
    this.size = 0;
  }
  push(item, key) {
    if (this.size === this.items.length) {
      const ni = new Int32Array(this.items.length * 2);
      ni.set(this.items);
      this.items = ni;
      const nk = new Float64Array(this.keys.length * 2);
      nk.set(this.keys);
      this.keys = nk;
    }
    let i = this.size++;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (this.keys[p] <= key) break;
      this.items[i] = this.items[p];
      this.keys[i] = this.keys[p];
      i = p;
    }
    this.items[i] = item;
    this.keys[i] = key;
  }
  pop() {
    const top = this.items[0];
    const last = this.items[--this.size];
    const lk = this.keys[this.size];
    let i = 0;
    for (;;) {
      let c = 2 * i + 1;
      if (c >= this.size) break;
      if (c + 1 < this.size && this.keys[c + 1] < this.keys[c]) c++;
      if (this.keys[c] >= lk) break;
      this.items[i] = this.items[c];
      this.keys[i] = this.keys[c];
      i = c;
    }
    this.items[i] = last;
    this.keys[i] = lk;
    return top;
  }
}

/**
 * Lowest-cost 8-connected path from `from` to `to` inside the bounding box of the two points grown
 * by `margin`. When that window holds more than `maxPixels` pixels, returns the straight line.
 */
export function tracePath(map, from, to, opts = {}) {
  const W = map.width;
  const H = map.height;
  const fx = Math.min(W - 1, Math.max(0, Math.round(from.x)));
  const fy = Math.min(H - 1, Math.max(0, Math.round(from.y)));
  const tx = Math.min(W - 1, Math.max(0, Math.round(to.x)));
  const ty = Math.min(H - 1, Math.max(0, Math.round(to.y)));
  if (fx === tx && fy === ty) return [{ x: fx, y: fy }];
  const margin = Math.max(2, Math.round(opts.margin ?? 12));
  const x0 = Math.max(0, Math.min(fx, tx) - margin);
  const y0 = Math.max(0, Math.min(fy, ty) - margin);
  const x1 = Math.min(W - 1, Math.max(fx, tx) + margin);
  const y1 = Math.min(H - 1, Math.max(fy, ty) + margin);
  const w = x1 - x0 + 1;
  const h = y1 - y0 + 1;
  if (w * h > (opts.maxPixels ?? 400000)) return straightLine(fx, fy, tx, ty);
  const n = w * h;
  const dist = new Float64Array(n).fill(Infinity);
  const prev = new Int32Array(n).fill(-1);
  const done = new Uint8Array(n);
  const local = new Float32Array(n);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) local[y * w + x] = map.cost[(y + y0) * W + x + x0];
  }
  const start = (fy - y0) * w + (fx - x0);
  const goal = (ty - y0) * w + (tx - x0);
  const heap = new Heap(1024);
  dist[start] = 0;
  heap.push(start, 0);
  const DX = [1, -1, 0, 0, 1, 1, -1, -1];
  const DY = [0, 0, 1, -1, 1, -1, 1, -1];
  const DL = [1, 1, 1, 1, Math.SQRT2, Math.SQRT2, Math.SQRT2, Math.SQRT2];
  while (heap.size) {
    const u = heap.pop();
    if (done[u]) continue;
    done[u] = 1;
    if (u === goal) break;
    const ux = u % w;
    const uy = (u - ux) / w;
    const du = dist[u];
    const cu = local[u];
    for (let k = 0; k < 8; k++) {
      const vx = ux + DX[k];
      const vy = uy + DY[k];
      if (vx < 0 || vy < 0 || vx >= w || vy >= h) continue;
      const v = vy * w + vx;
      if (done[v]) continue;
      const nd = du + (cu + local[v]) * 0.5 * DL[k];
      if (nd < dist[v]) {
        dist[v] = nd;
        prev[v] = u;
        heap.push(v, nd);
      }
    }
  }
  if (prev[goal] < 0) return straightLine(fx, fy, tx, ty);
  const out = [];
  for (let v = goal; v >= 0; v = prev[v]) {
    const x = v % w;
    out.push({ x: x + x0, y: (v - x) / w + y0 });
    if (v === start) break;
  }
  out.reverse();
  return out;
}

function straightLine(fx, fy, tx, ty) {
  const n = Math.max(Math.abs(tx - fx), Math.abs(ty - fy));
  const out = [];
  for (let k = 0; k <= n; k++) out.push({ x: Math.round(fx + (tx - fx) * k / n), y: Math.round(fy + (ty - fy) * k / n) });
  return out;
}

export function pathLength(points) {
  let s = 0;
  for (let k = 1; k < points.length; k++) s += Math.hypot(points[k].x - points[k - 1].x, points[k].y - points[k - 1].y);
  return s;
}
