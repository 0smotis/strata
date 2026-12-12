// Keyboard Shortcuts dialog.
import { el } from '../../util.js';
import { modal } from '../common.js';

export async function shortcutsDialog(list) {
  const t = el('div', { class: 'kbd-table' });
  for (const [k, d] of list) t.append(el('span', {}, d), el('span', {}, el('kbd', {}, k)));
  return modal({ title: 'Keyboard Shortcuts', body: t, buttons: [{ label: 'Close', value: true, primary: true }] });
}
