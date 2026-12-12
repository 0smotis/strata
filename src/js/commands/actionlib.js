// Actions library: the built-in Essentials presets, their categories, search and preview rules.
// Pure data and functions (no DOM, no app state) so they run in Node tests.
// The presets and their names are Strata's own; only the category names follow Photoshop's
// Actions panel (Window › Actions › Essentials).

export const ESSENTIAL_CATEGORIES = [
  { id: 'basic', name: 'Basic Adjustments', icon: 'adjust', color: '#2680eb' },
  { id: 'subject', name: 'Subject & Background', icon: 'subject', color: '#2d9d78' },
  { id: 'creative', name: 'Creative Effects', icon: 'sparkle', color: '#b45ee0' },
  { id: 'guides', name: 'Guides', icon: 'ruler', color: '#d9a400' },
  { id: 'resize', name: 'Resize', icon: 'transform', color: '#e07a3e' },
  { id: 'export', name: 'Export', icon: 'open', color: '#7a8ea8' },
];

// Steps that must never run during a hover preview: they write files, close documents,
// download or run AI models, or open a dialog.
export const NO_PREVIEW = new Set([
  'exportPng', 'exportJpeg', 'saveAndClose', 'save', 'saveAs', 'close',
  'selectSubject', 'selectSky', 'removeBackground', 'contentAwareFill', 'generativeFill',
  'newDoc', 'open', 'batch', 'modifySel', 'newGuide', 'flatten',
]);

// Steps that change pixels of the active layer and so need a pixel layer to preview without a prompt.
const NEEDS_PIXELS = new Set([
  'filterApply', 'adjustmentApply', 'autoTone', 'autoContrast', 'autoColor', 'desaturate', 'equalize',
  'gaussianQuick', 'fillFg', 'fillBg',
]);

// Commands that need the on-device Select Subject model.
const NEEDS_AI = new Set(['selectSubject', 'selectSky', 'removeBackground']);

const S = (cmd, ...args) => ({ cmd, args });
const adjLayer = (type, params, name) => S('adjustmentLayerApply', type, params, name);

export const ESSENTIALS = [
  // ---------- Basic Adjustments ----------
  { id: 'ess-auto-fix', icon: 'magicWand', category: 'basic', name: 'Auto Tone and Color', description: 'Balances tones and removes colour casts automatically.',
    keywords: ['auto', 'fix', 'correct', 'enhance', 'balance', 'color cast', 'one click', 'improve'], scopable: true,
    steps: [S('duplicateLayer'), S('autoTone'), S('autoColor')] },
  { id: 'ess-make-pop', icon: 'sponge', category: 'basic', name: 'Make It Pop', description: 'Adds vibrance and contrast for livelier colour.',
    keywords: ['pop', 'vivid', 'vibrant', 'punchy', 'colorful', 'saturate', 'boost', 'lively'], scopable: true,
    steps: [adjLayer('vibrance', { vibrance: 45, saturation: 8 }, 'Pop Vibrance'), adjLayer('brightnessContrast', { brightness: 0, contrast: 18, legacy: false }, 'Pop Contrast')] },
  { id: 'ess-brighten', icon: 'dodge', category: 'basic', name: 'Brighten', description: 'Lifts the midtones without clipping highlights.',
    keywords: ['bright', 'brighter', 'lighten', 'light', 'underexposed', 'too dark', 'dark photo', 'exposure'], scopable: true,
    steps: [adjLayer('levels', { channels: { rgb: { inBlack: 0, inWhite: 255, gamma: 1.35, outBlack: 0, outWhite: 255 } } }, 'Brighten')] },
  { id: 'ess-darken', icon: 'burn', category: 'basic', name: 'Darken', description: 'Deepens the midtones and keeps the highlights.',
    keywords: ['dark', 'darker', 'overexposed', 'too bright', 'moody', 'exposure', 'deepen'], scopable: true,
    steps: [adjLayer('levels', { channels: { rgb: { inBlack: 0, inWhite: 255, gamma: 0.75, outBlack: 0, outWhite: 255 } } }, 'Darken')] },
  { id: 'ess-contrast', icon: 'adjust', category: 'basic', name: 'Increase Contrast', description: 'A gentle S-curve for more depth.',
    keywords: ['contrast', 'depth', 'flat', 'dull', 'punch', 'curve', 'crisp'], scopable: true,
    steps: [adjLayer('curves', { channels: { rgb: [[0, 0], [64, 52], [192, 205], [255, 255]] } }, 'Contrast Curve')] },
  { id: 'ess-warm', icon: 'palette', category: 'basic', name: 'Warm Up', description: 'A warm photo filter for golden light.',
    keywords: ['warm', 'warmer', 'golden', 'sunset', 'orange', 'cozy', 'white balance', 'temperature'], scopable: true,
    steps: [adjLayer('photoFilter', { color: '#ec8a00', density: 25, preserveLuminosity: true }, 'Warm Up')] },
  { id: 'ess-cool', icon: 'sky', category: 'basic', name: 'Cool Down', description: 'A cool photo filter for crisp, blue light.',
    keywords: ['cool', 'cooler', 'cold', 'blue', 'winter', 'icy', 'white balance', 'temperature'], scopable: true,
    steps: [adjLayer('photoFilter', { color: '#006dff', density: 25, preserveLuminosity: true }, 'Cool Down')] },
  { id: 'ess-dehaze', icon: 'feather', category: 'basic', name: 'Reduce Haze', description: 'Sets a deeper black point and adds clarity to hazy scenes.',
    keywords: ['haze', 'hazy', 'fog', 'foggy', 'mist', 'dehaze', 'clear', 'washed out', 'remove haze'], scopable: true,
    steps: [adjLayer('levels', { channels: { rgb: { inBlack: 18, inWhite: 248, gamma: 0.95, outBlack: 0, outWhite: 255 } } }, 'Haze Levels'), adjLayer('vibrance', { vibrance: 20, saturation: 0 }, 'Haze Vibrance')] },
  { id: 'ess-sharpen', icon: 'sharpenTool', category: 'basic', name: 'Sharpen Details', description: 'Unsharp Mask on a copy of the layer.',
    keywords: ['sharp', 'sharpen', 'crisp', 'detail', 'details', 'focus', 'blurry', 'soft'], scopable: true,
    steps: [S('duplicateLayer'), S('filterApply', 'unsharpMask', { amount: 80, radius: 1.2, threshold: 2 })] },
  { id: 'ess-denoise', icon: 'blurTool', category: 'basic', name: 'Reduce Noise', description: 'Smooths luminance and colour noise on a copy of the layer.',
    keywords: ['noise', 'noisy', 'grain', 'grainy', 'denoise', 'clean', 'smooth', 'iso'], scopable: true,
    steps: [S('duplicateLayer'), S('filterApply', 'reduceNoise', { strength: 6, preserveDetails: 60, reduceColorNoise: 45 })] },

  // ---------- Subject & Background (need Select Subject) ----------
  { id: 'ess-select-subject', icon: 'subject', category: 'subject', name: 'Select Subject', description: 'Selects the main subject of the image.',
    keywords: ['select', 'subject', 'person', 'object', 'selection', 'mask'],
    steps: [S('selectSubject')] },
  { id: 'ess-remove-bg', icon: 'removeBg', category: 'subject', name: 'Remove Background', description: 'Hides the background with a layer mask.',
    keywords: ['remove', 'background', 'cut out', 'transparent', 'isolate', 'delete background', 'mask'],
    steps: [S('duplicateLayer'), S('removeBackground')] },
  { id: 'ess-cutout', icon: 'layers', category: 'subject', name: 'Subject to New Layer', description: 'Copies the subject onto its own layer.',
    keywords: ['subject', 'cut out', 'extract', 'copy', 'isolate', 'new layer'],
    steps: [S('selectSubject'), S('layerViaCopy')] },
  { id: 'ess-blur-bg', icon: 'blurTool', category: 'subject', name: 'Blur Background', description: 'Blurs everything except the subject.',
    keywords: ['blur', 'background', 'bokeh', 'depth of field', 'portrait', 'soften background', 'focus'],
    steps: [S('duplicateLayer'), S('selectSubject'), S('inverse'), S('filterApply', 'gaussianBlur', { radius: 12 }), S('deselect')] },
  { id: 'ess-bw-bg', icon: 'quickMask', category: 'subject', name: 'Black and White Background', description: 'Keeps the subject in colour and removes colour from the rest.',
    keywords: ['black and white', 'background', 'color splash', 'selective color', 'monochrome', 'grayscale'],
    steps: [S('selectSubject'), S('inverse'), adjLayer('blackWhite', {}, 'Background B&W')] },
  { id: 'ess-darken-bg', icon: 'burn', category: 'subject', name: 'Darken Background', description: 'Darkens everything except the subject.',
    keywords: ['darken', 'background', 'spotlight', 'vignette', 'moody', 'emphasis'],
    steps: [S('selectSubject'), S('inverse'), adjLayer('levels', { channels: { rgb: { inBlack: 0, inWhite: 255, gamma: 0.6, outBlack: 0, outWhite: 255 } } }, 'Darken Background')] },

  // ---------- Creative Effects ----------
  { id: 'ess-bw', icon: 'adjust', category: 'creative', name: 'Black and White', description: 'A neutral black and white conversion.',
    keywords: ['black and white', 'bw', 'b&w', 'monochrome', 'grayscale', 'greyscale', 'mono'], scopable: true,
    steps: [adjLayer('blackWhite', {}, 'Black & White')] },
  { id: 'ess-bw-drama', icon: 'eye', category: 'creative', name: 'Dramatic Black and White', description: 'High-contrast black and white with deep skies.',
    keywords: ['black and white', 'dramatic', 'contrast', 'moody', 'monochrome', 'noir'], scopable: true,
    steps: [adjLayer('blackWhite', { reds: 60, yellows: 70, greens: 30, cyans: 30, blues: 0, magentas: 70 }, 'Dramatic B&W'), adjLayer('curves', { channels: { rgb: [[0, 0], [70, 45], [190, 215], [255, 255]] } }, 'Dramatic Contrast')] },
  { id: 'ess-sepia', icon: 'camera', category: 'creative', name: 'Sepia Tone', description: 'Warm brown monochrome.',
    keywords: ['sepia', 'brown', 'old', 'antique', 'vintage', 'aged', 'retro'], scopable: true,
    steps: [adjLayer('blackWhite', { tint: true, tintHue: 35, tintSat: 25 }, 'Sepia')] },
  { id: 'ess-vintage', icon: 'filmstrip', category: 'creative', name: 'Faded Film', description: 'Lifted blacks, softer colour and a warm cast.',
    keywords: ['vintage', 'film', 'faded', 'retro', 'matte', 'analog', 'old', 'nostalgic'], scopable: true,
    steps: [adjLayer('curves', { channels: { rgb: [[0, 38], [128, 130], [255, 236]] } }, 'Fade'), adjLayer('vibrance', { vibrance: -25, saturation: 0 }, 'Muted Colour'), adjLayer('photoFilter', { color: '#ec8a00', density: 15, preserveLuminosity: true }, 'Warm Cast')] },
  { id: 'ess-glow', icon: 'sparkle', category: 'creative', name: 'Soft Glow', description: 'A dreamy glow from a blurred Screen copy.',
    keywords: ['glow', 'dreamy', 'soft', 'bloom', 'ethereal', 'haze', 'romantic'], scopable: true,
    steps: [S('duplicateLayer'), S('filterApply', 'gaussianBlur', { radius: 10 }), S('setLayerBlend', 'screen'), S('setLayerOpacity', 45)] },
  { id: 'ess-grain', icon: 'feather', category: 'creative', name: 'Film Grain', description: 'Monochromatic grain on a copy of the layer.',
    keywords: ['grain', 'film', 'noise', 'texture', 'analog', 'gritty'], scopable: true,
    steps: [S('duplicateLayer'), S('filterApply', 'addNoise', { amount: 6, distribution: 'gaussian', monochromatic: true })] },
  { id: 'ess-duotone', icon: 'gradient', category: 'creative', name: 'Duotone', description: 'Maps shadows to deep blue and highlights to peach.',
    keywords: ['duotone', 'two tone', 'gradient', 'color grade', 'poster', 'tint'], scopable: true,
    steps: [adjLayer('gradientMap', { stops: [{ pos: 0, color: '#1b2a5c' }, { pos: 1, color: '#ffc9a3' }], reverse: false }, 'Duotone')] },
  { id: 'ess-invert', icon: 'invert', category: 'creative', name: 'Invert Colors', description: 'A negative of the image.',
    keywords: ['invert', 'negative', 'reverse', 'opposite'], scopable: true,
    steps: [adjLayer('invert', {}, 'Invert')] },
  { id: 'ess-posterize', icon: 'swatches', category: 'creative', name: 'Poster Look', description: 'Flat bands of colour.',
    keywords: ['poster', 'posterize', 'pop art', 'flat', 'cartoon', 'graphic'], scopable: true,
    steps: [adjLayer('posterize', { levels: 6 }, 'Poster')] },
  { id: 'ess-oil', icon: 'brush', category: 'creative', name: 'Oil Painting', description: 'Painterly strokes on a copy of the layer.',
    keywords: ['oil', 'paint', 'painting', 'painterly', 'art', 'artistic', 'brush'], scopable: true,
    steps: [S('duplicateLayer'), S('filterApply', 'oilPaint', { stylization: 2.5, cleanliness: 5, shine: 1 })] },

  // ---------- Guides ----------
  { id: 'ess-guides-thirds', icon: 'ruler', category: 'guides', name: 'Rule of Thirds Guides', description: 'Guides that split the canvas into thirds.',
    keywords: ['guides', 'thirds', 'rule of thirds', 'grid', 'composition', 'layout'],
    steps: [S('guideLayoutApply', 'thirds')] },
  { id: 'ess-guides-center', icon: 'alignCenterH', category: 'guides', name: 'Center Guides', description: 'A horizontal and a vertical guide through the centre.',
    keywords: ['guides', 'center', 'centre', 'middle', 'align', 'layout'],
    steps: [S('guideLayoutApply', 'center')] },
  { id: 'ess-guides-golden', icon: 'warp', category: 'guides', name: 'Golden Ratio Guides', description: 'Guides at the golden section.',
    keywords: ['guides', 'golden ratio', 'phi', 'composition', 'layout'],
    steps: [S('guideLayoutApply', 'golden')] },
  { id: 'ess-guides-margins', icon: 'marqueeRect', category: 'guides', name: 'Margin Guides', description: 'Guides 5% in from each edge.',
    keywords: ['guides', 'margin', 'margins', 'safe area', 'border', 'print', 'layout'],
    steps: [S('guideLayoutApply', 'margins')] },
  { id: 'ess-guides-clear', icon: 'trash', category: 'guides', name: 'Clear Guides', description: 'Removes every guide.',
    keywords: ['guides', 'clear', 'remove', 'delete'],
    steps: [S('guideLayoutApply', 'clear')] },

  // ---------- Resize ----------
  { id: 'ess-resize-1080', icon: 'transform', category: 'resize', name: 'Fit Within 1080 px', description: 'Scales the image down so the long edge is 1080 px.',
    keywords: ['resize', 'scale', 'smaller', 'social', 'instagram', '1080', 'shrink'],
    steps: [S('imageSizeApply', { fit: 1080 })] },
  { id: 'ess-resize-2048', icon: 'transform', category: 'resize', name: 'Fit Within 2048 px', description: 'Scales the image down so the long edge is 2048 px.',
    keywords: ['resize', 'scale', 'smaller', 'web', '2048', 'shrink'],
    steps: [S('imageSizeApply', { fit: 2048 })] },
  { id: 'ess-resize-half', icon: 'crop', category: 'resize', name: 'Resize to 50%', description: 'Halves the width and height.',
    keywords: ['resize', 'scale', 'half', '50', 'smaller', 'shrink', 'reduce'],
    steps: [S('imageSizeApply', { scale: 0.5 })] },
  { id: 'ess-resize-double', icon: 'crop', category: 'resize', name: 'Resize to 200%', description: 'Doubles the width and height.',
    keywords: ['resize', 'scale', 'double', '200', 'bigger', 'enlarge', 'upscale'],
    steps: [S('imageSizeApply', { scale: 2 })] },
  { id: 'ess-rotate-cw', icon: 'rotate', category: 'resize', name: 'Rotate 90° Clockwise', description: 'Rotates the whole canvas.',
    keywords: ['rotate', 'turn', 'orientation', 'portrait', 'landscape', 'clockwise'],
    steps: [S('rotateCanvas', 'cw')] },
  { id: 'ess-flip-h', icon: 'flipH', category: 'resize', name: 'Flip Canvas Horizontal', description: 'Mirrors the whole canvas.',
    keywords: ['flip', 'mirror', 'horizontal', 'reverse'],
    steps: [S('rotateCanvas', 'flipH')] },

  // ---------- Export ----------
  { id: 'ess-export-jpeg', icon: 'open', category: 'export', name: 'Export as JPEG', description: 'Saves a JPEG copy of the image.',
    keywords: ['export', 'save', 'jpeg', 'jpg', 'share', 'file'],
    steps: [S('exportJpeg')] },
  { id: 'ess-export-png', icon: 'open', category: 'export', name: 'Export as PNG', description: 'Saves a PNG copy with transparency.',
    keywords: ['export', 'save', 'png', 'transparent', 'file'],
    steps: [S('exportPng')] },
  { id: 'ess-export-web', icon: 'open', category: 'export', name: 'Web Ready JPEG (1920 px)', description: 'Flattens, fits within 1920 px and saves a JPEG.',
    keywords: ['export', 'web', 'website', 'blog', 'email', 'jpeg', 'small', '1920'],
    steps: [S('flatten'), S('imageSizeApply', { fit: 1920 }), S('exportJpeg')] },
  { id: 'ess-flatten', icon: 'layers', category: 'export', name: 'Flatten Image', description: 'Merges all layers into a Background.',
    keywords: ['flatten', 'merge', 'single layer', 'combine'],
    steps: [S('flatten')] },
];

// ---------- preview and AI rules ----------

/** True when every enabled step of the action may run during a hover preview. */
export function canPreviewSteps(steps) {
  const on = (steps || []).filter((s) => s && s.on !== false);
  return on.length > 0 && on.every((s) => !NO_PREVIEW.has(s.cmd));
}

/** True when some enabled step changes the active layer's pixels directly. */
export function needsPixelLayer(steps) {
  for (const s of steps || []) {
    if (!s || s.on === false) continue;
    if (s.cmd === 'duplicateLayer' || s.cmd === 'layerViaCopy' || s.cmd === 'newLayer') return false; // works on a copy; the copy has the same kind
    if (NEEDS_PIXELS.has(s.cmd)) return true;
  }
  return false;
}

/** True when the action uses an on-device AI model. */
export function needsAI(steps) {
  return (steps || []).some((s) => s && s.on !== false && NEEDS_AI.has(s.cmd));
}

// ---------- search ----------

const STOP = new Set(['a', 'an', 'the', 'it', 'its', 'my', 'me', 'make', 'this', 'that', 'to', 'of', 'and', 'for', 'with', 'please', 'more', 'some', 'look', 'image', 'photo', 'picture', 'pic', 'add', 'give', 'i', 'want', 'how', 'do', 'can', 'you', 'in', 'on', 'is', 'be']);

// Everyday words mapped to the words the presets use.
const SYNONYMS = {
  colour: 'color', colours: 'color', colors: 'color', grey: 'gray', greyscale: 'grayscale', centre: 'center',
  lighter: 'brighten', brighter: 'brighten', bright: 'brighten', dark: 'darken', darker: 'darken',
  vivid: 'pop', punchy: 'pop', vibrant: 'pop', saturated: 'pop', saturation: 'saturate',
  bokeh: 'blur', blurry: 'sharpen', crisp: 'sharpen', sharper: 'sharpen',
  bw: 'black', mono: 'monochrome', retro: 'vintage', old: 'vintage', analog: 'film', analogue: 'film',
  fog: 'haze', foggy: 'haze', hazy: 'haze', misty: 'haze', mist: 'haze',
  grainy: 'grain', noisy: 'noise', bigger: 'enlarge', smaller: 'shrink', mirror: 'flip',
  cutout: 'cut', isolate: 'cut', person: 'subject', people: 'subject', portrait: 'subject',
  save: 'export', jpg: 'jpeg', warmer: 'warm', cooler: 'cool', colder: 'cool',
};

function stem(w) {
  if (w.length > 4 && w.endsWith('ing')) return w.slice(0, -3);
  if (w.length > 3 && w.endsWith('es') && !w.endsWith('ses')) return w.slice(0, -2);
  if (w.length > 3 && w.endsWith('s') && !w.endsWith('ss')) return w.slice(0, -1);
  return w;
}

/** Lower-case words of a query, with stop words dropped and synonyms mapped. */
export function tokenize(text) {
  const words = String(text || '').toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9%°]+/g, ' ').trim().split(/\s+/).filter(Boolean);
  const out = [];
  for (const w of words) {
    if (STOP.has(w)) continue;
    const m = SYNONYMS[w] || w;
    out.push(stem(m));
  }
  return out;
}

/**
 * Score one action against a query. Each entry is { name, description?, category?, keywords? }.
 * Returns 0 when some query word matches nothing, otherwise a positive score (higher is better).
 */
export function scoreAction(query, entry) {
  const q = tokenize(query);
  if (!q.length) return 0;
  const name = tokenize(entry.name);
  const desc = tokenize(entry.description);
  const cat = tokenize(entry.category);
  const kw = tokenize((entry.keywords || []).join(' '));
  const full = String(entry.name || '').toLowerCase();
  let score = 0;
  for (const w of q) {
    const hit = (arr) => arr.some((t) => t === w) ? 2 : arr.some((t) => t.startsWith(w) || (w.length > 3 && t.includes(w))) ? 1 : 0;
    const s = hit(name) * 5 + hit(kw) * 3 + hit(cat) * 2 + hit(desc);
    if (!s) return 0;
    score += s;
  }
  if (full.startsWith(String(query).trim().toLowerCase())) score += 6;
  return score;
}

/** Filter and sort entries by a query. Entries keep their order when the query is empty. */
export function searchActions(query, entries) {
  if (!tokenize(query).length) return entries.slice();
  return entries
    .map((e, i) => ({ e, i, s: scoreAction(query, e) }))
    .filter((r) => r.s > 0)
    .sort((a, b) => b.s - a.s || a.i - b.i)
    .map((r) => r.e);
}

// ---------- guide layouts ----------

/** Guides for a named layout, as { axis: 'x' | 'y', pos } in pixels. */
export function guideLayout(kind, width, height) {
  const at = (fr) => [...fr.map((f) => ({ axis: 'x', pos: Math.round(width * f) })), ...fr.map((f) => ({ axis: 'y', pos: Math.round(height * f) }))];
  if (kind === 'thirds') return at([1 / 3, 2 / 3]);
  if (kind === 'center') return at([0.5]);
  if (kind === 'golden') { const g = 1 / 1.618034; return at([1 - g, g]); }
  if (kind === 'margins') return at([0.05, 0.95]);
  return [];
}

/** Target size for imageSizeApply options: { fit } (long edge, only shrinks) or { scale }. */
export function resizeTarget(o, width, height) {
  if (o && o.fit) {
    const s = Math.min(1, o.fit / Math.max(width, height));
    return { width: Math.max(1, Math.round(width * s)), height: Math.max(1, Math.round(height * s)) };
  }
  if (o && o.scale) return { width: Math.max(1, Math.round(width * o.scale)), height: Math.max(1, Math.round(height * o.scale)) };
  return { width: o?.width || width, height: o?.height || height };
}
