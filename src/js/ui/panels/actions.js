// Actions panel.
import { app, cmd } from '../../state.js';
import { el } from '../../util.js';
import { ICONS } from '../../icons.js';
import { showMenu } from '../common.js';
import { stepLabel, saveActions } from '../../commands/actions.js';

// ---------- Actions ----------
export function actionsPanel(body) {
  const list = el('div', { class: 'hist', style: { flex: 1, overflow: 'auto' } }); body.append(list);
  const fb = (icon, title, fn, cls = '') => el('button', { class: 'ibtn ' + cls, title, html: ICONS[icon], onclick: fn });
  const foot = el('div', { class: 'pfoot' });
  body.append(foot);
  const open = app._openActions || (app._openActions = new Set(['set-default']));
  const render = () => {
    list.innerHTML = ''; foot.innerHTML = '';
    foot.append(fb('stop', 'Stop playing/recording', () => cmd('actionStop')), fb('record', 'Begin recording', () => cmd('actionRecord'), app.recording ? 'on' : ''), fb('play', 'Play selection', () => cmd('actionPlay')), el('span', { class: 'grow' }), fb('folder', 'Create new set', () => cmd('actionNewSet')), fb('plus', 'Create new action', () => cmd('actionNew')), fb('trash', 'Delete', () => cmd('actionDelete')));
    if (app.recording) foot.querySelector('.on').style.color = '#ff5050';
    for (const set of app.actionSets) {
      const so = open.has(set.id);
      list.append(el('div', { class: 'it', onclick: () => { so ? open.delete(set.id) : open.add(set.id); app.selectedSet = set.id; render(); } }, el('span', { class: 'ico', html: so ? ICONS.chevronDown : ICONS.chevronRight }), el('span', { class: 'ico', html: ICONS.folder }), set.name));
      if (!so) continue;
      for (const a of set.actions) {
        const ao = open.has(a.id);
        const row = el('div', { class: 'it' + (app.selectedAction === a.id ? ' on' : ''), style: { paddingLeft: '22px' }, onclick: () => { app.selectedAction = a.id; app.selectedSet = set.id; render(); }, ondblclick: async () => { const { promptBox } = await import('../common.js'); const n = await promptBox('Name:', a.name, 'Action Options'); if (n) { a.name = n; saveActions(); } } },
          el('span', { class: 'ico', html: ao ? ICONS.chevronDown : ICONS.chevronRight, onclick: (e) => { e.stopPropagation(); ao ? open.delete(a.id) : open.add(a.id); render(); } }), el('span', {}, a.name), el('span', { class: 'grow' }), app.recording === a.id ? el('span', { style: { color: '#ff5050', fontSize: '10px' } }, '● REC') : null);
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
  render();
  const off = app.on('actions', render);
  body._cleanup = off;
  body._menu = () => [{ label: 'New Action…', cmd: 'actionNew' }, { label: 'New Set…', cmd: 'actionNewSet' }, { label: 'Duplicate', cmd: 'actionDuplicate' }, { label: 'Delete', cmd: 'actionDelete' }, '-', { label: 'Start Recording', cmd: 'actionRecord' }, { label: 'Stop Recording', cmd: 'actionStop' }, { label: 'Play', cmd: 'actionPlay' }, '-', { label: 'Batch…', cmd: 'batch' }, '-', { label: 'Load Actions…', cmd: 'actionsImport' }, { label: 'Save Actions…', cmd: 'actionsExport' }, { label: 'Reset Actions', cmd: 'actionsReset' }];
}
