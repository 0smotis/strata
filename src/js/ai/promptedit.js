// Prompt to Edit (P4.6): change the whole image from a typed instruction into a generative layer,
// turn that layer into a Dynamic Layer (in-between states from the original to the edit, chosen
// with a slider), and Markup (strokes and notes drawn on the image that show the backend where and
// what to change).
//
// The first half of this file is pure (no DOM, no canvas) and is tested in Node. The second half
// runs in the renderer and reaches the backend through app.ai, so the e2e flow can stand in for it.
import { app } from '../state.js';
import { createCanvas, ctx2d } from '../util.js';

// Slider positions (0 = original, 1 = full edit) that Dynamic Layer generates in-between states for.
export const DYNAMIC_STEPS = [0.25, 0.5, 0.75];

// Default Markup settings: a bright colour that rarely occurs in photos, and a medium brush.
export const MARKUP_DEFAULTS = { color: '#ff2d55', size: 12 };

// ---------- pure helpers ----------

// The layer name for a Prompt to Edit result.
export function promptLayerName(prompt) {
  const p = String(prompt || '').trim().replace(/\s+/g, ' ');
  if (!p) return 'Prompt to Edit';
  return p.length > 40 ? p.slice(0, 39) + '…' : p;
}

// The instruction sent for an in-between state of a Dynamic Layer at position t (0 to 1).
export function intensityPrompt(prompt, t) {
  const pct = Math.round(Math.min(1, Math.max(0, t)) * 100);
  return `${String(prompt || '').trim()}\n\nApply this edit at about ${pct}% of its full strength, so that the result sits ${pct}% of the way between the original image and the fully edited image. Keep the framing, composition and everything the edit does not touch exactly the same.`;
}

// The instruction sent with a marked-up image. `strokes` is true when something was drawn,
// `notes` are the text notes placed on the image, `color` the markup colour.
export function markupPrompt(prompt, { strokes = false, notes = [], color = MARKUP_DEFAULTS.color, hasOriginal = false } = {}) {
  const p = String(prompt || '').trim();
  const lines = [];
  lines.push(`The image contains hand-drawn markup in ${color} that shows where and what to change.`);
  if (strokes) lines.push('Brush strokes mark the areas to change, or sketch the rough shape, size and position of something to add.');
  const texts = notes.map((n) => String(n.text || '').trim()).filter(Boolean);
  if (texts.length) {
    lines.push('Text notes are written next to the places they refer to:');
    for (const t of texts) lines.push(`- "${t}"`);
  }
  if (hasOriginal) lines.push('The reference image is the same picture without the markup.');
  lines.push('Follow the markup, then remove every trace of it: the result must contain no strokes, outlines, arrows or note text.');
  if (p) lines.push(`Overall instruction: ${p}`);
  return lines.join('\n');
}

// Does a markup state hold anything to send?
export function markupHasContent(markup) {
  return !!(markup && (markup.strokes || (markup.notes && markup.notes.some((n) => String(n.text || '').trim()))));
}

// Blends between the frames of a Dynamic Layer. frames: [{ t, img: { data, width, height } }] with
// the same size, any order; t from 0 to 1. Pixels are non-premultiplied RGBA; colour is mixed in
// premultiplied form so transparent pixels do not darken edges. Returns a new { data, width, height }.
export function blendFrames(frames, t) {
  if (!frames || !frames.length) throw new Error('blendFrames needs at least one frame.');
  const list = [...frames].sort((a, b) => a.t - b.t);
  const tt = Math.min(list[list.length - 1].t, Math.max(list[0].t, Number(t) || 0));
  let i = 0;
  while (i < list.length - 2 && tt > list[i + 1].t) i++;
  const A = list[i];
  const B = list[Math.min(i + 1, list.length - 1)];
  const { width, height } = A.img;
  const out = new Uint8ClampedArray(width * height * 4);
  const span = B.t - A.t;
  const f = span > 0 ? (tt - A.t) / span : 0;
  if (f <= 0 || A === B) {
    out.set(A.img.data);
    return { data: out, width, height };
  }
  if (f >= 1) {
    out.set(B.img.data);
    return { data: out, width, height };
  }
  const a = A.img.data;
  const b = B.img.data;
  if (B.img.width !== width || B.img.height !== height) throw new Error('Dynamic Layer frames must be the same size.');
  const g = 1 - f;
  for (let p = 0; p < out.length; p += 4) {
    const aa = a[p + 3];
    const ba = b[p + 3];
    const oa = aa * g + ba * f;
    out[p + 3] = oa;
    if (oa <= 0) continue;
    const wa = (aa * g) / oa;
    const wb = (ba * f) / oa;
    out[p] = a[p] * wa + b[p] * wb;
    out[p + 1] = a[p + 1] * wa + b[p + 1] * wb;
    out[p + 2] = a[p + 2] * wa + b[p + 2] * wb;
  }
  return { data: out, width, height };
}

// A Dynamic Layer slider value (0 to 100) as a frame position.
export function amountToT(amount) {
  return Math.min(100, Math.max(0, Number(amount) || 0)) / 100;
}

// ---------- renderer half ----------

const imgCache = new WeakMap();

function imgOfCanvas(c) {
  if (imgCache.has(c)) return imgCache.get(c);
  const img = readImg(c);
  imgCache.set(c, img);
  return img;
}

function readImg(c) {
  const id = ctx2d(c).getImageData(0, 0, c.width, c.height);
  return { data: id.data, width: c.width, height: c.height };
}

function canvasOfImg(img) {
  const c = createCanvas(img.width, img.height);
  ctx2d(c).putImageData(new ImageData(new Uint8ClampedArray(img.data), img.width, img.height), 0, 0);
  return c;
}

// A fresh markup state for a document.
export function newMarkup(doc) {
  return { canvas: createCanvas(doc.width, doc.height), notes: [], strokes: false, color: MARKUP_DEFAULTS.color, size: MARKUP_DEFAULTS.size };
}

// Draws the markup notes onto a 2D context in document coordinates (scale = screen pixels per document pixel).
export function drawMarkupNotes(g, markup, scale = 1) {
  for (const n of markup.notes) {
    const size = Math.max(12, n.size || 18);
    g.save();
    g.font = `600 ${size * scale}px "Segoe UI", system-ui, sans-serif`;
    g.textBaseline = 'top';
    const w = g.measureText(n.text).width;
    const pad = 4 * scale;
    g.fillStyle = 'rgba(255,255,255,0.85)';
    g.fillRect(n.x * scale - pad, n.y * scale - pad, w + pad * 2, size * scale + pad * 2);
    g.strokeStyle = n.color || markup.color;
    g.lineWidth = Math.max(1, 2 * scale);
    g.strokeRect(n.x * scale - pad, n.y * scale - pad, w + pad * 2, size * scale + pad * 2);
    g.fillStyle = n.color || markup.color;
    g.fillText(n.text, n.x * scale, n.y * scale);
    g.restore();
  }
}

// The image with the markup drawn on it, as sent to the backend.
export function markedUpImage(source, markup) {
  const c = createCanvas(source.width, source.height);
  const g = ctx2d(c);
  g.drawImage(source, 0, 0);
  g.drawImage(markup.canvas, 0, 0);
  drawMarkupNotes(g, markup, 1);
  return c;
}

// Runs Prompt to Edit on the visible image of `doc`. Resolves to the data for a generative layer.
// opts: { provider, markup, count, onProgress }
export async function runPromptEdit(doc, prompt, { provider, markup = null, count = 1, onProgress } = {}) {
  const source = doc.flatten();
  let input = source;
  let references = [];
  let sent = String(prompt || '').trim();
  let markupInfo = null;
  if (markupHasContent(markup)) {
    input = markedUpImage(source, markup);
    const { backends, defaults } = await app.ai.backendInfo();
    const id = provider || app.settings.genProvider || (defaults && defaults.genProvider);
    const b = backends && backends[id];
    const hasOriginal = !!(b && b.caps.references && b.caps.references.max >= 1);
    if (hasOriginal) references = [source];
    markupInfo = { strokes: markup.strokes, notes: markup.notes.map((n) => ({ text: n.text })), color: markup.color, hasOriginal };
    sent = markupPrompt(prompt, markupInfo);
  }
  if (!sent) throw new Error('Type an instruction first.');
  const variants = await app.ai.editImage(input, sent, { references, count, provider, onProgress });
  return { mode: 'edit', prompt: String(prompt || ''), sent, provider: provider || null, source, input, references, markupInfo, variants, index: 0, dynamic: null };
}

// More variations for an existing Prompt to Edit layer's generative data. Resolves to new canvases.
export async function moreVariations(G, { count = 1, prompt, onProgress } = {}) {
  let sent = G.sent;
  if (prompt != null && prompt.trim() !== G.prompt.trim()) {
    sent = G.markupInfo ? markupPrompt(prompt, G.markupInfo) : prompt.trim();
  }
  if (!sent) throw new Error('Type an instruction first.');
  const outs = await app.ai.editImage(G.input, sent, { references: G.references, count, provider: G.provider || undefined, onProgress });
  return { canvases: outs, sent };
}

// Generates the in-between states of a Dynamic Layer. Resolves to { frames, generated, error }:
// when the backend fails, frames hold only the original and the edit (a plain blend) and error says why.
export async function buildDynamicFrames(G, { onProgress } = {}) {
  const end = G.variants[G.index];
  const frames = [{ t: 0, canvas: G.source }];
  try {
    for (let k = 0; k < DYNAMIC_STEPS.length; k++) {
      const t = DYNAMIC_STEPS[k];
      onProgress && onProgress(k / DYNAMIC_STEPS.length, `Generating in-between state ${k + 1} of ${DYNAMIC_STEPS.length}…`);
      const [c] = await app.ai.editImage(G.input, intensityPrompt(G.sent, t), { references: G.references, count: 1, provider: G.provider || undefined });
      frames.push({ t, canvas: c });
    }
  } catch (e) {
    if (e && e.needsProvider) throw e;
    return { frames: [{ t: 0, canvas: G.source }, { t: 1, canvas: end }], generated: false, error: e };
  }
  frames.push({ t: 1, canvas: end });
  return { frames, generated: true, error: null };
}

// The layer canvas for a Dynamic Layer at `amount` (0 to 100).
export function dynamicCanvas(G) {
  const D = G.dynamic;
  if (!D) return G.variants[G.index];
  const frames = D.frames.map((f) => ({ t: f.t, img: imgOfCanvas(f.canvas) }));
  return canvasOfImg(blendFrames(frames, amountToT(D.amount)));
}
