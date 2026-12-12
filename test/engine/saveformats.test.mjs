// Node tests for doc/saveformats.js (the Save As format list and its customisation, P1.20).
// Run: node test/engine/saveformats.test.mjs
import {
  SAVE_FORMATS,
  defaultSaveFormats,
  normalizeSaveFormats,
  saveDialogFilters,
  defaultSaveExtension,
  moveSaveFormat,
} from '../../src/js/doc/saveformats.js';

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
const ids = (list) => list.map((x) => x.id).join();

section('defaults');
check(ids(defaultSaveFormats()) === 'psd,png,jpeg,webp', 'default order is Photoshop, PNG, JPEG, WebP');
check(defaultSaveFormats().every((x) => x.on), 'every format is shown by default');
check(saveDialogFilters(undefined)[0].name === 'Photoshop (*.psd)', 'no setting: Photoshop first');
check(defaultSaveExtension(undefined) === 'psd', 'no setting: .psd suggested');
check(saveDialogFilters(undefined).length === SAVE_FORMATS.length, 'no setting: every format offered');

section('normalize');
const n = normalizeSaveFormats([{ id: 'webp', on: false }, { id: 'bogus', on: true }, { id: 'webp', on: true }, { id: 'jpeg' }, null]);
check(ids(n) === 'webp,jpeg,psd,png', 'unknown and duplicate ids dropped, missing ones added at the end: ' + ids(n));
check(n[0].on === false && n[1].on === true && n[2].on && n[3].on, 'on defaults to true; first entry wins for duplicates');
check(ids(normalizeSaveFormats('nonsense')) === 'psd,png,jpeg,webp', 'a non-array setting gives the defaults');

section('filters');
const custom = [{ id: 'jpeg', on: true }, { id: 'psd', on: false }, { id: 'png', on: true }, { id: 'webp', on: false }];
const f = saveDialogFilters(custom);
check(f.length === 2, 'hidden formats are not offered');
check(f[0].name === 'JPEG (*.jpg;*.jpeg)' && f[0].extensions.join() === 'jpg,jpeg', 'JPEG filter first, with both extensions');
check(f[1].name === 'PNG (*.png)', 'PNG second');
check(defaultSaveExtension(custom) === 'jpg', 'the first shown format gives the suggested extension');
const none = saveDialogFilters(custom.map((x) => ({ ...x, on: false })));
check(none.length === 1 && none[0].extensions[0] === 'psd', 'with every format hidden, Photoshop format is still offered');

section('move');
const d = defaultSaveFormats();
check(ids(moveSaveFormat(d, 'jpeg', -1)) === 'psd,jpeg,png,webp', 'move up');
check(ids(moveSaveFormat(d, 'png', 1)) === 'psd,jpeg,png,webp', 'move down');
check(ids(moveSaveFormat(d, 'psd', -1)) === 'psd,png,jpeg,webp', 'moving the first up does nothing');
check(ids(moveSaveFormat(d, 'webp', 1)) === 'psd,png,jpeg,webp', 'moving the last down does nothing');
check(ids(moveSaveFormat(d, 'nope', 1)) === 'psd,png,jpeg,webp', 'unknown id does nothing');
const moved = moveSaveFormat(d, 'jpeg', -1);
check(moved !== d && ids(d) === 'psd,png,jpeg,webp', 'the input list is not changed');

console.log(`${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
