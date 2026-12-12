// Rotate Object and Camera Angles: the pure half (P4.9).
//
// No DOM, no canvas, no globals. Images are { data: Uint8ClampedArray (RGBA, non-premultiplied), width, height }.
// The backend call itself lives in ai/viewpoint.js. This file holds what can be tested in Node:
//   - the instructions sent to an edit-by-instruction backend (rotatePrompt, cameraPrompt, CAMERA_PRESETS)
//   - choosing a flat key colour that the object does not use (pickKeyColor)
//   - putting a cut-out on that colour (onKeyColor) and taking the colour out again (keyOut)
//   - the padded area a rotated object gets (rotateArea) and content bounds (contentBounds)

export const ROTATE_LIMITS = {
  rotate: { min: -180, max: 180, def: 0 },
  tumble: { min: -90, max: 90, def: 0 },
};

// The six Camera Angles presets, in the order Photoshop lists them.
export const CAMERA_PRESETS = [
  {
    id: 'levelHorizon',
    label: 'Level horizon',
    group: 'Composition',
    hint: 'Straightens a tilted horizon.',
    text: 'Re-render this exact scene with the camera rolled so the horizon and vertical lines are perfectly level. Keep the same camera position, framing and focal length otherwise.',
  },
  {
    id: 'closeUp',
    label: 'Close-up',
    group: 'Framing',
    hint: 'Moves the camera in on the main subject.',
    text: 'Re-render this exact scene as a close-up: move the camera closer so the main subject fills most of the frame. Show the parts of the subject that come into view in more detail.',
  },
  {
    id: 'wideShot',
    label: 'Wide shot',
    group: 'Framing',
    hint: 'Pulls the camera back to show more of the scene.',
    text: 'Re-render this exact scene as a wide shot: move the camera back so the main subject is smaller and much more of the surroundings is visible. Extend the surroundings naturally in every direction.',
  },
  {
    id: 'centeredReframe',
    label: 'Centered reframe',
    group: 'Composition',
    hint: 'Centres the main subject in the frame.',
    text: 'Re-render this exact scene with the camera turned and moved so the main subject sits in the centre of the frame, with balanced space around it.',
  },
  {
    id: 'highAngle',
    label: 'High angle',
    group: 'Viewpoint',
    hint: 'Looks down on the subject from above.',
    text: 'Re-render this exact scene from a high camera angle: raise the camera well above the subject and tilt it down, so we look down on the subject and see more of the ground and the tops of things.',
  },
  {
    id: 'lowAngle',
    label: 'Low angle',
    group: 'Viewpoint',
    hint: 'Looks up at the subject from below.',
    text: 'Re-render this exact scene from a low camera angle: lower the camera close to the ground and tilt it up, so we look up at the subject and see more of the sky or ceiling.',
  },
];

const KEEP_SCENE = 'Keep the same people, objects, clothing, materials, colours, lighting, time of day and photographic style. Do not add or remove objects, text or watermarks.';

export function cameraPreset(id) {
  return CAMERA_PRESETS.find((p) => p.id === id) || null;
}

// The instruction for a Camera Angles preset. `extra` is optional text the user typed.
export function cameraPrompt(id, extra = '') {
  const p = cameraPreset(id);
  if (!p) throw new Error('Unknown camera angle "' + id + '".');
  return [p.text, KEEP_SCENE, (extra || '').trim()].filter(Boolean).join(' ');
}

const clampNum = (v, lo, hi) => Math.max(lo, Math.min(hi, Number(v) || 0));

// Normalises an angle to -180..180.
export function wrapAngle(a) {
  let v = ((Number(a) || 0) % 360 + 360) % 360;
  if (v > 180) v -= 360;
  return v;
}

const rgbText = (c) => 'rgb(' + c[0] + ', ' + c[1] + ', ' + c[2] + ')';

// Words for the rotation, so a backend that cannot read numbers well still gets the direction.
//   rotate: turn about the vertical axis. Positive turns the object's front toward the viewer's right,
//           so more of the object's left side comes into view.
//   tumble: tip about the horizontal axis. Positive tips the top toward the viewer, so more of the top shows.
export function describeRotation(rotate, tumble) {
  const r = Math.round(wrapAngle(rotate));
  const t = Math.round(clampNum(tumble, ROTATE_LIMITS.tumble.min, ROTATE_LIMITS.tumble.max));
  const parts = [];
  if (r) {
    const dir = r > 0 ? 'right' : 'left';
    const side = r > 0 ? 'left' : 'right';
    if (Math.abs(r) === 180) parts.push('turn it around 180 degrees about its vertical axis so we see its back');
    else parts.push('turn it ' + Math.abs(r) + ' degrees about its vertical axis so its front faces toward the viewer\'s ' + dir + ' and more of its ' + side + ' side comes into view');
  }
  if (t) {
    if (t > 0) parts.push('tip its top ' + t + ' degrees toward the viewer so more of its top surface comes into view');
    else parts.push('tip its top ' + -t + ' degrees away from the viewer so more of its underside comes into view');
  }
  return parts.join(', and ');
}

// The instruction for Rotate Object. `key` is the flat background colour the object was placed on.
export function rotatePrompt({ rotate = 0, tumble = 0, key = null, extra = '' } = {}) {
  const how = describeRotation(rotate, tumble);
  const lead = how
    ? 'Show the same object from a new angle: ' + how + '.'
    : 'Show the same object from the same angle, cleanly re-rendered.';
  const bg = key
    ? ' Keep the plain flat ' + rgbText(key) + ' background exactly as it is, filling everything around the object, with no shadow, floor, reflection or gradient.'
    : ' Keep the plain background, with no shadow, floor or reflection.';
  const keep = ' Keep the object\'s identity, shape, proportions, materials, colours, markings and lighting, and keep it about the same size and centred. Invent the hidden sides so they match the visible ones. Do not add other objects or text.';
  return lead + bg + keep + ((extra || '').trim() ? ' ' + extra.trim() : '');
}

// ---------- images ----------

export function makeImage(width, height) {
  return { data: new Uint8ClampedArray(width * height * 4), width, height };
}

// Bounds of pixels with alpha above `threshold`, or null when the image is empty.
export function contentBounds(img, threshold = 0) {
  const { data, width, height } = img;
  let x0 = width;
  let y0 = height;
  let x1 = -1;
  let y1 = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (data[(y * width + x) * 4 + 3] > threshold) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
    }
  }
  if (x1 < 0) return null;
  return { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
}

// The square area, centred on the object's bounds, that a rotated object is drawn into.
// A turned object can be wider than it was (a side view of a long object), so the area is a square
// of the long side plus `pad` on each side.
export function rotateArea(bounds, pad = 0.2) {
  const side = Math.ceil(Math.max(bounds.w, bounds.h) * (1 + 2 * pad));
  const cx = bounds.x + bounds.w / 2;
  const cy = bounds.y + bounds.h / 2;
  return { x: Math.round(cx - side / 2), y: Math.round(cy - side / 2), w: side, h: side };
}

// Candidate key colours: saturated, far from skin and most product colours.
export const KEY_COLORS = [
  [0, 177, 64],
  [255, 0, 255],
  [0, 71, 187],
  [255, 255, 255],
];

const dist2 = (r, g, b, c) => (r - c[0]) ** 2 + (g - c[1]) ** 2 + (b - c[2]) ** 2;

// The candidate with the fewest visible object pixels within `near` (RGB distance). Candidates are
// tried in order, so green is used unless the object has noticeably more green in it than another
// candidate's colour.
export function pickKeyColor(img, { candidates = KEY_COLORS, near = 90 } = {}) {
  const { data } = img;
  const n2 = near * near;
  const step = Math.max(1, Math.floor(data.length / 4 / 40000));
  let best = candidates[0];
  let bestScore = Infinity;
  let bestMean = -1;
  for (const c of candidates) {
    let close = 0;
    let sum = 0;
    let count = 0;
    for (let i = 0; i < data.length; i += 4 * step) {
      if (data[i + 3] < 128) continue;
      const d = dist2(data[i], data[i + 1], data[i + 2], c);
      if (d < n2) close++;
      sum += Math.sqrt(d);
      count++;
    }
    const score = count ? close / count : 0;
    const mean = count ? sum / count : 0;
    // Earlier candidates win unless a later one is clearly better (fewer close pixels by 1%).
    if (score < bestScore - 0.01 || (bestMean < 0 && score <= bestScore)) {
      best = c;
      bestScore = score;
      bestMean = mean;
    }
  }
  return best.slice();
}

// The cut-out composited onto a flat colour: an opaque image the size of `img`.
export function onKeyColor(img, key) {
  const out = makeImage(img.width, img.height);
  const s = img.data;
  const d = out.data;
  for (let i = 0; i < s.length; i += 4) {
    const a = s[i + 3] / 255;
    d[i] = Math.round(s[i] * a + key[0] * (1 - a));
    d[i + 1] = Math.round(s[i + 1] * a + key[1] * (1 - a));
    d[i + 2] = Math.round(s[i + 2] * a + key[2] * (1 - a));
    d[i + 3] = 255;
  }
  return out;
}

// The background colour a backend actually returned: the per-channel median of the border pixels.
// Backends rarely keep a colour exact, so keying uses this rather than the colour that was sent.
export function borderColor(img) {
  const { data, width, height } = img;
  const ch = [[], [], []];
  const add = (x, y) => {
    const o = (y * width + x) * 4;
    ch[0].push(data[o]);
    ch[1].push(data[o + 1]);
    ch[2].push(data[o + 2]);
  };
  for (let x = 0; x < width; x++) {
    add(x, 0);
    add(x, height - 1);
  }
  for (let y = 1; y < height - 1; y++) {
    add(0, y);
    add(width - 1, y);
  }
  return ch.map((a) => {
    a.sort((p, q) => p - q);
    return a[a.length >> 1];
  });
}

// Fraction of border pixels whose distance to the key is within tolerance.
function borderMatch(dist, width, height, tolerance) {
  let hit = 0;
  let all = 0;
  const at = (p) => {
    all++;
    if (dist[p] <= tolerance) hit++;
  };
  for (let x = 0; x < width; x++) {
    at(x);
    at((height - 1) * width + x);
  }
  for (let y = 1; y < height - 1; y++) {
    at(y * width);
    at(y * width + width - 1);
  }
  return all ? hit / all : 0;
}

// Removes a flat background colour, returning a new RGBA image.
// Only key-coloured pixels connected to the image border become transparent, so key-like colours
// inside the object are kept. Pixels on the edge of that region get partial alpha and have the key
// colour taken back out of them (colour decontamination).
//   key        the colour to remove; default: borderColor(img)
//   tolerance  RGB distance treated as fully background
//   softness   extra distance over which edge pixels fade in
//   minBorder  fraction of border pixels that must match the key, or nothing is removed
//   expected   the colour that was sent; if the border colour is more than maxDrift from it, the
//              backend repainted the background and nothing is removed
export function keyOut(img, { key, expected, maxDrift = 110, tolerance = 60, softness = 70, minBorder = 0.6 } = {}) {
  const { data, width, height } = img;
  const k = key || borderColor(img);
  const n = width * height;
  const dist = new Float32Array(n);
  for (let p = 0; p < n; p++) dist[p] = Math.sqrt(dist2(data[p * 4], data[p * 4 + 1], data[p * 4 + 2], k));
  // If most of the border is not the key colour, the backend did not keep the flat background:
  // return the image unchanged rather than cut holes in a real scene.
  const drifted = expected && Math.sqrt(dist2(k[0], k[1], k[2], expected)) > maxDrift;
  if (drifted || borderMatch(dist, width, height, tolerance) < minBorder) {
    const same = makeImage(width, height);
    same.data.set(data);
    return same;
  }
  // Flood fill from the border through pixels within tolerance.
  const bg = new Uint8Array(n);
  const stack = [];
  const seed = (p) => {
    if (!bg[p] && dist[p] <= tolerance) {
      bg[p] = 1;
      stack.push(p);
    }
  };
  for (let x = 0; x < width; x++) {
    seed(x);
    seed((height - 1) * width + x);
  }
  for (let y = 0; y < height; y++) {
    seed(y * width);
    seed(y * width + width - 1);
  }
  while (stack.length) {
    const p = stack.pop();
    const x = p % width;
    const y = (p - x) / width;
    if (x > 0) seed(p - 1);
    if (x < width - 1) seed(p + 1);
    if (y > 0) seed(p - width);
    if (y < height - 1) seed(p + width);
  }
  // Pixels within 2 px of the background are edge pixels.
  const near = new Uint8Array(n);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (!bg[y * width + x]) continue;
      for (let dy = -2; dy <= 2; dy++) {
        const yy = y + dy;
        if (yy < 0 || yy >= height) continue;
        for (let dx = -2; dx <= 2; dx++) {
          const xx = x + dx;
          if (xx >= 0 && xx < width) near[yy * width + xx] = 1;
        }
      }
    }
  }
  const out = makeImage(width, height);
  const o = out.data;
  for (let p = 0; p < n; p++) {
    const i = p * 4;
    if (bg[p]) continue;
    let a = 1;
    if (near[p] && dist[p] < tolerance + softness) a = Math.max(0, (dist[p] - tolerance) / softness);
    if (a <= 0) continue;
    if (a < 1) {
      // Un-mix: observed = a * fg + (1 - a) * key.
      for (let c = 0; c < 3; c++) o[i + c] = Math.round((data[i + c] - (1 - a) * k[c]) / a);
    } else {
      o[i] = data[i];
      o[i + 1] = data[i + 1];
      o[i + 2] = data[i + 2];
    }
    o[i + 3] = Math.round(a * 255);
  }
  return out;
}

// Fraction of pixels with any alpha. Used to tell when keying removed everything (the backend
// changed the background), so the caller can keep the opaque result instead.
export function coverage(img) {
  const { data } = img;
  let c = 0;
  for (let i = 3; i < data.length; i += 4) if (data[i] > 0) c++;
  return c / (data.length / 4);
}
