// Node tests for src/js/engine/viewpoint.js (Rotate Object and Camera Angles, P4.9)
// Run: node test/engine/viewpoint.test.mjs
import {
  ROTATE_LIMITS, CAMERA_PRESETS, cameraPreset, cameraPrompt, wrapAngle, describeRotation, rotatePrompt,
  makeImage, contentBounds, rotateArea, KEY_COLORS, pickKeyColor, onKeyColor, borderColor, keyOut, coverage,
} from '../../src/js/engine/viewpoint.js';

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

function img(w, h, fn) {
  const im = makeImage(w, h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const c = fn(x, y);
      const o = (y * w + x) * 4;
      im.data[o] = c[0];
      im.data[o + 1] = c[1];
      im.data[o + 2] = c[2];
      im.data[o + 3] = c.length > 3 ? c[3] : 255;
    }
  }
  return im;
}
const px = (im, x, y) => Array.from(im.data.slice((y * im.width + x) * 4, (y * im.width + x) * 4 + 4));

section('camera presets');
{
  check(CAMERA_PRESETS.map((p) => p.label).join('|') === 'Level horizon|Close-up|Wide shot|Centered reframe|High angle|Low angle', 'the six presets in Photoshop order');
  check(new Set(CAMERA_PRESETS.map((p) => p.id)).size === 6, 'preset ids are unique');
  check(cameraPreset('highAngle').label === 'High angle' && cameraPreset('nope') === null, 'cameraPreset looks up by id');
  const p = cameraPrompt('lowAngle');
  check(/low camera angle/.test(p) && /Do not add or remove objects/.test(p), 'low angle prompt describes the view and keeps the scene');
  check(cameraPrompt('closeUp', '  keep the dog  ').endsWith('keep the dog'), 'extra text is appended, trimmed');
  let threw = false;
  try {
    cameraPrompt('bogus');
  } catch (e) {
    threw = /Unknown camera angle/.test(e.message);
  }
  check(threw, 'unknown preset throws a clear error');
}

section('rotation wording');
{
  check(wrapAngle(190) === -170 && wrapAngle(-190) === 170 && wrapAngle(360) === 0 && wrapAngle(180) === 180, 'wrapAngle normalises to -180..180');
  check(ROTATE_LIMITS.rotate.min === -180 && ROTATE_LIMITS.tumble.max === 90, 'limits');
  check(describeRotation(0, 0) === '', 'no rotation, no words');
  const r = describeRotation(45, 0);
  check(/45 degrees/.test(r) && /viewer's right/.test(r) && /left side/.test(r), 'positive rotate turns the front to the right: ' + r);
  const l = describeRotation(-30, 0);
  check(/30 degrees/.test(l) && /viewer's left/.test(l) && /right side/.test(l), 'negative rotate turns the front to the left');
  check(/180 degrees/.test(describeRotation(180, 0)) && /back/.test(describeRotation(-180, 0)), '180 shows the back');
  check(/toward the viewer/.test(describeRotation(0, 20)) && /top surface/.test(describeRotation(0, 20)), 'positive tumble shows the top');
  check(/underside/.test(describeRotation(0, -20)), 'negative tumble shows the underside');
  check(/90 degrees/.test(describeRotation(0, 200)), 'tumble is clamped to 90');
  const both = describeRotation(30, 15);
  check(both.includes(', and '), 'rotate and tumble are joined');
  const p = rotatePrompt({ rotate: 30, tumble: 0, key: [0, 177, 64] });
  check(p.startsWith('Show the same object from a new angle') && p.includes('rgb(0, 177, 64)') && /no shadow/.test(p), 'rotate prompt names the key colour and asks for no shadow');
  check(rotatePrompt({}).includes('same angle'), 'zero rotation still gives a usable prompt');
  check(rotatePrompt({ rotate: 10, extra: 'it is a teapot' }).endsWith('it is a teapot'), 'extra text appended');
}

section('bounds and area');
{
  const im = img(50, 40, (x, y) => (x >= 10 && x < 20 && y >= 5 && y < 35 ? [200, 0, 0, 255] : [0, 0, 0, 0]));
  const b = contentBounds(im);
  check(b && b.x === 10 && b.y === 5 && b.w === 10 && b.h === 30, 'contentBounds: ' + JSON.stringify(b));
  check(contentBounds(makeImage(4, 4)) === null, 'empty image has no bounds');
  const a = rotateArea(b, 0.2);
  check(a.w === a.h && a.w === 42, 'area is a square of the long side plus padding: ' + JSON.stringify(a));
  check(Math.abs(a.x + a.w / 2 - 15) <= 1 && Math.abs(a.y + a.h / 2 - 20) <= 1, 'area is centred on the object');
}

section('key colour choice');
{
  const green = img(20, 20, (x, y) => (x > 5 && x < 15 ? [10, 180, 60, 255] : [0, 0, 0, 0]));
  const k = pickKeyColor(green);
  check(!(k[0] === 0 && k[1] === 177 && k[2] === 64), 'a green object does not get a green key: ' + k);
  const red = img(20, 20, () => [200, 30, 30, 255]);
  check(pickKeyColor(red).join() === KEY_COLORS[0].join(), 'a red object gets green');
  const magentaGreen = img(20, 20, (x) => (x < 10 ? [250, 10, 250, 255] : [5, 175, 70, 255]));
  const k2 = pickKeyColor(magentaGreen);
  check(k2.join() !== '255,0,255' && k2.join() !== '0,177,64', 'an object using green and magenta gets another key: ' + k2);
  check(pickKeyColor(makeImage(5, 5)).length === 3, 'a transparent image still gets a key');
}

section('on key colour');
{
  const im = img(4, 1, (x) => [[255, 0, 0, 255], [255, 0, 0, 0], [255, 0, 0, 128], [10, 20, 30, 255]][x]);
  const o = onKeyColor(im, [0, 177, 64]);
  check(px(o, 0, 0).join() === '255,0,0,255', 'opaque pixel kept');
  check(px(o, 1, 0).join() === '0,177,64,255', 'transparent pixel becomes key');
  const m = px(o, 2, 0);
  check(Math.abs(m[0] - 128) <= 1 && Math.abs(m[1] - 88) <= 1 && m[3] === 255, 'half alpha mixes: ' + m);
  check(coverage(o) === 1, 'result is opaque');
}

section('border colour and key out');
{
  // A backend result: object on a slightly shifted green, with a soft edge and a green spot inside.
  const K = [6, 170, 70];
  const W = 60;
  const H = 50;
  const res = img(W, H, (x, y) => {
    const d = Math.hypot(x - 30, y - 25);
    if (d < 4) return [6, 170, 70];            // key-coloured spot inside the object
    if (d < 15) return [200, 60, 40];          // object
    if (d < 17) {                               // soft edge: 50% object over key
      return [Math.round((200 + K[0]) / 2), Math.round((60 + K[1]) / 2), Math.round((40 + K[2]) / 2)];
    }
    return K;
  });
  const bc = borderColor(res);
  check(bc.join() === K.join(), 'borderColor finds the returned background: ' + bc);
  const out = keyOut(res, { expected: [0, 177, 64] });
  check(px(out, 0, 0)[3] === 0 && px(out, W - 1, H - 1)[3] === 0, 'background becomes transparent');
  check(px(out, 30, 15)[3] === 255 && px(out, 30, 15).slice(0, 3).join() === '200,60,40', 'object kept as it was');
  check(px(out, 30, 25)[3] === 255, 'key colour inside the object is kept (not connected to the border)');
  // An edge pixel at distance 16 from the centre.
  const e = px(out, 46, 25);
  check(e[3] > 40 && e[3] < 230, 'edge pixel gets partial alpha: ' + e[3]);
  check(Math.abs(e[1] - 60) < 45, 'edge pixel has the key taken out of its colour: ' + e);
  const cov = coverage(out);
  check(cov > 0.2 && cov < 0.4, 'coverage about the object area: ' + cov.toFixed(3));
  // A result where the backend painted a whole new background: almost nothing is keyed.
  const busy = img(W, H, (x, y) => [(x * 9) % 256, (y * 7) % 256, (x * y) % 256]);
  check(coverage(keyOut(busy)) > 0.97, 'a repainted background is not keyed away');
  // A smooth repainted background (a sky) is left whole, not partly keyed.
  const sky = img(W, H, (x, y) => [90 + y, 140 + y, 220]);
  const skyOut = keyOut(sky, { expected: [0, 177, 64] });
  check(coverage(skyOut) === 1 && px(skyOut, 3, 3).join() === px(sky, 3, 3).join(), 'a smooth new background is returned unchanged');
  // Explicit key.
  const exp = keyOut(res, { key: [6, 170, 70], tolerance: 10, softness: 10 });
  check(px(exp, 0, 0)[3] === 0, 'explicit key works');
}

console.log(failures ? failures + ' failed, ' + passes + ' passed' : 'all ' + passes + ' checks passed');
process.exit(failures ? 1 : 0);
