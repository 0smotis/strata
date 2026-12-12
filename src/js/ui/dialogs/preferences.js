// Preferences dialog, including the Updates section.
import { app } from '../../state.js';
import { el } from '../../util.js';
import { modal, selectEl, checkEl, numField, toast } from '../common.js';
import { requestDraw } from '../../view/viewport.js';

// ---------- Updates ----------
export function updateStatusText(st) {
  if (!st) return '';
  const r = { dev: 'Updates are off when running from source.', portable: 'This copy was unzipped rather than installed. Install Strata with Strata-Setup.exe to get automatic updates.', 'no-token': 'Paste a read-only GitHub token below to turn on updates.' };
  if (st.state === 'unavailable') return r[st.reason] || 'Updates are unavailable.';
  return { idle: `Version ${st.current || st.version || ''} — updates on (${st.feed || '0smotis/strata'}).`, checking: 'Checking for updates…', current: `You're up to date (${st.version || st.current}).`, available: `Version ${st.version} is available.`, downloading: `Downloading ${st.version || 'update'}… ${st.percent || 0}%`, ready: `Version ${st.version} is ready — restart Strata to install it.`, error: st.message || 'Update check failed.' }[st.state] || '';
}
function updatesBox() {
  const status = el('div', { class: 'note', style: { color: 'var(--text)' } }, 'Checking…');
  const tok = el('input', { type: 'password', placeholder: 'github_pat_… (read-only, Contents: Read on 0smotis/strata)', style: { flex: 1, minWidth: '280px' } });
  tok.onkeydown = (e) => { if (e.key !== 'Escape') e.stopPropagation(); };
  const refresh = async () => { const st = await window.host.updates.status(); status.textContent = updateStatusText(st) + (st.hasToken ? '  (token saved)' : ''); installBtn.style.display = st.state === 'ready' ? '' : 'none'; };
  const saveBtn = el('button', { class: 'btn', onclick: async () => { try { await window.host.updates.setToken(tok.value); tok.value = ''; toast('Update token saved', 'ok', 1500); refresh(); } catch (e) { toast(e.message, 'err'); } } }, 'Save Token');
  const clearBtn = el('button', { class: 'btn quiet', onclick: async () => { await window.host.updates.setToken(''); refresh(); } }, 'Remove');
  const checkBtn = el('button', { class: 'btn', onclick: async () => { status.textContent = 'Checking for updates…'; await window.host.updates.check(); setTimeout(refresh, 600); } }, 'Check for Updates');
  const installBtn = el('button', { class: 'btn primary', style: { display: 'none' }, onclick: () => window.host.updates.install() }, 'Restart and Update');
  const auto = checkEl('Download updates automatically', app.settings.updateAuto !== false, async (v) => { app.settings.updateAuto = v; await window.host.updates.setAuto(v); });
  refresh();
  const off = (s) => refresh(); window.host.on('updates:status', off);
  return el('div', { style: { display: 'flex', flexDirection: 'column', gap: '8px' } }, status, el('div', { class: 'row' }, el('label', {}, 'GitHub token'), tok), el('div', { class: 'btnrow', style: { display: 'flex', gap: '6px' } }, saveBtn, clearBtn, checkBtn, installBtn), auto);
}

// ---------- Preferences ----------
export async function preferencesDialog() {
  const s = { ...app.settings };
  const sec = (t) => el('div', { style: { fontWeight: 600, marginTop: '6px' } }, t);
  const txt = (k, ph, type = 'text') => { const i = el('input', { type, value: s[k] || '', placeholder: ph, style: { flex: 1, minWidth: '280px' } }); i.oninput = () => s[k] = i.value; i.onkeydown = (e) => { if (e.key !== 'Enter' && e.key !== 'Escape') e.stopPropagation(); }; return i; };
  const info = await window.host.aiBackends().catch(() => null);
  const backends = info ? Object.values(info.backends) : [];
  const defaults = (info && info.defaults) || {};
  const capsText = (id, kind) => {
    const b = info && info.backends[id];
    if (!b) return kind === 'image' ? 'With no backend, Generative Fill with an empty prompt removes or fills using local AI.' : 'With no backend, features that need a language model are off.';
    const ops = Object.keys(b.caps).filter((op) => info.ops[op] && (kind === 'text' ? op === 'text' : op !== 'text'));
    const parts = ops.map((op) => info.ops[op] + (op === 'upscale' ? ' (' + b.caps.upscale.scales.map((x) => x + 'x').join(', ') + ')' : ''));
    if (kind === 'image' && b.caps.references) parts.push('up to ' + b.caps.references.max + ' reference images');
    if (kind === 'text' && b.caps.text && b.caps.text.images) parts.push('can read images');
    return 'Can do: ' + parts.join(', ') + '.';
  };
  const backendRow = (label, key, kind, noneLabel) => {
    const note = el('div', { class: 'note', 'data-caps': kind }, capsText(s[key] || 'none', kind));
    const opts = [['none', noneLabel], ...backends.filter((b) => b.kinds.includes(kind)).map((b) => [b.id, b.label])];
    const sel = selectEl(opts, s[key] || 'none', (v) => { s[key] = v; note.textContent = capsText(v, kind); });
    sel.dataset.pref = key;
    return [el('div', { class: 'row' }, el('label', {}, label), sel), note];
  };
  const body = el('div', { style: { width: '560px' } },
    sec('General'),
    el('div', { class: 'row' }, el('label', {}, 'History States'), numField({ value: s.historyStates || 50, min: 5, max: 1000, width: 70, onChange: (v) => s.historyStates = v })),
    checkEl('Zoom with scroll wheel', !!s.wheelZoom, (v) => s.wheelZoom = v),
    el('div', { class: 'row' }, el('label', {}, 'Grid every'), numField({ value: s.gridSize || 100, min: 2, max: 5000, unit: 'px', width: 70, onChange: (v) => s.gridSize = v }), el('span', { class: 'muted' }, 'Subdivisions'), numField({ value: s.gridSub || 4, min: 1, max: 100, width: 50, onChange: (v) => s.gridSub = v })),
    sec('Generative AI'),
    ...backendRow('Image backend', 'genProvider', 'image', 'None (empty prompt → local fill only)'),
    ...backendRow('Text backend', 'textProvider', 'text', 'None'),
    el('div', { class: 'row' }, el('label', {}, 'SD server URL'), txt('a1111Url', defaults.a1111Url || 'http://127.0.0.1:7860')),
    el('div', { class: 'row' }, el('label', {}, 'Stability key'), txt('stabilityKey', 'sk-…', 'password')),
    el('div', { class: 'row' }, el('label', {}, 'Stability model'), txt('stabilityModel', defaults.stabilityModel || '')),
    el('div', { class: 'row' }, el('label', {}, 'OpenAI key'), txt('openaiKey', 'sk-…', 'password')),
    el('div', { class: 'row' }, el('label', {}, 'OpenAI image model'), txt('openaiModel', defaults.openaiModel || '')),
    el('div', { class: 'row' }, el('label', {}, 'OpenAI text model'), txt('openaiTextModel', defaults.openaiTextModel || '')),
    el('div', { class: 'row' }, el('label', {}, 'Gemini key'), txt('geminiKey', 'API key', 'password')),
    el('div', { class: 'row' }, el('label', {}, 'Gemini image model'), txt('geminiImageModel', defaults.geminiImageModel || '')),
    el('div', { class: 'row' }, el('label', {}, 'Gemini text model'), txt('geminiTextModel', defaults.geminiTextModel || '')),
    el('div', { class: 'row' }, el('label', {}, 'Anthropic key'), txt('anthropicKey', 'sk-ant-…', 'password')),
    el('div', { class: 'row' }, el('label', {}, 'Claude model'), txt('anthropicModel', defaults.anthropicModel || '')),
    el('div', { class: 'row' }, el('label', {}, 'Local LLM URL'), txt('localLlmUrl', defaults.localLlmUrl || '')),
    el('div', { class: 'row' }, el('label', {}, 'Local LLM model'), txt('localLlmModel', defaults.localLlmModel || '')),
    el('div', { class: 'row' }, el('label', {}, 'Negative prompt'), txt('negativePrompt', defaults.negativePrompt || 'blurry, low quality, watermark, text')),
    el('div', { class: 'note' }, 'API keys are encrypted with your Windows account (DPAPI) and only sent to the backend they belong to. Images and prompts go only to the backend you pick for a feature; local servers stay on this PC. Local AI tools (Select Subject, Remove Background, Select Sky, Remove Tool) run entirely on your PC; their models download once on first use (~40–200 MB each).'),
    sec('Updates'),
    updatesBox(),
    sec('Local AI models'),
    el('div', { class: 'row' }, el('label', {}, 'Subject model'), selectEl([['briaai/RMBG-1.4', 'RMBG-1.4 (best quality, non-commercial license)'], ['Xenova/modnet', 'MODNet (portraits, Apache-2.0)']], s.subjectModel || 'briaai/RMBG-1.4', (v) => s.subjectModel = v)),
    checkEl('Use GPU (WebGPU) for AI when available', s.useGPU !== false, (v) => s.useGPU = v),
  );
  const r = await modal({ title: 'Preferences', body, buttons: [{ label: 'Cancel', value: null }, { label: 'OK', value: true, primary: true }] });
  if (!r) return;
  app.settings = s;
  await window.host.setSettings(s);
  if (app.ai && app.ai.forgetBackendInfo) app.ai.forgetBackendInfo();
  for (const d of app.docs) d.historyLimit = s.historyStates || 50;
  toast('Preferences saved', 'ok', 1500);
  requestDraw();
}
