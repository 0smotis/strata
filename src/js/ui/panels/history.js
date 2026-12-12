// History panel.
import { app, cmd } from '../../state.js';
import { el } from '../../util.js';
import { ICONS } from '../../icons.js';

// ---------- History ----------
const HIST_ICON = { new: 'newFile', open: 'open' };
export function historyPanel(body) {
  const list = el('div', { class: 'hist' }); body.append(list);
  const foot = el('div', { class: 'pfoot' }, el('button', { class: 'ibtn', title: 'Create new snapshot', html: ICONS.camera, onclick: () => cmd('snapshot') }), el('button', { class: 'ibtn', title: 'Delete current state', html: ICONS.trash, onclick: () => cmd('deleteHistoryState') }));
  body.append(foot);
  const render = () => {
    const d = app.doc; list.innerHTML = ''; if (!d) return;
    for (const s of (d.snapshots || [])) {
      const c = s.thumb;
      list.append(el('div', { class: 'snap', onclick: () => cmd('restoreSnapshot', s) }, el('div', { class: 'vis', style: { width: '16px' }, html: app.historySourceSnap === s ? ICONS.historyBrush : '' }), c, el('span', {}, s.name)));
    }
    d.history.forEach((h, k) => {
      const src = el('span', { class: 'ico', title: 'Set the source for the history brush', html: (app.historySource ?? 0) === k ? ICONS.historyBrush : '', style: { width: '16px', cursor: 'pointer' } });
      src.onclick = (e) => { e.stopPropagation(); app.historySource = k; render(); };
      const it = el('div', { class: 'it' + (k === d.hIndex ? ' on' : '') + (k > d.hIndex ? ' future' : ''), onclick: () => d.goto(k) }, src, el('span', { class: 'ico', html: ICONS[HIST_ICON[h.icon] || h.icon] || ICONS.history }), h.name);
      list.append(it);
    });
    const on = list.querySelector('.it.on'); if (on) on.scrollIntoView({ block: 'nearest' });
  };
  render();
  let off;
  const bind = () => { off && off(); const d = app.doc; render(); if (!d) return; off = d.on('history', render); };
  bind();
  const o2 = app.on('doc', bind);
  body._cleanup = () => { off && off(); o2(); };
}
