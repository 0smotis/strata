// Destructive adjustment dialog (Image › Adjustments).
import { app } from '../../state.js';
import { el, debounce } from '../../util.js';
import { modal } from '../common.js';
import { defaultParams } from '../../engine/adjust.js';
import { renderAdjustmentUI } from '../adjui.js';

// Destructive adjustment dialog (Image › Adjustments)
export async function adjustmentDialog(type, runPreview, initial) {
  const fake = { data: { type, params: initial || defaultParams(type) }, clipped: false, visible: true, touch() {} };
  const w = el('div', { class: 'props', style: { width: '360px', padding: 0 } });
  const fakeDoc = app.doc;
  const preview = debounce(() => runPreview(fake.data.params), 60);
  renderAdjustmentUI(w, fakeDoc, fake, null, { live: preview, commit: () => {}, noHeader: true, noLayerButtons: true });
  setTimeout(() => runPreview(fake.data.params), 0);
  return modal({ title: (await import('../adjui.js')).adjName(type), body: w, buttons: [{ label: 'Cancel', value: null }, { label: 'OK', value: () => fake.data.params, primary: true }] });
}
