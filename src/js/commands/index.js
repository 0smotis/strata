// Registers every command and re-exports what the app shell needs.
// Import order matches the order commands were registered before the split:
// actions.js wraps the recordable commands, so it must load after the modules that define them.
import './file.js';
import './edit.js';
import './image.js';
import './layer.js';
import './select.js';
import './filter.js';
import './view.js';
import './window.js';
import './paths.js';
import './smart.js';
import './artboard.js';
import './mode.js';
import './actions.js';
import './timeline.js';
import './timelapse.js';
import './workspaces.js';

export { MENUS, SHORTCUTS, allCommandEntries } from './menus.js';
export { addDoc, openPaths, placeCanvas } from './shared.js';
