// Layer Cleanup dialog (broom button at the bottom of the Layers panel).
import { el } from '../../util.js';
import { modal, checkEl } from '../common.js';

const LAST_KEY = 'strata.layerCleanup';

// Resolves to { scope: 'document' | 'selected', deleteEmpty, rename, defaultOnly } or null on Cancel.
export async function layerCleanupDialog({ selectedCount = 0 } = {}) {
  let last = {};
  try {
    last = JSON.parse(localStorage.getItem(LAST_KEY) || '{}');
  } catch {
    last = {};
  }
  const o = {
    scope: selectedCount > 1 ? 'selected' : 'document',
    deleteEmpty: last.deleteEmpty !== false,
    rename: last.rename !== false,
    defaultOnly: last.defaultOnly !== false,
  };

  const radio = (value, label, disabled) => {
    const r = el('input', { type: 'radio', name: 'lc-scope', value, checked: o.scope === value, disabled });
    r.addEventListener('change', () => {
      if (r.checked) o.scope = value;
    });
    return el('label', { style: { display: 'block', margin: '2px 0' } }, r, ' ' + label);
  };

  const block = (lbl) => {
    lbl.style.display = 'block';
    lbl.style.margin = '3px 0';
    return lbl;
  };
  const defaultOnly = checkEl('Only layers with default names (Layer 1, Shape 2…)', o.defaultOnly, (v) => {
    o.defaultOnly = v;
  });
  block(defaultOnly);
  defaultOnly.style.marginLeft = '22px';
  defaultOnly.input.disabled = !o.rename;

  const body = el('div', { class: 'layer-cleanup', style: { minWidth: '340px' } },
    el('div', { class: 'muted', style: { marginBottom: '8px' } }, 'Tidy up the Layers panel. You can undo this in one step.'),
    el('div', { style: { fontWeight: 600, margin: '6px 0 2px' } }, 'Apply to'),
    radio('document', 'Entire document', false),
    radio('selected', selectedCount ? `Selected layers (${selectedCount})` : 'Selected layers', !selectedCount),
    el('div', { style: { fontWeight: 600, margin: '10px 0 2px' } }, 'Actions'),
    block(checkEl('Delete empty layers', o.deleteEmpty, (v) => {
      o.deleteEmpty = v;
    })),
    block(checkEl('Rename layers by their content', o.rename, (v) => {
      o.rename = v;
      defaultOnly.input.disabled = !v;
    })),
    defaultOnly,
  );

  const r = await modal({
    title: 'Layer Cleanup',
    body,
    buttons: [{ label: 'Cancel', value: null }, { label: 'Clean Up', value: true, primary: true }],
  });
  if (!r) return null;
  try {
    localStorage.setItem(LAST_KEY, JSON.stringify({ deleteEmpty: o.deleteEmpty, rename: o.rename, defaultOnly: o.defaultOnly }));
  } catch {
    // storage full or unavailable: the dialog just won't remember the choices
  }
  return o;
}
