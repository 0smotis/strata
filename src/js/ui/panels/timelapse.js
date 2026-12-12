// Timelapse panel (P1.17): start and stop recording, resolution, quality, and export.
import { app, cmd } from '../../state.js';
import { el } from '../../util.js';
import { ICONS } from '../../icons.js';
import { selectEl, checkEl } from '../common.js';
import { setTimelapseSetting, timelapseInfo } from '../../commands/timelapse.js';
import { planTimelapse, formatDuration, TIMELAPSE_RESOLUTIONS, TIMELAPSE_QUALITIES } from '../../engine/timelapse.js';

export function timelapsePanel(body) {
  const wrap = el('div', { class: 'props timelapse', style: { flex: 1, overflow: 'auto' } });
  const foot = el('div', { class: 'pfoot' });
  body.append(wrap, foot);
  const render = () => {
    wrap.innerHTML = '';
    foot.innerHTML = '';
    const d = app.doc;
    const s = app.timelapse;
    const info = timelapseInfo(d);
    const status = !d
      ? 'Open a document to record a timelapse.'
      : info.recording
        ? 'Recording "' + d.name + '"'
        : info.count
          ? 'Paused'
          : 'Not recording';
    wrap.append(
      el('div', { class: 'row tl-status' },
        el('span', { style: { color: info.recording ? '#ff5050' : 'var(--text3)', fontSize: '14px', width: '14px' } }, info.recording ? '●' : '○'),
        el('span', {}, status)),
      d ? el('div', { class: 'row muted tl-count' }, info.count + (info.count === 1 ? ' edit recorded' : ' edits recorded') + (info.count ? ' · about ' + formatDuration(planTimelapse(info.count, s.speed).seconds) : '')) : null,
      el('div', { class: 'btnrow' },
        el('button', { class: 'btn' + (info.recording ? '' : ' primary'), disabled: !d, onclick: () => cmd('timelapseToggle') }, info.recording ? 'Stop Recording' : (info.count ? 'Resume Recording' : 'Start Recording')),
        el('button', { class: 'btn', disabled: !info.count, onclick: () => cmd('timelapseExport') }, 'Export…')),
      el('h4', {}, 'Settings'),
      el('div', { class: 'row' }, el('label', {}, 'Resolution'), selectEl(TIMELAPSE_RESOLUTIONS, s.res, (v) => setTimelapseSetting('res', Number(v)))),
      el('div', { class: 'row' }, el('label', {}, 'Quality'), selectEl(TIMELAPSE_QUALITIES, s.quality, (v) => setTimelapseSetting('quality', v))),
      checkEl('Record all open files', s.recordAll, (v) => setTimelapseSetting('recordAll', v)),
      el('div', { class: 'muted', style: { fontSize: '11px' } }, 'Timelapse records your edits, not idle time. The recording is kept while the document is open.'));
    foot.append(
      el('button', { class: 'ibtn' + (info.recording ? ' on' : ''), title: info.recording ? 'Stop recording' : 'Start recording', html: info.recording ? ICONS.stop : ICONS.record, disabled: !d, onclick: () => cmd('timelapseToggle') }),
      el('span', { class: 'grow' }),
      el('button', { class: 'ibtn', title: 'Delete recording', html: ICONS.trash, disabled: !info.count, onclick: () => cmd('timelapseDelete') }));
    const rec = foot.querySelector('.on');
    if (rec) rec.style.color = '#ff5050';
  };
  render();
  const off = app.on('timelapse', render);
  const off2 = app.on('doc', render);
  body._cleanup = () => {
    off();
    off2();
  };
}
