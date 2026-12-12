// The menu bar definition (MENUS), keyboard shortcuts (SHORTCUTS) and command search entries.
import { D, hasLayer, hasSel } from './shared.js';
import { app, cmd, setActiveDoc } from '../state.js';
import { toast } from '../ui/common.js';
import { basename } from '../doc/io.js';
import { setTool } from '../ui/toolbar.js';
import { preferencesDialog } from '../ui/dialogs/preferences.js';
import { FILTERS, FILTER_CATEGORIES } from '../engine/filters.js';
import { ADJUSTMENT_TYPES } from '../engine/adjust.js';

// ---------- menu bar ----------
const filterMenu = () => {
  const cats = {};
  for (const [k, f] of Object.entries(FILTERS)) { if (f.category === 'Adjust') continue; (cats[f.category] ||= []).push({ label: f.name, cmd: 'filter', args: [k] }); }
  return [
    { label: app.lastFilter ? 'Last Filter: ' + FILTERS[app.lastFilter.key].name.replace('…', '') : 'Last Filter', cmd: 'lastFilter', key: 'Alt+Ctrl+F' }, '-',
    { label: 'Convert for Smart Filters', cmd: 'convertForSmartFilters' }, '-',
    { label: 'Neural Filters…', cmd: 'neuralFilters', icon: 'sparkle' }, '-',
    { label: 'Camera Raw Filter…', cmd: 'cameraRaw', key: 'Shift+Ctrl+A' }, { label: 'Liquify…', cmd: 'liquify', key: 'Shift+Ctrl+X' }, '-',
    ...FILTER_CATEGORIES.filter(c => cats[c]).map(c => ({ label: c, sub: cats[c].sort((a, b) => a.label.localeCompare(b.label)) })),
  ];
};
const adjustSub = () => [
  ...ADJUSTMENT_TYPES.map(a => ({ label: a.name.replace(/…?$/, a.type === 'invert' ? '' : '…'), cmd: 'adjustment', args: [a.type], key: { levels: 'Ctrl+L', curves: 'Ctrl+M', hueSaturation: 'Ctrl+U', colorBalance: 'Ctrl+B', blackWhite: 'Alt+Shift+Ctrl+B', invert: 'Ctrl+I' }[a.type] })),
  '-', { label: 'Shadows/Highlights…', cmd: 'filter', args: ['shadowsHighlights'] }, { label: 'Desaturate', cmd: 'desaturate', key: 'Shift+Ctrl+U' }, { label: 'Equalize', cmd: 'equalize' },
];
export const MENUS = [
  ['File', () => [
    { label: 'New…', cmd: 'newDoc', key: 'Ctrl+N' }, { label: 'Open…', cmd: 'open', key: 'Ctrl+O' },
    { label: 'Open Recent', sub: () => app.recent.length ? [...app.recent.map(p => ({ label: basename(p), run: () => cmd('openRecent', p) })), '-', { label: 'Clear Recent File List', cmd: 'clearRecent' }] : [{ label: '(none)', enabled: () => false }] }, '-',
    { label: 'Close', cmd: 'close', key: 'Ctrl+W' }, { label: 'Close All', cmd: 'closeAll', key: 'Alt+Ctrl+W' }, { label: 'Save', cmd: 'save', key: 'Ctrl+S' }, { label: 'Save As…', cmd: 'saveAs', key: 'Shift+Ctrl+S' }, { label: 'Revert', cmd: 'revert', key: 'F12' }, '-',
    { label: 'Export', sub: [{ label: 'Quick Export as PNG', cmd: 'quickExport' }, { label: 'Export As…', cmd: 'exportAs', key: 'Alt+Shift+Ctrl+W' }, '-', { label: 'Artboards to Files…', cmd: 'exportArtboards' }, { label: 'Animated GIF…', cmd: 'exportGif' }, { label: 'Render Video…', cmd: 'exportVideo' }] },
    { label: 'Automate', sub: [{ label: 'Batch…', cmd: 'batch' }] }, '-',
    { label: 'Place Embedded…', cmd: 'placeEmbedded' }, '-', { label: 'Exit', cmd: 'exit', key: 'Ctrl+Q' }]],
  ['Edit', () => [
    { label: 'Undo ' + (D()?.history[D().hIndex]?.name || ''), cmd: 'undo', key: 'Ctrl+Z' }, { label: 'Redo ' + (D()?.history[D()?.hIndex + 1]?.name || ''), cmd: 'redo', key: 'Shift+Ctrl+Z' }, '-',
    { label: 'Cut', cmd: 'cut', key: 'Ctrl+X' }, { label: 'Copy', cmd: 'copy', key: 'Ctrl+C' }, { label: 'Copy Merged', cmd: 'copyMerged', key: 'Shift+Ctrl+C' }, { label: 'Paste', cmd: 'paste', key: 'Ctrl+V' }, { label: 'Paste in Place', cmd: 'pasteInPlace', key: 'Shift+Ctrl+V' }, { label: 'Clear', cmd: 'clear', key: 'Delete' }, '-',
    { label: 'Generative Fill…', cmd: 'generativeFill', icon: 'sparkle' }, { label: 'Generative Expand…', cmd: 'generativeExpand' }, { label: 'Content-Aware Fill…', cmd: 'contentAwareFill' }, '-',
    { label: 'Fill…', cmd: 'fill', key: 'Shift+F5' }, { label: 'Stroke…', cmd: 'stroke' }, '-',
    { label: 'Puppet Warp', cmd: 'puppetWarp' }, { label: 'Perspective Warp', cmd: 'perspectiveWarp' },
    { label: 'Free Transform', cmd: 'freeTransform', key: 'Ctrl+T' },
    { label: 'Transform', sub: [{ label: 'Rotate 180°', cmd: 'transformOp', args: ['rot180'] }, { label: 'Rotate 90° Clockwise', cmd: 'transformOp', args: ['rot90'] }, { label: 'Rotate 90° Counter Clockwise', cmd: 'transformOp', args: ['rot-90'] }, '-', { label: 'Flip Horizontal', cmd: 'transformOp', args: ['flipH'] }, { label: 'Flip Vertical', cmd: 'transformOp', args: ['flipV'] }, '-', { label: 'Warp', cmd: 'warpTransform' }] }, '-', { label: 'Define Brush Preset…', enabled: () => false }, '-',
    { label: 'Define Custom Shape…', cmd: 'defineCustomShape' }, '-',
    { label: 'Keyboard Shortcuts…', cmd: 'shortcuts', key: 'Alt+Shift+Ctrl+K' }, { label: 'Preferences…', cmd: 'preferences', key: 'Ctrl+K' }]],
  ['Image', () => [
    { label: 'Mode', sub: () => [['bitmap', 'Bitmap…'], ['grayscale', 'Grayscale'], ['indexed', 'Indexed Color…'], ['rgb', 'RGB Color'], ['cmyk', 'CMYK Color (soft proof)'], ['lab', 'Lab Color']].map(([m, n]) => ({ label: n, check: () => (D()?.mode || 'rgb') === m, cmd: 'setMode', args: [m], enabled: () => !!D() && m !== 'lab' })).concat(['-', { label: '8 Bits/Channel', check: true, cmd: 'bitDepth', args: [8] }, { label: '16 Bits/Channel', cmd: 'bitDepth', args: [16] }, { label: '32 Bits/Channel', cmd: 'bitDepth', args: [32] }]) },
    { label: 'Adjustments', sub: adjustSub }, '-',
    { label: 'Auto Tone', cmd: 'autoTone', key: 'Shift+Ctrl+L' }, { label: 'Auto Contrast', cmd: 'autoContrast', key: 'Alt+Shift+Ctrl+L' }, { label: 'Auto Color', cmd: 'autoColor', key: 'Shift+Ctrl+B' }, '-',
    { label: 'Image Size…', cmd: 'imageSize', key: 'Alt+Ctrl+I' }, { label: 'Canvas Size…', cmd: 'canvasSize', key: 'Alt+Ctrl+C' },
    { label: 'Image Rotation', sub: [{ label: '180°', cmd: 'rotateCanvas', args: ['r180'] }, { label: '90° Clockwise', cmd: 'rotateCanvas', args: ['cw'] }, { label: '90° Counter Clockwise', cmd: 'rotateCanvas', args: ['ccw'] }, '-', { label: 'Flip Canvas Horizontal', cmd: 'rotateCanvas', args: ['flipH'] }, { label: 'Flip Canvas Vertical', cmd: 'rotateCanvas', args: ['flipV'] }] },
    { label: 'Crop', cmd: 'cropToSelection' }, { label: 'Trim…', cmd: 'trim' }, '-', { label: 'Duplicate…', cmd: 'duplicateDoc' }, '-', { label: 'Remove Background', cmd: 'removeBackground', icon: 'removeBg' }]],
  ['Layer', () => [
    { label: 'New', sub: [{ label: 'Layer…', cmd: 'newLayer', key: 'Shift+Ctrl+N' }, { label: 'Artboard…', cmd: 'newArtboard' }, { label: 'Artboard from Layers…', cmd: 'artboardFromLayers' }, { label: 'Layer from Background…', cmd: 'convertBackground' }, { label: 'Group…', cmd: 'newGroup' }, { label: 'Group from Layers…', cmd: 'groupLayers', key: 'Ctrl+G' }, '-', { label: 'Layer via Copy', cmd: 'layerViaCopy', key: 'Ctrl+J' }, { label: 'Layer via Cut', cmd: 'layerViaCut', key: 'Shift+Ctrl+J' }] },
    { label: 'Duplicate Layer…', cmd: 'duplicateLayer' }, { label: 'Delete', sub: [{ label: 'Layer', cmd: 'deleteLayer' }] }, '-',
    { label: 'Layer Style', sub: [{ label: 'Blending Options…', cmd: 'layerStyle', args: ['blending'] }, '-', { label: 'Drop Shadow…', cmd: 'layerStyle', args: ['dropShadow'] }, { label: 'Inner Shadow…', cmd: 'layerStyle', args: ['innerShadow'] }, { label: 'Outer Glow…', cmd: 'layerStyle', args: ['outerGlow'] }, { label: 'Stroke…', cmd: 'layerStyle', args: ['stroke'] }, { label: 'Color Overlay…', cmd: 'layerStyle', args: ['colorOverlay'] }, { label: 'Gradient Overlay…', cmd: 'layerStyle', args: ['gradientOverlay'] }, '-', { label: 'Copy Layer Style', cmd: 'copyStyle' }, { label: 'Paste Layer Style', cmd: 'pasteStyle' }, { label: 'Clear Layer Style', cmd: 'clearStyle' }] }, '-',
    { label: 'New Fill Layer', sub: [{ label: 'Solid Color…', cmd: 'newFillLayer', args: ['solid'] }, { label: 'Gradient…', cmd: 'newFillLayer', args: ['gradient'] }] },
    { label: 'New Adjustment Layer', sub: () => ADJUSTMENT_TYPES.map(a => ({ label: a.name.replace(/…?$/, '…'), cmd: 'newAdjustmentLayer', args: [a.type] })) }, '-',
    { label: 'Layer Mask', sub: [{ label: 'Reveal All', cmd: 'addMask', args: ['reveal'] }, { label: 'Hide All', cmd: 'addMask', args: ['hide'] }, { label: 'Reveal Selection', cmd: 'addMask', args: ['revealSel'], enabled: () => hasSel() && hasLayer() }, { label: 'Hide Selection', cmd: 'addMask', args: ['hideSel'], enabled: () => hasSel() && hasLayer() }, '-', { label: 'Delete', cmd: 'deleteMask' }, { label: 'Apply', cmd: 'applyMask' }, '-', { label: 'Disable / Enable', cmd: 'toggleMask' }, { label: 'Invert', cmd: 'invertMask' }] },
    { label: 'Vector Mask', sub: [{ label: 'Reveal All', cmd: 'addVectorMask', args: ['reveal'] }, { label: 'Hide All', cmd: 'addVectorMask', args: ['hide'] }, { label: 'Current Path', cmd: 'addVectorMask', args: ['path'] }, '-', { label: 'Delete', cmd: 'deleteVectorMask' }, { label: 'Disable / Enable', cmd: 'toggleVectorMask' }, { label: 'Edit with Path Tools', cmd: 'editVectorMask' }] },
    { label: 'Create Clipping Mask', cmd: 'toggleClip', key: 'Alt+Ctrl+G' }, '-',
    { label: 'Smart Objects', sub: [{ label: 'Convert to Smart Object', cmd: 'convertToSmart' }, '-', { label: 'New Smart Object via Copy', cmd: 'newSmartViaCopy' }, { label: 'Edit Contents', cmd: 'editContents' }, { label: 'Export Contents…', cmd: 'exportContents' }, { label: 'Replace Contents…', cmd: 'replaceContents' }, { label: 'Reset Transform', cmd: 'resetTransform' }, '-', { label: 'Rasterize', cmd: 'rasterizeSmart' }] }, '-',
    { label: 'Group Layers', cmd: 'groupLayers', key: 'Ctrl+G' }, { label: 'Ungroup Layers', cmd: 'ungroup', key: 'Shift+Ctrl+G' }, '-',
    { label: 'Arrange', sub: [{ label: 'Bring to Front', cmd: 'arrange', args: ['front'], key: 'Shift+Ctrl+]' }, { label: 'Bring Forward', cmd: 'arrange', args: ['forward'], key: 'Ctrl+]' }, { label: 'Send Backward', cmd: 'arrange', args: ['backward'], key: 'Ctrl+[' }, { label: 'Send to Back', cmd: 'arrange', args: ['back'], key: 'Shift+Ctrl+[' }] },
    { label: 'Align', sub: [['left', 'Left Edges'], ['hcenter', 'Horizontal Centers'], ['right', 'Right Edges'], ['top', 'Top Edges'], ['vcenter', 'Vertical Centers'], ['bottom', 'Bottom Edges']].map(([a, n]) => ({ label: n, cmd: 'align', args: [a] })) },
    { label: 'Distribute', sub: [['top', 'Top Edges'], ['vcenter', 'Vertical Centers'], ['bottom', 'Bottom Edges'], ['left', 'Left Edges'], ['hcenter', 'Horizontal Centers'], ['right', 'Right Edges'], ['hspace', 'Horizontally'], ['vspace', 'Vertically']].map(([a, n]) => ({ label: n, cmd: 'distribute', args: [a] })) },
    { label: 'Combine Shapes', sub: [['combine', 'Unite Shapes'], ['subtract', 'Subtract Front Shape'], ['intersect', 'Unite Shapes at Overlap'], ['exclude', 'Subtract Shapes at Overlap']].map(([o, n]) => ({ label: n, cmd: 'combineShapes', args: [o] })) }, '-',
    { label: 'Rasterize', sub: [{ label: 'Layer', cmd: 'rasterize' }, { label: 'Layer Style', cmd: 'rasterizeStyle' }] }, '-',
    { label: 'Merge Down', cmd: 'mergeDown', key: 'Ctrl+E' }, { label: 'Merge Visible', cmd: 'mergeVisible', key: 'Shift+Ctrl+E' }, { label: 'Stamp Visible', cmd: 'stampVisible', key: 'Alt+Shift+Ctrl+E' }, { label: 'Flatten Image', cmd: 'flatten' }]],
  ['Type', () => [{ label: 'Rasterize Type Layer', cmd: 'rasterize', enabled: () => D()?.active?.kind === 'text' }, { label: 'Character Properties', run: () => cmd('showPanel', 'properties') }, '-', { label: 'Horizontal Type Tool', run: () => setTool('type'), key: 'T' }]],
  ['Select', () => [
    { label: 'All', cmd: 'selectAll', key: 'Ctrl+A' }, { label: 'Deselect', cmd: 'deselect', key: 'Ctrl+D' }, { label: 'Reselect', cmd: 'reselect', key: 'Shift+Ctrl+D' }, { label: 'Inverse', cmd: 'inverse', key: 'Shift+Ctrl+I' }, '-',
    { label: 'All Layers', cmd: 'selectAllLayers', key: 'Alt+Ctrl+A' }, '-',
    { label: 'Color Range…', cmd: 'colorRange' }, { label: 'Subject', cmd: 'selectSubject', icon: 'subject' }, { label: 'Sky', cmd: 'selectSky', icon: 'sky' }, '-',
    { label: 'Select and Mask…', cmd: 'selectAndMask', key: 'Alt+Ctrl+R' },
    { label: 'Modify', sub: [{ label: 'Border…', cmd: 'modifySel', args: ['border'] }, { label: 'Smooth…', cmd: 'modifySel', args: ['smooth'] }, { label: 'Expand…', cmd: 'modifySel', args: ['expand'] }, { label: 'Contract…', cmd: 'modifySel', args: ['contract'] }, { label: 'Feather…', cmd: 'modifySel', args: ['feather'], key: 'Shift+F6' }] },
    { label: 'Grow', cmd: 'grow' }, { label: 'Similar', cmd: 'similar' }, '-', { label: 'Transform Selection', cmd: 'transformSelection' }, '-',
    { label: 'Edit in Quick Mask Mode', cmd: 'quickMask', key: 'Q', check: () => !!D()?.quickMask }, { label: 'Load Selection from Layer', cmd: 'loadLayerSelection' }]],
  ['Filter', filterMenu],
  ['View', () => [
    { label: 'Zoom In', cmd: 'zoomIn', key: 'Ctrl++' }, { label: 'Zoom Out', cmd: 'zoomOut', key: 'Ctrl+-' }, { label: 'Fit on Screen', cmd: 'fitOnScreen', key: 'Ctrl+0' }, { label: 'Fill Screen', cmd: 'fillScreen' }, { label: '100%', cmd: 'zoom100', key: 'Ctrl+1' }, { label: '200%', cmd: 'zoom200' }, '-',
    { label: 'Channel', sub: [['rgb', 'RGB', 'Ctrl+2'], ['r', 'Red', 'Ctrl+3'], ['g', 'Green', 'Ctrl+4'], ['b', 'Blue', 'Ctrl+5']].map(([c, n, k]) => ({ label: n, key: k, cmd: 'channelView', args: [c], check: () => (D()?.channelView || 'rgb') === c })) }, '-',
    { label: 'Proof Colors', cmd: 'proofColors', key: 'Ctrl+Y', check: () => !!D()?.proof || D()?.mode === 'cmyk' }, { label: 'Gamut Warning', cmd: 'gamutWarning', key: 'Shift+Ctrl+Y', check: () => !!D()?.gamutWarning }, '-',
    { label: 'Extras', cmd: 'toggleExtras', key: 'Ctrl+H', check: () => app.showSelEdges }, { label: 'Rulers', cmd: 'toggleRulers', key: 'Ctrl+R', check: () => app.showRulers },
    { label: 'Show', sub: [{ label: 'Grid', cmd: 'toggleGrid', key: "Ctrl+'", check: () => app.showGrid }, { label: 'Guides', cmd: 'toggleGuides', key: 'Ctrl+;', check: () => app.showGuides }] },
    { label: 'New Guide…', cmd: 'newGuide' }, { label: 'Clear Guides', cmd: 'clearGuides' }]],
  ['Window', () => [
    ...[['actions', 'Actions', 'Alt+F9'], ['adjustments', 'Adjustments'], ['brush', 'Brush Settings', 'F5'], ['channels', 'Channels'], ['color', 'Color'], ['histogram', 'Histogram'], ['history', 'History'], ['info', 'Info', 'F8'], ['layers', 'Layers', 'F7'], ['navigator', 'Navigator'], ['paths', 'Paths'], ['properties', 'Properties'], ['shapes', 'Shapes'], ['swatches', 'Swatches']].map(([id, n, k]) => ({ label: n, key: k, cmd: 'showPanel', args: [id] })), { label: 'Timeline', cmd: 'toggleTimeline' },
    '-', { label: 'Hide Panels', cmd: 'togglePanels', key: 'Tab', check: () => app.panelsHidden },
    '-', ...app.docs.map(d => ({ label: d.name, check: () => d === app.doc, run: () => setActiveDoc(d) }))]],
  ['Help', () => [{ label: 'About Strata', cmd: 'about' }, { label: 'Check for Updates…', run: async () => { const st = await window.host.updates.status(); if (st.state === 'unavailable') { preferencesDialog(); return; } toast('Checking for updates…', '', 1500); const r = await window.host.updates.check(); const { updateStatusText } = await import('../ui/dialogs/preferences.js'); toast(updateStatusText({ ...r, current: st.current }), r.state === 'error' ? 'err' : 'ok', 5000); } }, '-', { label: 'Open Log File', run: () => window.host.openLog() }, { label: 'Restart in Safe Mode (no GPU)', run: async () => { await window.host.setSafeMode(true); window.host.relaunch(); } }, { label: 'Restart with GPU (leave Safe Mode)', run: async () => { await window.host.setSafeMode(false); window.host.relaunch(); } }, { label: 'Keyboard Shortcuts…', cmd: 'shortcuts' }, '-', { label: 'Toggle Developer Tools', cmd: 'devtools', key: 'F12' }]],
];

// ---------- shortcuts ----------
export const SHORTCUTS = {
  'ctrl+n': 'newDoc', 'ctrl+o': 'open', 'ctrl+w': 'close', 'ctrl+alt+w': 'closeAll', 'ctrl+s': 'save', 'ctrl+shift+s': 'saveAs', 'ctrl+alt+shift+w': 'exportAs', 'ctrl+q': 'exit', 'f12': 'revert',
  'ctrl+z': 'undo', 'ctrl+shift+z': 'redo', 'ctrl+y': 'proofColors', 'ctrl+shift+y': 'gamutWarning', 'alt+f9': ['showPanel', 'actions'], 'ctrl+shift+a': 'cameraRaw', 'ctrl+alt+z': 'undo',
  'ctrl+x': 'cut', 'ctrl+c': 'copy', 'ctrl+shift+c': 'copyMerged', 'ctrl+v': 'paste', 'ctrl+shift+v': 'pasteInPlace', 'delete': 'clear', 'backspace': 'clear',
  'shift+f5': 'fill', 'shift+backspace': 'fill', 'alt+backspace': 'fillFg', 'ctrl+backspace': 'fillBg', 'alt+delete': 'fillFg', 'ctrl+delete': 'fillBg',
  'ctrl+t': 'freeTransform', 'ctrl+k': 'preferences', 'ctrl+alt+shift+k': 'shortcuts', 'ctrl+f': 'searchCommands',
  'ctrl+l': ['adjustment', 'levels'], 'ctrl+m': ['adjustment', 'curves'], 'ctrl+u': ['adjustment', 'hueSaturation'], 'ctrl+b': ['adjustment', 'colorBalance'], 'ctrl+alt+shift+b': ['adjustment', 'blackWhite'], 'ctrl+i': ['adjustment', 'invert'], 'ctrl+shift+u': 'desaturate',
  'ctrl+shift+l': 'autoTone', 'ctrl+alt+shift+l': 'autoContrast', 'ctrl+shift+b': 'autoColor', 'ctrl+alt+i': 'imageSize', 'ctrl+alt+c': 'canvasSize',
  'ctrl+shift+n': 'newLayer', 'ctrl+alt+shift+n': 'newLayer', 'ctrl+j': 'layerViaCopy', 'ctrl+shift+j': 'layerViaCut', 'ctrl+g': 'groupLayers', 'ctrl+shift+g': 'ungroup', 'ctrl+alt+g': 'toggleClip',
  'ctrl+e': 'mergeDown', 'ctrl+shift+e': 'mergeVisible', 'ctrl+alt+shift+e': 'stampVisible', 'ctrl+]': ['arrange', 'forward'], 'ctrl+[': ['arrange', 'backward'], 'ctrl+shift+]': ['arrange', 'front'], 'ctrl+shift+[': ['arrange', 'back'],
  'alt+[': ['selectLayerRel', -1], 'alt+]': ['selectLayerRel', 1],
  'ctrl+a': 'selectAll', 'ctrl+d': 'deselect', 'ctrl+shift+d': 'reselect', 'ctrl+shift+i': 'inverse', 'ctrl+alt+a': 'selectAllLayers', 'shift+f6': ['modifySel', 'feather'], 'ctrl+alt+r': 'selectAndMask',
  'ctrl+alt+f': 'lastFilter', 'ctrl+shift+x': 'liquify',
  'ctrl+=': 'zoomIn', 'ctrl++': 'zoomIn', 'ctrl+-': 'zoomOut', 'ctrl+0': 'fitOnScreen', 'ctrl+1': 'zoom100', 'ctrl+alt+0': 'zoom100',
  'ctrl+r': 'toggleRulers', "ctrl+'": 'toggleGrid', 'ctrl+;': 'toggleGuides', 'ctrl+h': 'toggleExtras',
  'ctrl+2': ['channelView', 'rgb'], 'ctrl+3': ['channelView', 'r'], 'ctrl+4': ['channelView', 'g'], 'ctrl+5': ['channelView', 'b'],
  'tab': 'togglePanels', 'f7': ['showPanel', 'layers'], 'f8': ['showPanel', 'info'], 'f5': ['showPanel', 'brush'], 'x': 'swapColors', 'd': 'defaultColors', 'q': 'quickMask', 'f': 'togglePanels', 'f1': 'shortcuts',
};
export const SHORTCUT_HELP = [
  ['V', 'Move'], ['M', 'Marquee'], ['L', 'Lasso'], ['W', 'Object / Quick Selection / Magic Wand'], ['C', 'Crop'], ['I', 'Eyedropper'], ['J', 'Healing / Remove'], ['B', 'Brush / Pencil'], ['S', 'Clone Stamp'], ['Y', 'History Brush'], ['E', 'Eraser'], ['G', 'Gradient / Paint Bucket'], ['O', 'Dodge / Burn / Sponge'], ['T', 'Type'], ['U', 'Shapes'], ['H', 'Hand'], ['Z', 'Zoom'], ['Shift + tool key', 'Cycle tools in a group'],
  ['Space (hold)', 'Hand tool'], ['[ / ]', 'Brush size'], ['Shift+[ / ]', 'Brush hardness'], ['0–9', 'Tool opacity'], ['Alt (painting)', 'Eyedropper'], ['Alt+click (clone/heal)', 'Set source'], ['X / D', 'Swap / default colors'], ['Q', 'Quick Mask'], ['Tab', 'Hide panels'],
  ...Object.entries(SHORTCUTS).filter(([k, v]) => k.includes('ctrl')).map(([k, v]) => [k.replace(/\b\w/g, c => c.toUpperCase()), Array.isArray(v) ? `${v[0]} ${v[1]}` : v]),
];

// command search
export function allCommandEntries() {
  const out = [];
  const walk = (items, path) => { for (const it of (typeof items === 'function' ? items() : items)) { if (!it || it === '-' || it.header) continue; if (it.sub) walk(it.sub, [...path, it.label]); else out.push({ label: it.label, path: path.join(' › '), it }); } };
  for (const [name, fn] of MENUS) walk(fn, [name]);
  return out;
}
