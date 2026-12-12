// File formats offered by File › Save As, and the user's choice of which ones appear and in what order
// (Edit › Customize Save Dialog File Formats). Pure data and functions: no DOM, safe to test in Node.
//
// The stored setting is `app.settings.saveFormats`: an ordered list of `{ id, on }`. Formats added to
// SAVE_FORMATS later appear at the end of an older stored list, shown.

export const SAVE_FORMATS = [
  { id: 'psd', label: 'Photoshop', extensions: ['psd'], native: true },
  { id: 'png', label: 'PNG', extensions: ['png'] },
  { id: 'jpeg', label: 'JPEG', extensions: ['jpg', 'jpeg'] },
  { id: 'webp', label: 'WebP', extensions: ['webp'] },
];

const byId = new Map(SAVE_FORMATS.map((f) => [f.id, f]));

export function defaultSaveFormats() {
  return SAVE_FORMATS.map((f) => ({ id: f.id, on: true }));
}

// Turns whatever is stored into a complete, valid list: unknown ids and duplicates are dropped,
// missing formats are added at the end, shown.
export function normalizeSaveFormats(stored) {
  const out = [];
  const seen = new Set();
  if (Array.isArray(stored)) {
    for (const item of stored) {
      if (!item || !byId.has(item.id) || seen.has(item.id)) continue;
      seen.add(item.id);
      out.push({ id: item.id, on: item.on !== false });
    }
  }
  for (const f of SAVE_FORMATS) {
    if (!seen.has(f.id)) out.push({ id: f.id, on: true });
  }
  return out;
}

// Filters for the native Save dialog, in the user's order. The first filter is the one selected when
// the dialog opens. If every format is hidden, Photoshop format is offered so Save As still works.
export function saveDialogFilters(stored) {
  const shown = normalizeSaveFormats(stored).filter((x) => x.on).map((x) => byId.get(x.id));
  const list = shown.length ? shown : [byId.get('psd')];
  return list.map((f) => ({ name: filterName(f), extensions: f.extensions }));
}

export function filterName(f) {
  return f.label + ' (' + f.extensions.map((e) => '*.' + e).join(';') + ')';
}

// The extension a new file name gets: the first shown format's.
export function defaultSaveExtension(stored) {
  return saveDialogFilters(stored)[0].extensions[0];
}

// Moves one format up (-1) or down (+1). Returns a new list.
export function moveSaveFormat(list, id, dir) {
  const out = list.map((x) => ({ ...x }));
  const i = out.findIndex((x) => x.id === id);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= out.length) return out;
  const t = out[i];
  out[i] = out[j];
  out[j] = t;
  return out;
}

export function saveFormatLabel(id) {
  const f = byId.get(id);
  return f ? filterName(f) : id;
}
