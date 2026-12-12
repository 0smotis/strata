// Export Timelapse dialog (P1.17): choose the speed. Resolves to the speed (1 to 10) or null on Cancel.
import { app } from '../../state.js';
import { el } from '../../util.js';
import { modal, sliderRow } from '../common.js';
import { planTimelapse, formatDuration, TIMELAPSE_RESOLUTIONS, TIMELAPSE_QUALITIES, TIMELAPSE_SPEEDS } from '../../engine/timelapse.js';

export async function exportTimelapseDialog(d) {
  const frames = d.timelapse?.frames || [];
  const count = frames.length;
  const last = frames[count - 1];
  let speed = app.timelapse.speed;
  const length = el('span', {});
  const update = () => {
    length.textContent = formatDuration(planTimelapse(count, speed).seconds);
  };
  update();
  const res = TIMELAPSE_RESOLUTIONS.find((r) => r.value === app.timelapse.res)?.label || app.timelapse.res;
  const quality = TIMELAPSE_QUALITIES.find((q) => q.value === app.timelapse.quality)?.label || app.timelapse.quality;
  const body = el('div', { class: 'col', style: { display: 'flex', flexDirection: 'column', gap: '10px', minWidth: '380px' } },
    sliderRow({ label: 'Speed', value: speed, min: 1, max: TIMELAPSE_SPEEDS.length, step: 1, onInput: (v) => { speed = v; update(); } }),
    el('div', { class: 'row', style: { justifyContent: 'space-between', color: 'var(--text3)', fontSize: '11px', paddingLeft: '118px' } }, el('span', {}, 'Relaxed'), el('span', {}, 'Quick')),
    el('div', { class: 'row' }, el('label', {}, 'Length'), length),
    el('div', { class: 'row' }, el('label', {}, 'Recorded edits'), el('span', {}, String(count))),
    el('div', { class: 'row' }, el('label', {}, 'Size'), el('span', {}, last ? last.w + ' × ' + last.h + ' px (' + res + ', ' + quality + ' quality)' : '')),
    el('div', { class: 'note', style: { color: 'var(--text3)', fontSize: '11px' } }, 'Saved as an MP4 video.'));
  const ok = await modal({ title: 'Export Timelapse', body, buttons: [{ label: 'Cancel', value: null }, { label: 'Export', value: true, primary: true }] });
  return ok ? speed : null;
}
