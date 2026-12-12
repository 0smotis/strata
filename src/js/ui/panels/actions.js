// Actions panel: the redesigned panel (Essentials and Yours tabs, search, categories, button and list
// views, hover preview) and the classic list, which stays one menu item away (Classic Actions).
import { app, cmd } from '../../state.js';
import { el } from '../../util.js';
import { ICONS } from '../../icons.js';
import { showMenu, modal, selectEl, promptBox, toast } from '../common.js';
import {
  stepLabel, saveActions, findAction, findAnyAction, isEssential, setOfAction, ESSENTIALS, ESSENTIAL_CATEGORIES,
  previewAction, endPreview, previewBlocker, previewingId, applyAction, duplicateAction,
} from '../../commands/actions.js';
import { searchActions, canPreviewSteps, needsAI } from '../../commands/actionlib.js';

// Original line icons for the view switch.
const ICON_GRID = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><rect x="4" y="4" width="6.5" height="6.5" rx="1"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="1"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="1"/><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1"/></svg>';
const ICON_LIST = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M9 6.5h11M9 12h11M9 17.5h11"/><circle cx="5" cy="6.5" r="1"/><circle cx="5" cy="12" r="1"/><circle cx="5" cy="17.5" r="1"/></svg>';

// Colours offered in Action Options, as in Photoshop's Action Options dialog.
export const ACTION_COLORS = [['', 'None'], ['#d9534f', 'Red'], ['#e07a3e', 'Orange'], ['#d9a400', 'Yellow'], ['#2d9d78', 'Green'], ['#2680eb', 'Blue'], ['#8f5fd0', 'Violet'], ['#8a8a8a', 'Gray']];

const PREF_KEY = 'strata.actionsPanel';
const PREF_DEFAULTS = { classic: false, tab: 'essentials', view: 'grid', hoverPreview: true, singleHistory: true };

export function actionsPrefs() {
  if (!app._actionsPrefs) {
    let saved = {};
    try { saved = JSON.parse(localStorage.getItem(PREF_KEY) || '{}') || {}; } catch {}
    app._actionsPrefs = { ...PREF_DEFAULTS, ...saved };
  }
  return app._actionsPrefs;
}
function savePrefs() {
  try { localStorage.setItem(PREF_KEY, JSON.stringify(app._actionsPrefs)); } catch {}
  app.emit('actions');
}
export function setActionsPref(k, v) {
  actionsPrefs()[k] = v;
  savePrefs();
}

const STYLE = `
.actp { display: flex; flex-direction: column; flex: 1; min-height: 0; }
.actp-head { display: flex; align-items: center; gap: 6px; padding: 6px 6px 4px; }
.actp-tabs { display: inline-flex; border: 1px solid var(--line2); border-radius: 4px; overflow: hidden; }
.actp-tabs button { background: transparent; border: none; color: var(--text2); padding: 3px 10px; font-size: 11px; cursor: pointer; }
.actp-tabs button + button { border-left: 1px solid var(--line2); }
.actp-tabs button.on { background: var(--bg5); color: #fff; }
.actp-search { display: flex; align-items: center; gap: 4px; margin: 0 6px 4px; padding: 0 4px; background: var(--bg1); border: 1px solid var(--line2); border-radius: 4px; }
.actp-search:focus-within { border-color: var(--accent); }
.actp-search .ico svg { width: 14px; height: 14px; color: var(--text3); display: block; }
.actp-search input { flex: 1; border: none; background: transparent; height: 24px; padding: 0; }
.actp-search .ibtn { width: 18px; height: 18px; padding: 2px; }
.actp-chips { display: flex; flex-wrap: wrap; gap: 4px; padding: 0 6px 6px; }
.actp-chip { border: 1px solid var(--line2); background: transparent; color: var(--text2); border-radius: 10px; padding: 1px 8px; font-size: 10.5px; cursor: pointer; white-space: nowrap; }
.actp-chip:hover { color: var(--text); border-color: var(--text3); }
.actp-chip.on { background: var(--accent); border-color: var(--accent); color: #fff; }
.actp-body { flex: 1; overflow: auto; padding: 0 6px 6px; min-height: 0; }
.actp-sec { font-size: 10.5px; text-transform: uppercase; letter-spacing: .04em; color: var(--text3); margin: 8px 2px 4px; display: flex; align-items: center; gap: 6px; }
.actp-sec .grow { flex: 1; height: 1px; background: var(--line2); }
.actp-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(84px, 1fr)); gap: 6px; }
.actp-tile { position: relative; display: flex; flex-direction: column; align-items: center; gap: 5px; padding: 8px 4px 6px; border-radius: 6px; background: var(--bg2); border: 1px solid var(--line2); cursor: pointer; text-align: center; font-size: 11px; line-height: 1.2; color: var(--text); min-height: 74px; }
.actp-tile:hover { background: var(--bg4); border-color: var(--line2); }
.actp-tile.on { border-color: var(--accent); }
.actp-tile.pv { border-color: var(--accent); box-shadow: 0 0 0 1px var(--accent) inset; }
.actp-tile .sw { width: 34px; height: 34px; border-radius: 8px; display: flex; align-items: center; justify-content: center; color: #fff; }
.actp-tile .sw svg { width: 20px; height: 20px; }
.actp-tile .more, .actp-row .more { position: absolute; top: 2px; right: 2px; width: 20px; height: 20px; padding: 2px; opacity: 0; }
.actp-tile:hover .more, .actp-row:hover .more { opacity: 1; }
.actp-badges { position: absolute; top: 4px; left: 5px; display: flex; gap: 2px; color: var(--text3); }
.actp-badges svg { width: 11px; height: 11px; display: block; }
.actp-row { position: relative; display: flex; align-items: center; gap: 8px; padding: 4px 26px 4px 4px; border-radius: 4px; cursor: pointer; }
.actp-row:hover { background: var(--bg4); }
.actp-row.on { background: var(--accentSoft); }
.actp-row.pv { box-shadow: 0 0 0 1px var(--accent) inset; }
.actp-row .sw { width: 22px; height: 22px; flex: none; border-radius: 5px; display: flex; align-items: center; justify-content: center; color: #fff; }
.actp-row .sw svg { width: 14px; height: 14px; }
.actp-row .tx { flex: 1; min-width: 0; }
.actp-row .nm { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.actp-row .ds { font-size: 10.5px; color: var(--text3); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.actp-row .actp-badges { position: static; }
.actp-row .more { top: 50%; transform: translateY(-50%); }
.actp-steps { margin: 0 0 4px 34px; border-left: 1px solid var(--line2); padding-left: 6px; }
.actp-step { display: flex; align-items: center; gap: 4px; height: 20px; font-size: 11px; color: var(--text2); }
.actp-empty { color: var(--text3); font-size: 11px; padding: 14px 6px; text-align: center; line-height: 1.5; }
.actp-status { flex: 1; font-size: 10.5px; color: var(--text3); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; padding: 0 4px; }
.actp-rec { color: #ff5050; font-size: 10px; }
`;
function injectStyle() {
  if (document.getElementById('actp-style')) return;
  document.head.append(el('style', { id: 'actp-style' }, STYLE));
}

const catOf = (id) => ESSENTIAL_CATEGORIES.find((c) => c.id === id);

/** Search entries for every action: Essentials first, then the user's sets. */
function allEntries() {
  const ess = ESSENTIALS.map((a) => ({ ...a, source: 'essentials', category: catOf(a.category)?.name }));
  const yours = app.actionSets.flatMap((s) => s.actions.map((a) => ({ id: a.id, name: a.name, description: a.description || '', keywords: [s.name], category: s.name, steps: a.steps, source: 'yours', setId: s.id })));
  return [...ess, ...yours];
}

// ---------- the panel ----------
export function actionsPanel(body) {
  injectStyle();
  const P = actionsPrefs();
  const root = el('div', { class: 'actp' });
  body.append(root);
  const ui = app._actionsUi || (app._actionsUi = { query: '', essCat: 'all', yoursSet: 'all', open: new Set(['set-default']) });
  let hoverTimer = 0;
  let hovered = null;
  let searchFocus = false;

  const render = () => {
    clearTimeout(hoverTimer);
    root.innerHTML = '';
    if (P.classic) renderClassic(root, ui.open);
    else renderModern();
  };

  function renderModern() {
    const tabBtn = (id, label) => el('button', { class: P.tab === id ? 'on' : '', onclick: () => { ui.query = ''; setActionsPref('tab', id); } }, label);
    const viewBtn = (id, icon, title) => el('button', { class: 'ibtn' + (P.view === id ? ' on' : ''), title, html: icon, onclick: () => setActionsPref('view', id) });
    root.append(el('div', { class: 'actp-head' },
      el('div', { class: 'actp-tabs' }, tabBtn('essentials', 'Essentials'), tabBtn('yours', 'Yours')),
      el('span', { class: 'grow', style: { flex: 1 } }),
      el('div', { class: 'seg' }, viewBtn('grid', ICON_GRID, 'Button view'), viewBtn('list', ICON_LIST, 'List view'))));

    const input = el('input', { type: 'text', placeholder: 'Search actions', value: ui.query, spellcheck: false });
    const clear = el('button', { class: 'ibtn', title: 'Clear search', html: ICONS.close, style: { visibility: ui.query ? 'visible' : 'hidden' }, onclick: () => { ui.query = ''; input.value = ''; clear.style.visibility = 'hidden'; drawContent(); input.focus(); } });
    input.addEventListener('input', () => { ui.query = input.value; clear.style.visibility = ui.query ? 'visible' : 'hidden'; drawContent(); });
    input.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Escape') { ui.query = ''; input.value = ''; clear.style.visibility = 'hidden'; drawContent(); }
      if (e.key === 'Enter') { const first = content.querySelector('[data-action]'); if (first) play(first.dataset.action); }
    });
    input.addEventListener('focus', () => { searchFocus = true; });
    input.addEventListener('blur', () => { searchFocus = false; });
    root.append(el('div', { class: 'actp-search' }, el('span', { class: 'ico', html: ICONS.search }), input, clear));

    const chips = el('div', { class: 'actp-chips' });
    root.append(chips);
    const content = el('div', { class: 'actp-body' });
    root.append(content);
    const foot = el('div', { class: 'pfoot' });
    root.append(foot);

    function drawChips() {
      chips.innerHTML = '';
      const chip = (id, label, cur, set) => el('button', { class: 'actp-chip' + (cur === id ? ' on' : ''), onclick: () => { set(id); drawChips(); drawContent(); } }, label);
      if (P.tab === 'essentials') {
        chips.append(chip('all', 'All', ui.essCat, (v) => ui.essCat = v));
        for (const c of ESSENTIAL_CATEGORIES) chips.append(chip(c.id, c.name, ui.essCat, (v) => ui.essCat = v));
      } else {
        chips.append(chip('all', 'All', ui.yoursSet, (v) => ui.yoursSet = v));
        for (const s of app.actionSets) chips.append(chip(s.id, s.name, ui.yoursSet, (v) => { ui.yoursSet = v; app.selectedSet = v === 'all' ? app.selectedSet : v; }));
      }
    }

    function drawContent() {
      content.innerHTML = '';
      const q = ui.query.trim();
      if (q) {
        const res = searchActions(q, allEntries());
        const ess = res.filter((r) => r.source === 'essentials' && (ui.essCat === 'all' || P.tab !== 'essentials' || r.category === catOf(ui.essCat)?.name));
        const yours = res.filter((r) => r.source === 'yours' && (ui.yoursSet === 'all' || P.tab !== 'yours' || r.setId === ui.yoursSet));
        const first = P.tab === 'yours' ? [['Yours', yours], ['Essentials', ess]] : [['Essentials', ess], ['Yours', yours]];
        let any = false;
        for (const [label, list] of first) {
          if (!list.length) continue;
          any = true;
          content.append(section(label));
          content.append(itemsBlock(list.map((r) => findAnyAction(r.id))));
        }
        if (!any) content.append(el('div', { class: 'actp-empty' }, `No actions match “${q}”.`, el('br'), 'Try a word like brighten, vintage, blur or resize.'));
        return;
      }
      if (P.tab === 'essentials') {
        for (const c of ESSENTIAL_CATEGORIES) {
          if (ui.essCat !== 'all' && ui.essCat !== c.id) continue;
          content.append(section(c.name, c.id === 'subject' ? 'Uses Select Subject' : ''));
          content.append(itemsBlock(ESSENTIALS.filter((a) => a.category === c.id)));
        }
      } else {
        let shown = 0;
        for (const s of app.actionSets) {
          if (ui.yoursSet !== 'all' && ui.yoursSet !== s.id) continue;
          content.append(section(s.name));
          shown++;
          if (!s.actions.length) content.append(el('div', { class: 'actp-empty' }, 'No actions in this set yet. Click ', el('b', {}, '+'), ' below to record one.'));
          else content.append(itemsBlock(s.actions));
        }
        if (!shown) content.append(el('div', { class: 'actp-empty' }, 'You have no action sets. Create one with the folder button below.'));
      }
    }

    function section(label, note = '') {
      return el('div', { class: 'actp-sec' }, el('span', {}, label), note ? el('span', { style: { textTransform: 'none', letterSpacing: 0 } }, '· ' + note) : null, el('span', { class: 'grow' }));
    }

    function itemsBlock(actions) {
      if (P.view === 'grid') {
        const g = el('div', { class: 'actp-grid' });
        for (const a of actions) g.append(tile(a));
        return g;
      }
      const wrap = el('div', {});
      for (const a of actions) {
        wrap.append(row(a));
        if (ui.open.has('steps:' + a.id)) wrap.append(stepsBlock(a));
      }
      return wrap;
    }

    function swatchFor(a) {
      const ess = isEssential(a.id);
      const c = ess ? catOf(a.category) : null;
      const color = ess ? c.color : (a.color || '#555');
      return el('span', { class: 'sw', style: { background: color }, html: ICONS[ess ? (a.icon || c.icon) : 'actions'] || ICONS.actions });
    }

    function badges(a) {
      const b = el('span', { class: 'actp-badges' });
      if (canPreviewSteps(a.steps)) b.append(el('span', { title: 'Hover to preview', html: ICONS.eye }));
      if (needsAI(a.steps)) b.append(el('span', { title: 'Uses Select Subject (on-device AI)', html: ICONS.sparkle }));
      return b;
    }

    function wire(node, a) {
      node.dataset.action = a.id;
      node.title = tooltip(a);
      node.addEventListener('click', (e) => { if (e.target.closest('.more')) return; select(a); play(a.id); });
      node.addEventListener('contextmenu', (e) => { e.preventDefault(); select(a); showMenu(itemMenu(a), e.clientX, e.clientY); });
      node.addEventListener('pointerenter', () => hoverStart(a, node));
      node.addEventListener('pointerleave', () => hoverEnd(node));
      const more = el('button', { class: 'ibtn more', title: 'More options', html: ICONS.more, onclick: (e) => { e.stopPropagation(); select(a); const r = e.currentTarget.getBoundingClientRect(); showMenu(itemMenu(a), r.left, r.bottom); } });
      node.append(more);
      return node;
    }

    function tile(a) {
      const on = !isEssential(a.id) && app.selectedAction === a.id;
      const t = el('div', { class: 'actp-tile' + (on ? ' on' : '') + (previewingId() === a.id ? ' pv' : '') }, badges(a), swatchFor(a), el('span', {}, a.name), app.recording === a.id ? el('span', { class: 'actp-rec' }, '● REC') : null);
      return wire(t, a);
    }

    function row(a) {
      const on = !isEssential(a.id) && app.selectedAction === a.id;
      const desc = a.description || (isEssential(a.id) ? '' : `${a.steps.length} step${a.steps.length === 1 ? '' : 's'}`);
      const r = el('div', { class: 'actp-row' + (on ? ' on' : '') + (previewingId() === a.id ? ' pv' : '') }, swatchFor(a),
        el('span', { class: 'tx' }, el('div', { class: 'nm' }, a.name), desc ? el('div', { class: 'ds' }, desc) : null),
        app.recording === a.id ? el('span', { class: 'actp-rec' }, '● REC') : null, badges(a));
      if (!isEssential(a.id)) r.addEventListener('dblclick', () => actionOptions(a));
      return wire(r, a);
    }

    function stepsBlock(a) {
      const ess = isEssential(a.id);
      const box = el('div', { class: 'actp-steps' });
      a.steps.forEach((st, k) => {
        const chk = ess ? null : el('input', { type: 'checkbox', checked: st.on !== false, onclick: (e) => { e.stopPropagation(); st.on = chk.checked; saveActions(); } });
        const sr = el('div', { class: 'actp-step' }, chk, stepLabel(st));
        if (!ess) {
          sr.ondblclick = () => cmd('actionPlay', a.id, k);
          sr.oncontextmenu = (e) => { e.preventDefault(); showMenu(stepMenu(a, k), e.clientX, e.clientY); };
        }
        box.append(sr);
      });
      if (!a.steps.length) box.append(el('div', { class: 'actp-step' }, 'No steps recorded'));
      return box;
    }

    function tooltip(a) {
      const lines = [a.name];
      if (a.description) lines.push(a.description);
      if (P.hoverPreview) {
        const why = previewBlocker(a);
        lines.push(why || 'Hover to preview. Click to apply.');
      } else lines.push('Click to apply.');
      return lines.join('\n');
    }

    function select(a) {
      if (isEssential(a.id)) return;
      app.selectedAction = a.id;
      app.selectedSet = setOfAction(a.id)?.id || app.selectedSet;
      content.querySelectorAll('.on[data-action]').forEach((n) => n.classList.remove('on'));
      content.querySelectorAll(`[data-action="${a.id}"]`).forEach((n) => n.classList.add('on'));
    }

    function hoverStart(a, node) {
      clearTimeout(hoverTimer);
      hovered = a.id;
      node.title = tooltip(a);
      if (!P.hoverPreview || app.recording) return;
      if (previewBlocker(a)) { status(previewBlocker(a)); return; }
      hoverTimer = setTimeout(async () => {
        if (hovered !== a.id) return;
        status('Previewing ' + a.name + '…');
        node.classList.add('pv');
        await previewAction(a.id);
        if (hovered !== a.id) { endPreview(); return; } // the pointer left while the preview was being made
        if (previewingId() === a.id) status('Previewing ' + a.name + '. Click to apply.');
      }, 280);
    }
    function hoverEnd(node) {
      clearTimeout(hoverTimer);
      hovered = null;
      node.classList.remove('pv');
      status('');
      endPreview();
    }

    function stepMenu(a, k) {
      return [
        { label: 'Play This Step', run: () => cmd('actionPlay', a.id, k) },
        { label: 'Delete Step', run: () => { a.steps.splice(k, 1); saveActions(); } },
        { label: 'Move Up', enabled: () => k > 0, run: () => { a.steps.splice(k - 1, 0, a.steps.splice(k, 1)[0]); saveActions(); } },
        { label: 'Move Down', enabled: () => k < a.steps.length - 1, run: () => { a.steps.splice(k + 1, 0, a.steps.splice(k, 1)[0]); saveActions(); } },
      ];
    }

    function itemMenu(a) {
      const ess = isEssential(a.id);
      const showing = ui.open.has('steps:' + a.id);
      const items = [
        { label: 'Play', run: () => play(a.id) },
        { label: 'Apply on Subject', run: () => play(a.id, 'subject'), enabled: () => !!app.doc && (!ess || !!a.scopable) },
        { label: 'Apply on Background', run: () => play(a.id, 'background'), enabled: () => !!app.doc && (!ess || !!a.scopable) },
        '-',
        { label: showing ? 'Hide Steps' : 'Show Steps', run: () => { showing ? ui.open.delete('steps:' + a.id) : ui.open.add('steps:' + a.id); if (P.view !== 'list') setActionsPref('view', 'list'); else drawContent(); } },
        { label: ess ? 'Duplicate to Yours' : 'Duplicate', run: () => { const c = duplicateAction(a.id); if (c && ess) toast(`Copied “${a.name}” to ${setOfAction(c.id)?.name || 'Yours'}.`, 'ok'); } },
      ];
      if (!ess) {
        items.push({ label: 'Action Options…', run: () => actionOptions(a) });
        items.push({ label: 'Start Recording', run: () => cmd('actionRecord', a.id), enabled: () => !app.recording });
        items.push({ label: 'Delete', run: () => { app.selectedAction = a.id; cmd('actionDelete'); } });
      }
      return items;
    }

    async function play(id, scope) {
      clearTimeout(hoverTimer);
      hovered = null;
      content.querySelectorAll('.pv').forEach((n) => n.classList.remove('pv'));
      status('');
      await applyAction(id, { scope, single: P.singleHistory });
    }

    function status(text) {
      const s = foot.querySelector('.actp-status');
      if (s) s.textContent = text;
    }

    function drawFoot() {
      foot.innerHTML = '';
      const fb = (icon, title, fn, cls = '') => el('button', { class: 'ibtn ' + cls, title, html: ICONS[icon], onclick: fn });
      if (P.tab === 'yours') {
        const rec = fb('record', 'Begin recording', () => cmd('actionRecord'), app.recording ? 'on' : '');
        if (app.recording) rec.style.color = '#ff5050';
        foot.append(fb('stop', 'Stop playing/recording', () => cmd('actionStop')), rec, fb('play', 'Play selection', () => app.selectedAction && play(app.selectedAction)));
        foot.append(el('span', { class: 'actp-status' }));
        foot.append(fb('folder', 'Create new set', () => cmd('actionNewSet')), fb('plus', 'Create new action', () => cmd('actionNew')), fb('trash', 'Delete', () => cmd('actionDelete')));
      } else {
        foot.append(el('span', { class: 'actp-status' }, ''));
      }
      status(app.recording ? 'Recording ' + (findAction(app.recording)?.name || '') : (P.hoverPreview ? 'Hover to preview, click to apply' : 'Click an action to apply it'));
    }

    drawChips();
    drawContent();
    drawFoot();
    if (searchFocus || ui.focusSearch) { input.focus(); input.setSelectionRange(input.value.length, input.value.length); ui.focusSearch = false; }
  }

  render();
  const offs = [app.on('actions', () => { if (!previewingId()) render(); })];
  body._cleanup = () => { offs.forEach((f) => f && f()); clearTimeout(hoverTimer); endPreview(); };
  body._menu = () => panelMenu();
}

function panelMenu() {
  const P = actionsPrefs();
  const common = [
    { label: 'New Action…', cmd: 'actionNew' }, { label: 'New Set…', cmd: 'actionNewSet' }, { label: 'Duplicate', cmd: 'actionDuplicate' }, { label: 'Delete', cmd: 'actionDelete' }, '-',
    { label: 'Start Recording', cmd: 'actionRecord' }, { label: 'Stop Recording', cmd: 'actionStop' }, { label: 'Play', cmd: 'actionPlay' }, '-',
    { label: 'Batch…', cmd: 'batch' }, '-',
    { label: 'Load Actions…', cmd: 'actionsImport' }, { label: 'Save Actions…', cmd: 'actionsExport' }, { label: 'Reset Actions', cmd: 'actionsReset' },
  ];
  if (P.classic) return [{ label: 'Classic Actions', check: true, run: () => setActionsPref('classic', false) }, '-', ...common];
  return [
    { label: 'Classic Actions', check: false, run: () => { endPreview(); setActionsPref('classic', true); } }, '-',
    { label: 'Button View', check: P.view === 'grid', run: () => setActionsPref('view', 'grid') },
    { label: 'List View', check: P.view === 'list', run: () => setActionsPref('view', 'list') },
    { label: 'Preview on Hover', check: P.hoverPreview, run: () => { endPreview(); setActionsPref('hoverPreview', !P.hoverPreview); } },
    { label: 'Playback Options', sub: [{ label: 'Single History State', check: P.singleHistory, run: () => setActionsPref('singleHistory', !P.singleHistory) }] },
    '-', ...common,
  ];
}

// Action Options: name, set, colour and description of one of the user's actions.
async function actionOptions(a) {
  let name = a.name;
  let color = a.color || '';
  let desc = a.description || '';
  const from = setOfAction(a.id);
  let setId = from?.id;
  const nameIn = el('input', { type: 'text', value: name, style: { width: '240px' }, oninput: (e) => { name = e.target.value; } });
  const descIn = el('textarea', { rows: 3, style: { width: '240px' }, oninput: (e) => { desc = e.target.value; } });
  descIn.value = desc;
  const body = el('div', { style: { width: '340px' } },
    el('div', { class: 'row' }, el('label', { style: { width: '80px' } }, 'Name:'), nameIn),
    el('div', { class: 'row' }, el('label', { style: { width: '80px' } }, 'Set:'), selectEl(app.actionSets.map((s) => [s.id, s.name]), setId, (v) => { setId = v; })),
    el('div', { class: 'row' }, el('label', { style: { width: '80px' } }, 'Color:'), selectEl(ACTION_COLORS, color, (v) => { color = v; })),
    el('div', { class: 'row', style: { alignItems: 'flex-start' } }, el('label', { style: { width: '80px' } }, 'Description:'), descIn));
  const ok = await modal({ title: 'Action Options', body, onOpen: () => nameIn.select() });
  if (!ok) return;
  a.name = name.trim() || a.name;
  a.color = color;
  a.description = desc.trim();
  const to = app.actionSets.find((s) => s.id === setId);
  if (from && to && to !== from) {
    from.actions.splice(from.actions.indexOf(a), 1);
    to.actions.push(a);
  }
  saveActions();
}

// ---------- classic list (unchanged behaviour from before the redesign) ----------
function renderClassic(root, open) {
  const list = el('div', { class: 'hist', style: { flex: 1, overflow: 'auto' } });
  const fb = (icon, title, fn, cls = '') => el('button', { class: 'ibtn ' + cls, title, html: ICONS[icon], onclick: fn });
  const foot = el('div', { class: 'pfoot' });
  root.append(list, foot);
  const draw = () => {
    list.innerHTML = ''; foot.innerHTML = '';
    foot.append(fb('stop', 'Stop playing/recording', () => cmd('actionStop')), fb('record', 'Begin recording', () => cmd('actionRecord'), app.recording ? 'on' : ''), fb('play', 'Play selection', () => cmd('actionPlay')), el('span', { class: 'grow' }), fb('folder', 'Create new set', () => cmd('actionNewSet')), fb('plus', 'Create new action', () => cmd('actionNew')), fb('trash', 'Delete', () => cmd('actionDelete')));
    if (app.recording) foot.querySelector('.on').style.color = '#ff5050';
    for (const set of app.actionSets) {
      const so = open.has(set.id);
      list.append(el('div', { class: 'it', onclick: () => { so ? open.delete(set.id) : open.add(set.id); app.selectedSet = set.id; draw(); } }, el('span', { class: 'ico', html: so ? ICONS.chevronDown : ICONS.chevronRight }), el('span', { class: 'ico', html: ICONS.folder }), set.name));
      if (!so) continue;
      for (const a of set.actions) {
        const ao = open.has(a.id);
        const row = el('div', { class: 'it' + (app.selectedAction === a.id ? ' on' : ''), style: { paddingLeft: '22px' }, onclick: () => { app.selectedAction = a.id; app.selectedSet = set.id; draw(); }, ondblclick: async () => { const n = await promptBox('Name:', a.name, 'Action Options'); if (n) { a.name = n; saveActions(); } } },
          el('span', { class: 'ico', html: ao ? ICONS.chevronDown : ICONS.chevronRight, onclick: (e) => { e.stopPropagation(); ao ? open.delete(a.id) : open.add(a.id); draw(); } }), el('span', {}, a.name), el('span', { class: 'grow' }), app.recording === a.id ? el('span', { style: { color: '#ff5050', fontSize: '10px' } }, '● REC') : null);
        list.append(row);
        if (!ao) continue;
        a.steps.forEach((st, k) => {
          const chk = el('input', { type: 'checkbox', checked: st.on !== false, onclick: (e) => { e.stopPropagation(); st.on = chk.checked; saveActions(); } });
          const srow = el('div', { class: 'it', style: { paddingLeft: '44px', height: '22px', fontSize: '11px', color: 'var(--text2)' }, ondblclick: () => cmd('actionPlay', a.id, k) }, chk, stepLabel(st));
          srow.oncontextmenu = (e) => { e.preventDefault(); showMenu([{ label: 'Play This Step', run: () => cmd('actionPlay', a.id, k) }, { label: 'Delete Step', run: () => { a.steps.splice(k, 1); saveActions(); } }, { label: 'Move Up', enabled: () => k > 0, run: () => { a.steps.splice(k - 1, 0, a.steps.splice(k, 1)[0]); saveActions(); } }], e.clientX, e.clientY); };
          list.append(srow);
        });
      }
    }
  };
  draw();
}
