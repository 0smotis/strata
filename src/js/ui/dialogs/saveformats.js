// Edit › Customize Save Dialog File Formats: choose which formats File › Save As offers, and their order.
import { el } from '../../util.js';
import { ICONS } from '../../icons.js';
import { modal } from '../common.js';
import { normalizeSaveFormats, defaultSaveFormats, moveSaveFormat, saveFormatLabel } from '../../doc/saveformats.js';

// Resolves to the new ordered list of { id, on }, or null on Cancel.
export async function saveFormatsDialog(stored) {
  let list = normalizeSaveFormats(stored);
  const rows = el('div', { class: 'saveformats', style: { display: 'flex', flexDirection: 'column', gap: '2px', minWidth: '360px' } });
  const note = el('div', { class: 'note' });

  const draw = () => {
    rows.innerHTML = '';
    list.forEach((item, i) => {
      const box = el('input', { type: 'checkbox', checked: item.on, 'data-format': item.id });
      box.onchange = () => {
        item.on = box.checked;
        drawNote();
      };
      const up = el('button', { class: 'ibtn', title: 'Move Up', disabled: i === 0, html: ICONS.chevronDown, style: { transform: 'rotate(180deg)' } });
      up.onclick = () => {
        list = moveSaveFormat(list, item.id, -1);
        draw();
      };
      const down = el('button', { class: 'ibtn', title: 'Move Down', disabled: i === list.length - 1, html: ICONS.chevronDown });
      down.onclick = () => {
        list = moveSaveFormat(list, item.id, 1);
        draw();
      };
      rows.append(el('div', { class: 'row', style: { gap: '6px' } }, el('label', { style: { flex: 1, width: 'auto' } }, box, ' ' + saveFormatLabel(item.id)), up, down));
    });
    drawNote();
  };
  const drawNote = () => {
    note.textContent = list.some((x) => x.on)
      ? 'The first selected format is the one Save As starts with.'
      : 'No formats are selected. Save As will offer Photoshop format only.';
  };

  const restore = el('button', { class: 'btn quiet' }, 'Restore Defaults');
  restore.onclick = () => {
    list = defaultSaveFormats();
    draw();
  };
  const clear = el('button', { class: 'btn quiet' }, 'Clear Formats');
  clear.onclick = () => {
    list = list.map((x) => ({ ...x, on: false }));
    draw();
  };

  draw();
  const body = el('div', { style: { display: 'flex', flexDirection: 'column', gap: '10px' } },
    el('div', {}, 'Select the file formats that appear in the Save As dialog. Use the arrows to change their order.'),
    rows,
    el('div', { style: { display: 'flex', gap: '6px' } }, restore, clear),
    note);
  return modal({
    title: 'Customize Save Dialog File Formats',
    body,
    buttons: [{ label: 'Cancel', value: null }, { label: 'Done', value: () => list, primary: true }],
  });
}
