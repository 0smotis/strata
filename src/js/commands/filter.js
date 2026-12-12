// Filter menu commands.
import { D, hasLayer, activePixelTarget, blendWithSelection, canvasOfImg, runFilter } from './shared.js';
import { app, defineCommands } from '../state.js';
import { Surface } from '../tools/base.js';
import { liquifyDialog } from '../ui/dialogs/liquify.js';

defineCommands({
  // Filter
  filter: { enabled: hasLayer, run: (key) => runFilter(key) },
  lastFilter: { enabled: () => !!app.lastFilter && hasLayer(), run: () => runFilter(app.lastFilter.key, app.lastFilter.params, { dialog: false }) },
  liquify: { enabled: hasLayer, run: async () => {
    const d = D(); const t = await activePixelTarget('liquify', { allowMask: false }); if (!t) return;
    const surf = new Surface(d, t);
    const res = await liquifyDialog(surf.orig);
    if (!res) { surf.cancel(); return; }
    blendWithSelection(d, surf, canvasOfImg(res));
    surf.commit('Liquify', 'liquify');
  } },

});
