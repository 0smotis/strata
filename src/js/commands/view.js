// View menu commands: zoom, channels, proofing, extras, rulers, grid and guides.
import { D, hasDoc } from './shared.js';
import { app, defineCommands } from '../state.js';
import { promptBox } from '../ui/common.js';
import { initQuickCompare, toggleQuickCompare, setQuickCompareMode, isQuickCompare } from '../ui/quickcompare.js';
import { fitOnScreen, setZoom, zoomStep, requestDraw, fitFill } from '../view/viewport.js';

defineCommands({
  // View
  zoomIn: { enabled: hasDoc, run: () => zoomStep(1) },
  zoomOut: { enabled: hasDoc, run: () => zoomStep(-1) },
  fitOnScreen: { enabled: hasDoc, run: () => fitOnScreen() },
  fillScreen: { enabled: hasDoc, run: () => fitFill() },
  zoom100: { enabled: hasDoc, run: () => setZoom(1) },
  zoom200: { enabled: hasDoc, run: () => setZoom(2) },
  toggleRulers: { run: () => { app.showRulers = !app.showRulers; requestDraw(); } },
  toggleGrid: { run: () => { app.showGrid = !app.showGrid; requestDraw(); } },
  toggleGuides: { run: () => { app.showGuides = !app.showGuides; requestDraw(); } },
  toggleExtras: { run: () => { app.showSelEdges = !app.showSelEdges; requestDraw(); } },
  clearGuides: { enabled: () => D()?.guides.length > 0, run: () => { D().guides = []; requestDraw(); } },
  newGuide: { enabled: hasDoc, run: async () => { const v = await promptBox('Position (px), prefix with H for horizontal (e.g. H 200):', '100', 'New Guide'); if (!v) return; const h = /^h/i.test(v.trim()); const n = parseFloat(v.replace(/^[hv]\s*/i, '')); if (!isNaN(n)) { D().guides.push({ axis: h ? 'y' : 'x', pos: n }); requestDraw(); } } },
  // Quick Compare: a view of the document as opened beside the current edit. Changes nothing.
  quickCompare: { enabled: () => hasDoc() && !app.transform, run: () => { initQuickCompare(); toggleQuickCompare(); } },
  quickCompareMode: { enabled: () => hasDoc() && !app.transform, run: (mode) => { initQuickCompare(); setQuickCompareMode(mode); } },
  channelView: { enabled: hasDoc, run: (ch) => { D().channelView = ch; D().invalidate(); requestDraw(); } },

});
