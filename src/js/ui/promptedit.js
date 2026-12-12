// Prompt to Edit UI (P4.6): the task bar prompt (instruction, backend picker, Markup), the two
// Markup tools, the Dynamic Layer controls on the task bar and in the Properties panel, and the
// bodies of the Prompt to Edit commands registered in commands/edit.js.
import { app, cmd } from '../state.js';
import { el, cloneCanvas } from '../util.js';
import { ICONS } from '../icons.js';
import { toast, withBusy, promptBox, sliderRow } from './common.js';
import { registerTool, tools } from '../tools/base.js';
import { setTool } from './toolbar.js';
import { requestDraw } from '../view/viewport.js';
import { Layer } from '../doc/document.js';
import { handleGenErr } from '../commands/shared.js';
import { runPromptEdit, moreVariations, buildDynamicFrames, dynamicCanvas, newMarkup, drawMarkupNotes, promptLayerName, markupHasContent, MARKUP_DEFAULTS } from '../ai/promptedit.js';

const TITLE = 'Prompt to Edit';

// Task bar state. `open` shows the prompt on the task bar; `markup` holds the strokes and notes
// for the current document until the edit is generated or the prompt is closed.
const pe = { open: false, docId: null, prompt: '', provider: null, markup: null, prevTool: null, refocus: false, focused: false };
app.promptEdit = pe;

const refresh = () => app.emit('taskbar');

export const isEditLayer = (L) => !!(L && L.generative && L.generative.mode === 'edit');

// ---------- opening and closing ----------

export function openPromptEdit() {
  const d = app.doc;
  if (!d) return;
  if (pe.docId !== d.id || !pe.markup || pe.markup.canvas.width !== d.width || pe.markup.canvas.height !== d.height) {
    pe.markup = newMarkup(d);
    pe.docId = d.id;
  }
  pe.open = true;
  pe.refocus = true;
  loadBackends();
  refresh();
}

export function closePromptEdit() {
  leaveMarkup();
  pe.open = false;
  pe.focused = false;
  pe.refocus = false;
  pe.markup = null;
  pe.docId = null;
  requestDraw();
  refresh();
}

app.on('doc', (d) => {
  if (pe.open && (!d || d.id !== pe.docId)) closePromptEdit();
});

// ---------- backends that can edit by instruction ----------

let editBackends = null;
let loading = null;

function loadBackends() {
  if (loading) return loading;
  loading = app.ai.backendInfo({ refresh: true }).then((info) => {
    editBackends = Object.values(info.backends).filter((b) => b.caps.edit).map((b) => ({ id: b.id, label: b.label, ready: b.ready !== false }));
  }).catch(() => {
    editBackends = [];
  }).finally(() => {
    loading = null;
    refresh();
  });
  return loading;
}

function chosenProvider() {
  if (!editBackends || !editBackends.length) return undefined;
  const ids = editBackends.map((b) => b.id);
  if (pe.provider && ids.includes(pe.provider)) return pe.provider;
  if (ids.includes(app.settings.genProvider)) return app.settings.genProvider;
  const ready = editBackends.find((b) => b.ready);
  return (ready || editBackends[0]).id;
}

// ---------- Markup tools ----------

function markupOverlay(g, v) {
  const m = pe.markup;
  if (!pe.open || !m || !v.d) return;
  g.drawImage(m.canvas, v.o.x, v.o.y, v.d.width * v.z, v.d.height * v.z);
  g.save();
  g.translate(v.o.x, v.o.y);
  drawMarkupNotes(g, m, v.z);
  g.restore();
}

let stroke = null;

registerTool({
  id: 'markupBrush',
  label: 'Markup Brush',
  icon: 'brush',
  defaults: {},
  brushCursor() {
    return { size: pe.markup ? pe.markup.size : MARKUP_DEFAULTS.size, hardness: 100 };
  },
  down(e) {
    const m = pe.markup;
    if (!pe.open || !m) return;
    const g = m.canvas.getContext('2d');
    g.lineCap = 'round';
    g.lineJoin = 'round';
    g.strokeStyle = m.color;
    g.fillStyle = m.color;
    g.lineWidth = m.size;
    g.beginPath();
    g.arc(e.x, e.y, m.size / 2, 0, Math.PI * 2);
    g.fill();
    stroke = { g, x: e.x, y: e.y };
    m.strokes = true;
    requestDraw();
  },
  move(e) {
    if (!stroke) return;
    const g = stroke.g;
    g.beginPath();
    g.moveTo(stroke.x, stroke.y);
    g.lineTo(e.x, e.y);
    g.stroke();
    stroke.x = e.x;
    stroke.y = e.y;
    requestDraw();
  },
  up() {
    stroke = null;
  },
  overlay: markupOverlay,
});

registerTool({
  id: 'markupText',
  label: 'Markup Note',
  icon: 'type',
  cursor: 'text',
  defaults: {},
  async down(e) {
    const m = pe.markup;
    if (!pe.open || !m) return;
    const text = await promptBox('Note:', '', 'Markup');
    if (!text || !text.trim()) return;
    const size = Math.max(14, Math.round(Math.min(app.doc.width, app.doc.height) / 40));
    m.notes.push({ x: e.x, y: e.y, text: text.trim(), color: m.color, size });
    requestDraw();
    refresh();
  },
  overlay: markupOverlay,
});

function setMarkupMode(id) {
  if (app.tool === id) {
    leaveMarkup();
  } else {
    if (!String(app.tool).startsWith('markup')) pe.prevTool = app.tool;
    setTool(id);
  }
  refresh();
}

function leaveMarkup() {
  if (String(app.tool).startsWith('markup')) setTool(pe.prevTool && tools[pe.prevTool] ? pe.prevTool : 'move');
  pe.prevTool = null;
}

function clearMarkup() {
  if (!app.doc) return;
  pe.markup = Object.assign(newMarkup(app.doc), { color: pe.markup.color, size: pe.markup.size });
  requestDraw();
  refresh();
}

// ---------- task bar ----------

// The prompt on the task bar. `B(label, icon, fn, cls)` makes a task bar button.
export function renderPromptBar(tb, B) {
  const m = pe.markup;
  const go = () => cmd('promptToEdit', pe.prompt, { provider: chosenProvider() });
  const inp = el('input', {
    class: 'prompt',
    placeholder: 'Describe the change to the whole image',
    value: pe.prompt,
    oninput: () => { pe.prompt = inp.value; },
    onfocus: () => { pe.focused = true; pe.refocus = false; },
    // A re-render removes the field; only a blur while it is still on the page means focus moved away.
    onblur: () => setTimeout(() => { if (inp.isConnected) pe.focused = false; }, 0),
    onkeydown: (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') go();
      if (e.key === 'Escape') closePromptEdit();
    },
  });
  const picker = el('select', { class: 'pe-model', title: 'Model' });
  if (!editBackends) {
    picker.append(el('option', {}, 'Loading…'));
    picker.disabled = true;
  } else if (!editBackends.length) {
    picker.append(el('option', {}, 'No backend can edit by instruction'));
    picker.disabled = true;
  } else {
    const cur = chosenProvider();
    for (const b of editBackends) picker.append(el('option', { value: b.id, selected: b.id === cur }, b.label + (b.ready ? '' : ' (not set up)')));
    picker.onchange = () => { pe.provider = picker.value; };
  }
  picker.onkeydown = (e) => e.stopPropagation();
  const tbtn = (id, icon, title) => el('button', { class: 'ibtn pe-' + id + (app.tool === id ? ' on' : ''), title, html: ICONS[icon], onclick: () => setMarkupMode(id) });
  const color = el('input', { type: 'color', class: 'pe-color', title: 'Markup color', value: m ? m.color : MARKUP_DEFAULTS.color, oninput: () => { if (pe.markup) pe.markup.color = color.value; } });
  const size = el('input', { type: 'range', class: 'pe-size', title: 'Markup brush size', min: 2, max: 80, value: m ? m.size : MARKUP_DEFAULTS.size, style: { width: '60px' }, oninput: () => { if (pe.markup) pe.markup.size = Number(size.value); requestDraw(); } });
  const parts = [el('div', { class: 'drag-h' }), inp, picker, el('span', { class: 'pe-sep' }),
    tbtn('markupBrush', 'brush', 'Markup: draw on the image to show where and what to change'),
    tbtn('markupText', 'type', 'Markup: add a text note'),
    color];
  if (app.tool === 'markupBrush') parts.push(size);
  if (markupHasContent(m)) parts.push(el('button', { class: 'ibtn pe-clear', title: 'Clear markup', html: ICONS.trash, onclick: clearMarkup }));
  parts.push(B('Generate', 'sparkle', go, 'gen'), el('button', { class: 'ibtn', title: 'Close', html: ICONS.close, onclick: closePromptEdit }));
  tb.append(...parts);
  if (pe.refocus || pe.focused) {
    // Another render may replace the field before this runs, so focus whichever field is on the page.
    setTimeout(() => {
      const cur = tb.querySelector('input.prompt');
      if (cur && !app.modalOpen) cur.focus();
    }, 0);
  }
}

// Extra task bar controls when the active layer is a Prompt to Edit layer.
export function editLayerBarItems(L, B) {
  const G = L.generative;
  if (!G.dynamic) return [B('Dynamic layer', 'sparkle', () => cmd('dynamicLayer', L.id))];
  const rng = el('input', { type: 'range', class: 'pe-amount', min: 0, max: 100, value: G.dynamic.amount, title: 'Intensity', style: { width: '120px' } });
  const num = el('span', { class: 'pe-amount-v', style: { minWidth: '34px', textAlign: 'right' } }, G.dynamic.amount + '%');
  rng.oninput = () => { num.textContent = rng.value + '%'; setDynamicAmount(L.id, Number(rng.value), false); };
  rng.onchange = () => {
    // Let go of focus so later re-renders (undo, Properties) are not held back by the task bar.
    rng.blur();
    setDynamicAmount(L.id, Number(rng.value), true);
  };
  return [el('span', { class: 'muted', style: { padding: '0 4px' } }, 'Intensity'), rng, num];
}

// ---------- Properties panel ----------

export function editLayerProps(w, d, L, header) {
  const G = L.generative;
  w.append(header(ICONS.sparkle, 'Generative Layer'));
  w.append(el('div', { class: 'muted' }, 'Prompt to Edit'));
  const ta = el('textarea', { rows: 2, style: { width: '100%' }, placeholder: 'Describe the change to the whole image' });
  ta.value = G.prompt || '';
  ta.onkeydown = (e) => e.stopPropagation();
  w.append(ta);
  w.append(el('div', { class: 'btnrow' }, el('button', { class: 'btn primary', onclick: () => cmd('promptEditMore', L.id, ta.value) }, 'Generate')));
  if (G.dynamic) {
    w.append(sliderRow({ label: 'Intensity', value: G.dynamic.amount, min: 0, max: 100, unit: '%', onInput: (v) => setDynamicAmount(L.id, v, false), onChange: (v) => setDynamicAmount(L.id, v, true) }));
    if (!G.dynamic.generated) w.append(el('div', { class: 'muted' }, 'Blends the original and the edit (the backend did not make in-between states).'));
  } else {
    w.append(el('div', { class: 'btnrow' }, el('button', { class: 'btn', onclick: () => cmd('dynamicLayer', L.id) }, 'Dynamic layer')));
  }
  const v = el('div', { class: 'variants' });
  G.variants.forEach((c, k) => {
    const t = document.createElement('canvas');
    t.width = 90;
    t.height = 90;
    const g = t.getContext('2d');
    const s = Math.max(90 / c.width, 90 / c.height);
    g.drawImage(c, (90 - c.width * s) / 2, (90 - c.height * s) / 2, c.width * s, c.height * s);
    t.className = k === G.index ? 'on' : '';
    t.title = 'Variation ' + (k + 1);
    t.onclick = () => cmd('promptEditVariant', L.id, k);
    v.append(t);
  });
  w.append(el('div', { class: 'muted' }, `Variations (${G.variants.length})`), v);
}

// ---------- command bodies ----------

// Edit › Prompt to Edit. With no prompt, opens the prompt on the task bar.
export async function promptToEdit(prompt, { provider } = {}) {
  const d = app.doc;
  if (!d) return;
  if (prompt == null) {
    openPromptEdit();
    return;
  }
  const markup = pe.open && pe.docId === d.id ? pe.markup : null;
  try {
    await withBusy('Generating…', async (prog) => {
      const G = await runPromptEdit(d, prompt, { provider, markup, count: 1, onProgress: prog });
      const L = new Layer('pixel', { name: promptLayerName(prompt) });
      L.canvas = cloneCanvas(G.variants[0]);
      L.x = 0;
      L.y = 0;
      L.generative = G;
      const top = d.layers[d.layers.length - 1];
      d.addLayer(L, { above: top ? top.id : null });
      d.commit(TITLE, 'sparkle');
    });
  } catch (e) {
    handleGenErr(e, TITLE);
    return;
  }
  pe.prompt = '';
  closePromptEdit();
  app.emit('show-panel', 'properties');
}

// Layer data is replaced, never changed in place, so history snapshots keep their own state.
function replaceGenerative(L, G) {
  L.generative = G;
  L.canvas = G.dynamic ? dynamicCanvas(G) : cloneCanvas(G.variants[G.index]);
  L.touch(true);
}

function withEndFrame(dynamic, canvas) {
  if (!dynamic) return null;
  const frames = dynamic.frames.map((f) => (f.t === 1 ? { t: 1, canvas } : f));
  return { ...dynamic, frames };
}

export async function convertToDynamic(id) {
  const d = app.doc;
  const L = d && d.find(id);
  if (!isEditLayer(L) || L.generative.dynamic) return;
  const G = L.generative;
  let r;
  try {
    r = await withBusy('Converting to Dynamic Layer…', (prog) => buildDynamicFrames(G, { onProgress: prog }));
  } catch (e) {
    handleGenErr(e, TITLE);
    return;
  }
  replaceGenerative(L, { ...G, dynamic: { amount: 100, frames: r.frames, generated: r.generated } });
  if (!r.generated) toast(`Could not generate in-between states: ${r.error && r.error.message ? r.error.message : r.error}. The Intensity slider blends the original and the edit instead.`, 'err', 8000);
  d.commit('Dynamic Layer', 'sparkle');
  app.emit('show-panel', 'properties');
  refresh();
}

export function setDynamicAmount(id, amount, final = true) {
  const d = app.doc;
  const L = d && d.find(id);
  if (!isEditLayer(L) || !L.generative.dynamic) return;
  const G = L.generative;
  const v = Math.round(Math.min(100, Math.max(0, Number(amount) || 0)));
  if (v !== G.dynamic.amount) replaceGenerative(L, { ...G, dynamic: { ...G.dynamic, amount: v } });
  d.invalidate();
  if (final) d.commit('Dynamic Layer Intensity', 'sparkle');
}

export function pickEditVariant(id, k) {
  const d = app.doc;
  const L = d && d.find(id);
  if (!isEditLayer(L) || !L.generative.variants[k]) return;
  const G = L.generative;
  replaceGenerative(L, { ...G, index: k, dynamic: withEndFrame(G.dynamic, G.variants[k]) });
  d.commit('Generative Variation', 'sparkle');
}

export async function moreEditVariations(id, prompt) {
  const d = app.doc;
  const L = d && d.find(id);
  if (!isEditLayer(L)) return;
  const G = L.generative;
  try {
    await withBusy('Generating…', async (prog) => {
      const r = await moreVariations(G, { prompt, count: 1, onProgress: prog });
      const variants = [...G.variants, ...r.canvases];
      const index = variants.length - 1;
      const samePrompt = r.sent === G.sent;
      const p = prompt == null ? G.prompt : prompt;
      replaceGenerative(L, { ...G, prompt: p, sent: r.sent, variants, index, dynamic: samePrompt ? withEndFrame(G.dynamic, variants[index]) : null });
      if (!samePrompt) L.name = promptLayerName(p);
      d.commit('Generate', 'sparkle');
    });
  } catch (e) {
    handleGenErr(e, TITLE);
  }
}
