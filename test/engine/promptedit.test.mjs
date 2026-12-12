// Node tests for the pure part of src/js/ai/promptedit.js (Prompt to Edit, Dynamic Layer, Markup).
// Run: node test/engine/promptedit.test.mjs
import {
  blendFrames, intensityPrompt, markupPrompt, markupHasContent, promptLayerName, amountToT, DYNAMIC_STEPS, MARKUP_DEFAULTS,
} from '../../src/js/ai/promptedit.js';

let failures = 0;
let passes = 0;
const check = (c, m) => {
  if (c) passes++;
  else {
    failures++;
    console.log('  FAIL:', m);
  }
};
const section = (n) => console.log('-', n);
const solid = (w, h, rgba) => {
  const d = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < d.length; i += 4) d.set(rgba, i);
  return { data: d, width: w, height: h };
};
const px = (img, x, y) => Array.from(img.data.slice((y * img.width + x) * 4, (y * img.width + x) * 4 + 4));
const near = (a, b, tol = 1) => a.every((v, i) => Math.abs(v - b[i]) <= tol);

section('blendFrames ends and middle');
{
  const A = solid(4, 3, [0, 0, 0, 255]);
  const B = solid(4, 3, [200, 100, 50, 255]);
  const frames = [{ t: 0, img: A }, { t: 1, img: B }];
  check(near(px(blendFrames(frames, 0), 1, 1), [0, 0, 0, 255], 0), 't=0 gives the original');
  check(near(px(blendFrames(frames, 1), 1, 1), [200, 100, 50, 255], 0), 't=1 gives the edit');
  check(near(px(blendFrames(frames, 0.5), 2, 2), [100, 50, 25, 255]), 't=0.5 is halfway');
  check(near(px(blendFrames(frames, 0.25), 0, 0), [50, 25, 13, 255]), 't=0.25 is a quarter of the way');
  const out = blendFrames(frames, 0);
  check(out.data !== A.data, 'returns a new buffer');
  check(out.width === 4 && out.height === 3, 'keeps the size');
}

section('blendFrames clamps and sorts');
{
  const A = solid(2, 2, [10, 10, 10, 255]);
  const B = solid(2, 2, [250, 250, 250, 255]);
  const frames = [{ t: 1, img: B }, { t: 0, img: A }];
  check(near(px(blendFrames(frames, -3), 0, 0), [10, 10, 10, 255], 0), 'below 0 clamps to the original');
  check(near(px(blendFrames(frames, 7), 0, 0), [250, 250, 250, 255], 0), 'above 1 clamps to the edit');
  check(near(px(blendFrames(frames, 0.5), 0, 0), [130, 130, 130, 255]), 'unsorted frames are sorted');
}

section('blendFrames uses the in-between frames');
{
  const f0 = solid(2, 2, [0, 0, 0, 255]);
  const f25 = solid(2, 2, [255, 0, 0, 255]);
  const f50 = solid(2, 2, [0, 255, 0, 255]);
  const f75 = solid(2, 2, [0, 0, 255, 255]);
  const f1 = solid(2, 2, [255, 255, 255, 255]);
  const frames = [{ t: 0, img: f0 }, { t: 0.25, img: f25 }, { t: 0.5, img: f50 }, { t: 0.75, img: f75 }, { t: 1, img: f1 }];
  check(near(px(blendFrames(frames, 0.25), 0, 0), [255, 0, 0, 255], 0), 'exact frame position returns that frame');
  check(near(px(blendFrames(frames, 0.5), 1, 1), [0, 255, 0, 255], 0), 'middle frame');
  check(near(px(blendFrames(frames, 0.375), 0, 0), [128, 128, 0, 255]), 'between 0.25 and 0.5');
  check(near(px(blendFrames(frames, 0.875), 0, 0), [128, 128, 255, 255]), 'between 0.75 and 1');
  check(near(px(blendFrames(frames, 0.125), 0, 0), [128, 0, 0, 255]), 'between 0 and 0.25');
}

section('blendFrames with transparency');
{
  const A = solid(1, 1, [255, 0, 0, 0]);
  const B = solid(1, 1, [0, 0, 255, 255]);
  const mid = px(blendFrames([{ t: 0, img: A }, { t: 1, img: B }], 0.5), 0, 0);
  check(near(mid, [0, 0, 255, 128]), 'a transparent pixel adds no colour (premultiplied mix): ' + mid);
  const Z = solid(1, 1, [9, 9, 9, 0]);
  const zz = px(blendFrames([{ t: 0, img: Z }, { t: 1, img: Z }], 0.5), 0, 0);
  check(zz[3] === 0, 'two transparent pixels stay transparent');
}

section('blendFrames errors');
{
  let threw = false;
  try {
    blendFrames([], 0.5);
  } catch {
    threw = true;
  }
  check(threw, 'no frames throws');
  threw = false;
  try {
    blendFrames([{ t: 0, img: solid(2, 2, [0, 0, 0, 255]) }, { t: 1, img: solid(3, 2, [0, 0, 0, 255]) }], 0.5);
  } catch {
    threw = true;
  }
  check(threw, 'frames of different sizes throw');
  const one = blendFrames([{ t: 0, img: solid(1, 1, [5, 6, 7, 255]) }], 0.8);
  check(near(px(one, 0, 0), [5, 6, 7, 255], 0), 'a single frame is returned as is');
}

section('amountToT and steps');
{
  check(amountToT(0) === 0 && amountToT(100) === 1 && amountToT(50) === 0.5, 'slider 0..100 maps to 0..1');
  check(amountToT(-5) === 0 && amountToT(140) === 1 && amountToT('x') === 0, 'slider values are clamped');
  check(DYNAMIC_STEPS.length === 3 && DYNAMIC_STEPS.every((t, i) => t > 0 && t < 1 && (i === 0 || t > DYNAMIC_STEPS[i - 1])), 'in-between steps are ordered inside 0..1');
}

section('prompts');
{
  const ip = intensityPrompt('make it winter', 0.5);
  check(ip.startsWith('make it winter'), 'intensity prompt keeps the instruction');
  check(ip.includes('50%'), 'intensity prompt names the strength');
  check(intensityPrompt('x', 2).includes('100%') && intensityPrompt('x', -1).includes('0%'), 'intensity is clamped');

  const mp = markupPrompt('warm up the lighting', { strokes: true, notes: [{ text: 'add a red balloon' }, { text: '  ' }], color: '#ff2d55', hasOriginal: true });
  check(mp.includes('#ff2d55'), 'markup prompt names the colour');
  check(mp.includes('"add a red balloon"'), 'markup prompt quotes the notes');
  check(!mp.includes('""'), 'empty notes are left out');
  check(mp.includes('Brush strokes'), 'markup prompt explains strokes');
  check(mp.includes('without the markup'), 'markup prompt mentions the clean reference');
  check(mp.includes('Overall instruction: warm up the lighting'), 'markup prompt carries the typed instruction');
  check(mp.includes('remove every trace'), 'markup prompt asks for the markup to be removed');
  const mp2 = markupPrompt('', { notes: [{ text: 'sky to sunset' }] });
  check(!mp2.includes('Brush strokes') && !mp2.includes('Overall instruction') && !mp2.includes('reference image'), 'notes-only markup prompt');
  check(mp2.includes(MARKUP_DEFAULTS.color), 'default colour is named');
}

section('markupHasContent and layer names');
{
  check(!markupHasContent(null), 'no markup');
  check(!markupHasContent({ strokes: false, notes: [] }), 'empty markup');
  check(!markupHasContent({ strokes: false, notes: [{ text: '  ' }] }), 'blank note only');
  check(markupHasContent({ strokes: true, notes: [] }), 'strokes count');
  check(markupHasContent({ strokes: false, notes: [{ text: 'hi' }] }), 'notes count');
  check(promptLayerName('') === 'Prompt to Edit', 'empty prompt name');
  check(promptLayerName('  make   it  night ') === 'make it night', 'whitespace collapsed');
  const long = promptLayerName('a'.repeat(80));
  check(long.length === 40 && long.endsWith('…'), 'long prompts are shortened to 40 characters');
}

console.log(`promptedit: ${passes} passed, ${failures} failed`);
if (failures) process.exit(1);
