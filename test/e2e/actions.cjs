// Actions panel redesign (P1.19): Essentials and Yours tabs, search, categories, button and list views,
// hover preview that leaves the document untouched, click to apply as one history state, classic view.
module.exports = async (win, OUT, errs) => {
  const check = require('./lib.cjs').checker(errs, 'actions');
  const ev = (f, ...a) => win.evaluate(f, ...a);
  const shot = (n) => win.screenshot({ path: OUT + '/' + n + '.png' });
  const log = (...a) => console.log('[actions]', ...a);
  const state = () => ev(() => ({ layers: app.doc.layers.length, hist: app.doc.history.length, hIndex: app.doc.hIndex, top: app.doc.history[app.doc.hIndex].name, w: app.doc.width, h: app.doc.height, guides: app.doc.guides.length, dirty: app.doc.dirty }));

  // Fresh preferences so the run does not depend on an earlier one.
  await ev(() => { localStorage.removeItem('strata.actionsPanel'); app._actionsPrefs = null; app._actionsUi = null; });
  await ev(async () => {
    const { newDocument } = await import('./js/doc/document.js');
    const { addDoc } = await import('./js/commands/index.js');
    const d = newDocument({ width: 800, height: 600, name: 'actions.psd' });
    const g = d.layers[0].canvas.getContext('2d');
    const gr = g.createLinearGradient(0, 0, 800, 600);
    gr.addColorStop(0, '#d9a066');
    gr.addColorStop(1, '#3a5f8a');
    g.fillStyle = gr;
    g.fillRect(0, 0, 800, 600);
    d.layers[0].touch(true);
    d.history = [];
    d.hIndex = -1;
    d.commit('Open');
    addDoc(d);
  });
  await win.waitForTimeout(400);
  await ev(() => app.emit('show-panel', 'actions'));
  await win.waitForTimeout(300);

  // --- Essentials tab in button view
  const tiles = await ev(() => document.querySelectorAll('.actp .actp-tile').length);
  const chips = await ev(() => [...document.querySelectorAll('.actp .actp-chip')].map((c) => c.textContent));
  log('tiles', tiles, 'chips', chips.join(', '));
  check(tiles >= 30, 'Essentials shows the presets as buttons');
  check(chips.join('|') === 'All|Basic Adjustments|Subject & Background|Creative Effects|Guides|Resize|Export', 'category chips');
  check(await ev(() => document.querySelector('.actp-tabs .on')?.textContent) === 'Essentials', 'Essentials tab is the default');
  await shot('a1-essentials');

  // --- category filter
  await win.click('.actp-chip:has-text("Guides")');
  await win.waitForTimeout(100);
  const guideTiles = await ev(() => [...document.querySelectorAll('.actp .actp-tile')].map((t) => t.dataset.action));
  check(guideTiles.length === 5 && guideTiles.every((id) => id.startsWith('ess-guides')), 'Guides chip filters to the guide presets');
  await win.click('.actp-chip:has-text("All")');

  // --- search
  await win.fill('.actp-search input', 'make it pop');
  await win.waitForTimeout(100);
  const first = await ev(() => document.querySelector('.actp [data-action]')?.dataset.action);
  check(first === 'ess-make-pop', 'search "make it pop" finds Make It Pop first');
  await win.fill('.actp-search input', 'xyzzy');
  await win.waitForTimeout(100);
  check(await ev(() => !!document.querySelector('.actp-empty') && !document.querySelector('.actp [data-action]')), 'no match shows an empty message');
  await win.fill('.actp-search input', 'make it pop');
  await win.waitForTimeout(100);
  await shot('a2-search');

  // --- hover preview leaves no trace
  const s0 = await state();
  const tile = '.actp [data-action="ess-make-pop"]';
  await win.hover(tile);
  await win.waitForTimeout(900);
  const sPrev = await state();
  log('before', JSON.stringify(s0), 'preview', JSON.stringify(sPrev));
  check(sPrev.layers === s0.layers + 2, 'hover preview adds the two adjustment layers on the canvas');
  await shot('a3-preview');
  await win.mouse.move(5, 5);
  await win.waitForTimeout(500);
  const sAfter = await state();
  log('after leave', JSON.stringify(sAfter));
  check(sAfter.layers === s0.layers && sAfter.hist === s0.hist && sAfter.hIndex === s0.hIndex && sAfter.top === s0.top && sAfter.dirty === s0.dirty, 'leaving the button restores the document and history exactly');

  // --- click applies as one history state
  await win.hover(tile);
  await win.waitForTimeout(900);
  await win.click(tile);
  await win.waitForTimeout(400);
  const sApplied = await state();
  log('applied', JSON.stringify(sApplied));
  check(sApplied.layers === s0.layers + 2 && sApplied.hist === s0.hist + 1 && sApplied.top === 'Make It Pop', 'click keeps the preview as one history state named after the action');
  await win.mouse.move(5, 5);
  await win.waitForTimeout(300);
  check((await state()).layers === s0.layers + 2, 'moving away after a click keeps the result');
  await ev(() => app.commands.undo.run());
  await win.waitForTimeout(200);
  check((await state()).layers === s0.layers, 'one undo removes the whole action');

  // --- click without a hover first (preview off) still plays
  await ev(async () => { const { setActionsPref } = await import('./js/ui/panels/actions.js'); setActionsPref('hoverPreview', false); });
  await win.fill('.actp-search input', 'rule of thirds');
  await win.waitForTimeout(100);
  await win.click('.actp [data-action="ess-guides-thirds"]');
  await win.waitForTimeout(300);
  const sg = await state();
  check(sg.guides === 4 && sg.top === 'Rule of Thirds Guides', 'Rule of Thirds adds four guides');
  await ev(async () => { const { setActionsPref } = await import('./js/ui/panels/actions.js'); setActionsPref('hoverPreview', true); });

  // --- resize preview restores canvas size
  await win.fill('.actp-search input', 'resize 50');
  await win.waitForTimeout(100);
  const v0 = await ev(() => JSON.stringify(app.doc.view));
  await win.hover('.actp [data-action="ess-resize-half"]');
  await win.waitForTimeout(1000);
  const sr = await state();
  await win.mouse.move(5, 5);
  await win.waitForTimeout(500);
  const sr2 = await state();
  log('resize preview', sr.w, sr.h, 'after', sr2.w, sr2.h);
  check(sr.w === 400 && sr.h === 300, 'Resize to 50% previews at half size');
  check(sr2.w === 800 && sr2.h === 600 && sr2.hist === sg.hist, 'leaving restores the canvas size');
  check((await ev(() => JSON.stringify(app.doc.view))) === v0, 'leaving restores the zoom and scroll position');

  // --- actions that cannot be previewed say why
  const blockers = await ev(async () => {
    const m = await import('./js/commands/actions.js');
    return { ai: m.previewBlocker(m.findAnyAction('ess-blur-bg')), exp: m.previewBlocker(m.findAnyAction('ess-export-jpeg')), ok: m.previewBlocker(m.findAnyAction('ess-bw')) };
  });
  log('blockers', JSON.stringify(blockers));
  check(/Select Subject/.test(blockers.ai) && blockers.exp && blockers.ok === '', 'preview blockers');

  // --- list view
  await win.fill('.actp-search input', '');
  await win.click('.actp-head .seg .ibtn[title="List view"]');
  await win.waitForTimeout(150);
  check(await ev(() => document.querySelectorAll('.actp .actp-row').length >= 30 && !document.querySelector('.actp .actp-tile')), 'list view shows rows');
  await shot('a4-list');

  // --- Yours tab: the existing recorded actions are there and still play
  await win.click('.actp-tabs button:has-text("Yours")');
  await win.waitForTimeout(150);
  const yours = await ev(() => [...document.querySelectorAll('.actp [data-action]')].map((n) => n.dataset.action));
  const userIds = await ev(() => app.actionSets.flatMap((s) => s.actions.map((a) => a.id)));
  check(userIds.length > 0 && userIds.every((id) => yours.includes(id)), 'Yours lists every recorded action');
  const y0 = await state();
  await win.click('.actp [data-action="a3"]'); // Soften (Gaussian 4px): Layer Via Copy, Gaussian Blur, opacity
  await win.waitForTimeout(800);
  const y1 = await state();
  log('soften', JSON.stringify(y1));
  check(y1.layers === y0.layers + 1 && y1.top === 'Soften (Gaussian 4px)' && y1.hist === y0.hist + 1, 'a recorded action plays from Yours as one history state');
  check(await ev(() => Math.round(app.doc.active.opacity * 100)) === 50, 'every step of the recorded action ran');
  await shot('a5-yours');

  // --- Duplicate to Yours copies a preset into the user's actions
  const before = await ev(() => app.actionSets[0].actions.length);
  await ev(async () => { const m = await import('./js/commands/actions.js'); m.duplicateAction('ess-sepia', app.actionSets[0].id); });
  await win.waitForTimeout(150);
  const copied = await ev(() => app.actionSets[0].actions[app.actionSets[0].actions.length - 1]);
  check((await ev(() => app.actionSets[0].actions.length)) === before + 1 && copied.name === 'Sepia Tone' && copied.steps.length === 1, 'Duplicate to Yours');

  // --- recording is not polluted by playback
  await ev(() => { app.actionSets[0].actions.push({ id: 'rec1', name: 'Rec', steps: [] }); app.recording = 'rec1'; });
  await ev(() => app.commands.newLayer.run());
  await ev(async () => { const m = await import('./js/commands/actions.js'); await m.playAction('ess-bw', { single: true }); });
  await ev(() => app.commands.actionStop.run());
  const rec = await ev(() => app.actionSets[0].actions.find((a) => a.id === 'rec1').steps.map((s) => s.cmd));
  log('recorded', JSON.stringify(rec));
  check(JSON.stringify(rec) === '["newLayer"]', 'steps of a played action are not recorded into the action being recorded');

  // --- the panel menu switches to the classic panel and back
  await ev(async () => { const { setActionsPref } = await import('./js/ui/panels/actions.js'); setActionsPref('classic', true); });
  await win.waitForTimeout(150);
  check(await ev(() => !!document.querySelector('.actp .hist') && !document.querySelector('.actp-tabs')), 'Classic Actions shows the classic list');
  await shot('a6-classic');
  await ev(async () => { const { setActionsPref } = await import('./js/ui/panels/actions.js'); setActionsPref('classic', false); });
  await win.waitForTimeout(150);
  check(await ev(() => !!document.querySelector('.actp-tabs')), 'switching back shows the redesigned panel');
  check(await ev(() => JSON.parse(localStorage.getItem('strata.actionsPanel')).tab === 'yours'), 'panel preferences are saved');
};
