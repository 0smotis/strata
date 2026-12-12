// Node tests for src/js/commands/actionlib.js (Essentials presets, search, preview rules, guide layouts)
// Run: node test/engine/actions.test.mjs
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import {
  ESSENTIALS, ESSENTIAL_CATEGORIES, NO_PREVIEW, canPreviewSteps, needsPixelLayer, needsAI,
  tokenize, scoreAction, searchActions, guideLayout, resizeTarget,
} from '../../src/js/commands/actionlib.js';
import { FILTERS } from '../../src/js/engine/filters.js';
import { ADJUSTMENT_TYPES, defaultParams } from '../../src/js/engine/adjust.js';
import { ICONS } from '../../src/js/icons.js';

let failures = 0, passes = 0;
const check = (c, msg) => { if (c) passes++; else { failures++; console.log('  FAIL:', msg); } };
const section = (s) => console.log('-', s);

const here = dirname(fileURLToPath(import.meta.url));
const cmdDir = join(here, '../../src/js/commands');
const cmdSource = readdirSync(cmdDir).filter((f) => f.endsWith('.js')).map((f) => readFileSync(join(cmdDir, f), 'utf8')).join('\n');
const commandExists = (name) => new RegExp(`(^|[\\s{,])${name}: \\{`, 'm').test(cmdSource);

// ------------------------------------------------------------ presets
section('presets');
{
  const ids = new Set();
  const cats = new Set(ESSENTIAL_CATEGORIES.map((c) => c.id));
  check(ESSENTIAL_CATEGORIES.map((c) => c.name).join('|') === 'Basic Adjustments|Subject & Background|Creative Effects|Guides|Resize|Export', 'category names follow Photoshop');
  for (const a of ESSENTIALS) {
    check(!ids.has(a.id), 'unique id ' + a.id);
    ids.add(a.id);
    check(a.id.startsWith('ess-'), 'essentials id prefix ' + a.id);
    check(cats.has(a.category), a.id + ' has a known category');
    check(typeof a.name === 'string' && a.name.length > 2, a.id + ' has a name');
    check(typeof a.description === 'string' && a.description.length > 5, a.id + ' has a description');
    check(Array.isArray(a.keywords) && a.keywords.length >= 2, a.id + ' has keywords');
    check(Array.isArray(a.steps) && a.steps.length > 0, a.id + ' has steps');
    check(!!ICONS[a.icon], a.id + ' has a known icon');
    for (const s of a.steps) {
      check(commandExists(s.cmd), `${a.id}: command ${s.cmd} is defined`);
      if (s.cmd === 'filterApply') {
        const F = FILTERS[s.args[0]];
        check(!!F, `${a.id}: filter ${s.args[0]} exists`);
        if (F) for (const k of Object.keys(s.args[1] || {})) check(F.params.some((p) => p.key === k || p.id === k || p.name === k), `${a.id}: ${s.args[0]} has param ${k}`);
      }
      if (s.cmd === 'adjustmentLayerApply' || s.cmd === 'adjustmentApply') {
        const type = s.args[0];
        check(ADJUSTMENT_TYPES.some((t) => t.type === type), `${a.id}: adjustment ${type} exists`);
        const def = defaultParams(type);
        for (const k of Object.keys(s.args[1] || {})) check(k in def, `${a.id}: ${type} has param ${k}`);
      }
    }
  }
  for (const c of cats) check(ESSENTIALS.some((e) => e.category === c), 'category has presets: ' + c);
  for (const c of ESSENTIAL_CATEGORIES) check(!!ICONS[c.icon], 'category icon ' + c.id);
  check(ESSENTIALS.length >= 30, 'at least 30 presets (' + ESSENTIALS.length + ')');
}

// ------------------------------------------------------------ preview rules
section('preview rules');
{
  const get = (id) => ESSENTIALS.find((a) => a.id === id);
  check(canPreviewSteps(get('ess-make-pop').steps), 'adjustment-layer preset can be previewed');
  check(canPreviewSteps(get('ess-guides-thirds').steps), 'guides preset can be previewed');
  check(canPreviewSteps(get('ess-resize-half').steps), 'resize preset can be previewed');
  check(!canPreviewSteps(get('ess-export-jpeg').steps), 'export preset has no preview');
  check(!canPreviewSteps(get('ess-blur-bg').steps), 'Select Subject preset has no preview');
  check(!canPreviewSteps(get('ess-flatten').steps), 'flatten (may ask about hidden layers) has no preview');
  check(!canPreviewSteps([]), 'empty action has no preview');
  check(!canPreviewSteps([{ cmd: 'autoTone', args: [], on: false }]), 'all steps off: no preview');
  check(canPreviewSteps([{ cmd: 'exportJpeg', args: [], on: false }, { cmd: 'autoTone', args: [] }]), 'a switched-off step is ignored');
  for (const a of ESSENTIALS.filter((e) => e.category === 'export')) check(!canPreviewSteps(a.steps) || !a.steps.some((s) => /^export/.test(s.cmd)), a.id + ' does not export during preview');
  check(needsAI(get('ess-cutout').steps) && !needsAI(get('ess-bw').steps), 'needsAI');
  check(needsPixelLayer([{ cmd: 'filterApply', args: ['gaussianBlur', { radius: 2 }] }]), 'filter needs a pixel layer');
  check(!needsPixelLayer(get('ess-sharpen').steps), 'duplicate first: the copy is used');
  check(!needsPixelLayer(get('ess-make-pop').steps), 'adjustment layers need no pixel layer');
  check(NO_PREVIEW.has('exportPng') && NO_PREVIEW.has('selectSubject'), 'NO_PREVIEW lists exports and AI');
}

// ------------------------------------------------------------ search
section('search');
{
  check(JSON.stringify(tokenize('Make it POP!')) === '["pop"]', 'stop words dropped');
  check(tokenize('greyscale colours').join(' ') === 'grayscale color', 'British spellings mapped');
  check(tokenize('Black & White').join(' ') === 'black white', 'ampersand handled');
  const top = (q) => searchActions(q, ESSENTIALS)[0]?.id;
  check(top('make it pop') === 'ess-make-pop', 'natural phrase: make it pop');
  check(top('remove haze') === 'ess-dehaze', 'remove haze');
  check(top('foggy') === 'ess-dehaze', 'synonym: foggy');
  check(top('sepia') === 'ess-sepia', 'exact: sepia');
  check(top('blur the background') === 'ess-blur-bg', 'blur the background');
  check(top('rule of thirds') === 'ess-guides-thirds', 'rule of thirds');
  check(top('Fit Within 2048') === 'ess-resize-2048', 'name prefix wins');
  check(top('jpg') === 'ess-export-jpeg' || top('jpg') === 'ess-export-web', 'jpg finds JPEG export');
  check(searchActions('xyzzy', ESSENTIALS).length === 0, 'no match returns nothing');
  check(searchActions('', ESSENTIALS).length === ESSENTIALS.length, 'empty query returns all, in order');
  check(searchActions('the', ESSENTIALS).length === ESSENTIALS.length, 'only stop words returns all');
  check(searchActions('black white', ESSENTIALS).every((a) => /black|b&w|monochrome/i.test(a.name + a.keywords.join(' '))), 'every word must match');
  const user = [{ id: 'u1', name: 'Watermark Logo', description: '', keywords: ['Client Work'], category: 'Client Work' }, { id: 'u2', name: 'Soft skin', keywords: ['Retouch'], category: 'Retouch' }];
  check(searchActions('watermark', user)[0]?.id === 'u1', 'user action by name');
  check(searchActions('client', user)[0]?.id === 'u1', 'user action by set name');
  check(scoreAction('wat', user[0]) > 0, 'prefix match');
  check(scoreAction('watermark', user[0]) > scoreAction('watermark', { name: 'Logo', keywords: ['watermark'] }), 'name beats keyword');
}

// ------------------------------------------------------------ guide layouts and resize
section('guides and resize');
{
  const t = guideLayout('thirds', 300, 600);
  check(JSON.stringify(t) === JSON.stringify([{ axis: 'x', pos: 100 }, { axis: 'x', pos: 200 }, { axis: 'y', pos: 200 }, { axis: 'y', pos: 400 }]), 'thirds');
  const c = guideLayout('center', 101, 50);
  check(c.length === 2 && c[0].pos === 51 && c[1].pos === 25, 'center');
  const g = guideLayout('golden', 1000, 1000);
  check(g.length === 4 && g[0].pos === 382 && g[1].pos === 618, 'golden section');
  const m = guideLayout('margins', 200, 100);
  check(m[0].pos === 10 && m[1].pos === 190 && m[2].pos === 5 && m[3].pos === 95, 'margins 5%');
  check(guideLayout('clear', 10, 10).length === 0 && guideLayout('nope', 10, 10).length === 0, 'clear and unknown');
  check(JSON.stringify(resizeTarget({ fit: 1080 }, 4000, 3000)) === '{"width":1080,"height":810}', 'fit long edge');
  check(JSON.stringify(resizeTarget({ fit: 1080 }, 800, 600)) === '{"width":800,"height":600}', 'fit never enlarges');
  check(JSON.stringify(resizeTarget({ scale: 0.5 }, 801, 600)) === '{"width":401,"height":300}', 'scale 50%');
  check(JSON.stringify(resizeTarget({ scale: 2 }, 10, 7)) === '{"width":20,"height":14}', 'scale 200%');
  check(JSON.stringify(resizeTarget({ scale: 0.0001 }, 10, 10)) === '{"width":1,"height":1}', 'at least 1 px');
}

console.log(`\n${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
