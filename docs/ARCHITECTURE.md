# Strata: architecture and module map

_Last updated 2026-12-12, against `main` at v0.3.0 plus F0.2 (test and CI harness), F0.3 (big files split), P4.5 (generative backend capabilities) P1.2 (selection and retouch tools) and P4.6 (Prompt to Edit)._

## Shape of the app

```
Electron main process            Renderer (one window, ES modules, no bundler)
┌──────────────────────┐         ┌───────────────────────────────────────────────┐
│ main.js              │  IPC    │ app.js  (entry: shell, menus, shortcuts)      │
│  window, app://      │◄───────►│ state.js (app singleton + command registry)   │
│  files, settings,    │ preload │ commands/ ── doc/ ── tools/ ── ui/ ── view/    │
│  logging, safe mode, │  .js    │        │                                       │
│  aibackends.js       │         │        ▼                                       │
│ updater.js           │         │ engine/ (pure math)  ◄── Web Workers           │
└──────────────────────┘         │ ai/ (Transformers.js, ONNX Runtime Web)       │
                                 └───────────────────────────────────────────────┘
```

- **No build step for app code.** `src/index.html` loads `js/app.js` as a module. Third-party browser runtimes are copied from `node_modules` into `src/vendor/` by `scripts/vendor.cjs` (run automatically by `npm start` and `npm run dist`). `src/vendor/` is git-ignored.
- **Renderer is sandboxed from Node.** Everything it needs from the system goes through `window.host`, defined in `preload.js`.
- **Pixels live in 2D canvases.** Each layer owns a canvas with an offset. The compositor draws with Canvas 2D and falls back to per-pixel JavaScript for blend modes Canvas lacks. This is the reason for the 8-bit limit.
- **Engine code is pure.** Everything in `src/js/engine/` and the processing half of `src/js/ai/neural.js` has no DOM access, works on `{ data: Uint8ClampedArray (RGBA, non-premultiplied), width, height }`, and runs in Node (for tests) and in module Web Workers.

## Core concepts

| Concept | Where | Notes |
| --- | --- | --- |
| App state | `state.js` | `app` is an `Emitter` singleton holding open docs, active doc, colours, active tool, per-tool options, settings, clipboard. |
| Commands | `state.js`, `commands/` | Every action is a named command registered with `defineCommands({ name: { run, enabled? } })` and invoked with `cmd('name', ...args)`. Menus, shortcuts, command search and Actions all go through commands. |
| Menus and shortcuts | `commands/menus.js` | `MENUS` (menu bar tree) and `SHORTCUTS` are exported data. About 200 commands exist. |
| Document | `doc/document.js` | `Document` (an `Emitter`) holds the layer tree, selection, guides, history. `doc.commit(name, icon)` records an undo state. `doc.invalidate()` requests a re-render. |
| Layer | `doc/document.js` | `Layer(kind)` where kind is `pixel`, `text`, `shape`, `fill`, `adjustment`, `group` or `smart`. Fields include `canvas`, `x`/`y`, `mask`, `vmask`, `effects`, `tx`, `smart`, `smartFilters`, `artboard`, `generative`. |
| Selection | `doc/selection.js` | A document-sized canvas: white RGB, alpha is the selection amount. |
| Paths | `doc/paths.js` | Subpaths of anchors with absolute in/out handles. |
| History | `doc/document.js` | Snapshot based. Layer bitmaps are shared between snapshots through a bitmap cache and garbage collected. |
| Tools | `tools/base.js` | `registerTool({ id, label, icon, key, group, defaults, down, move, up, ... })`. Paint tools get a `Surface` from `resolveTarget` that handles masks, locks and selection clipping. |
| UI widgets | `ui/common.js` | `modal`, `toast`, `withBusy`, `sliderRow`, `selectEl`, `checkEl`, `colorEl`, `numField`, `showMenu`, `confirmBox`, `promptBox`. |
| Viewport | `view/viewport.js` | Zoom, pan, rulers, overlay canvas (marching ants, guides, tool overlays). |

## Module map

### Root

| File | Role |
| --- | --- |
| `main.js` | Electron main process. Single-instance lock, window creation (shown immediately), `app://` protocol serving `src/`, file dialogs and file read/write, font listing, recent files, settings with encrypted secrets, log file, Safe Mode flag and GPU-crash relaunch, and the `ai:backends`, `ai:check` and `ai:generate` handlers that hand generative requests to `aibackends.js`. |
| `aibackends.js` | Generative backends, run in the main process to avoid CORS and keep keys out of the renderer. `BACKENDS` declares each backend's label, kinds (`image`, `text`) and capabilities (`fill`, `edit`, `img2img`, `upscale` with its scales, `references` with a maximum, `text`). `checkRequest(op, provider, refCount)` refuses what a backend cannot do with a message naming the backends that can; `runRequest(req, settings)` sends the request. Backends: local Stable Diffusion (AUTOMATIC1111/Forge API), Stability AI, OpenAI, Google Gemini, Anthropic Claude, and a local OpenAI-compatible LLM server (Ollama, LM Studio). No Electron imports, so it is tested in Node with a stub `fetch`. |
| `preload.js` | Defines `window.host`, the only bridge from renderer to main. Generative calls: `host.generate(req)`, `host.aiBackends()`, `host.aiCheck(op, provider, refCount)`. |
| `updater.js` | Auto-update from private GitHub Releases. Token stored with `safeStorage`, passed to `electron-updater` in memory. Checks 15 s after launch and every 6 hours. Disabled in dev and portable copies. |
| `package.json` | Scripts and the `electron-builder` config (NSIS, file associations, GitHub publish). |
| `scripts/vendor.cjs` | Copies `ag-psd`, Transformers.js, ONNX Runtime Web and `gifenc` into `src/vendor/`. |
| `scripts/winexe.cjs` | Embeds icon and version info into a portable `Strata.exe` without Wine. Only for portable builds made off Windows. |
| `.github/workflows/release.yml` | Builds and publishes the installer. See "Build and release". |

### `src/`

| File | Role |
| --- | --- |
| `index.html` | Static shell: title bar, options bar, toolbar, document area, panels, modal and toast roots. |
| `css/app.css`, `cameraraw.css`, `warps.css`, `neural.css` | Styles for the shell and the three full-screen workspaces. |
| `js/app.js` | Renderer entry. Builds the menu bar, tabs, start screen, command search, task bar; wires shortcuts, drag and drop, close confirmation. |
| `js/state.js` | `app`, `cmd`, `defineCommands`, `setActiveDoc`. |
| `js/util.js` | DOM helper `el`, canvas helpers, colour conversions, `Emitter`, `debounce`, `uid`. |
| `js/icons.js` | Original 24×24 line icons as SVG strings. |

### `src/js/commands/`: every command, the menu bar and shortcuts

Each file registers the commands for one area with `defineCommands`. `index.js` imports them all in a fixed order and re-exports what `app.js` needs.

| File | Role |
| --- | --- |
| `index.js` | Loads every command module and re-exports `MENUS`, `SHORTCUTS`, `allCommandEntries`, `addDoc`, `openPaths`, `placeCanvas`. |
| `shared.js` | Helpers used by more than one area: `D`/`hasDoc`/`hasLayer`/`hasSel`, document management (`addDoc`, `closeDoc`, `openPaths`, `saveDoc`), `record`, pixel helpers (`imgOf`, `canvasOfImg`, `blendWithSelection`, `cloneLayer`, `mergeInto`, `boundsOf`), `runFilter`, `runAdjustment`, Smart Filters (`smartFilterAdd`, `smartFilterEdit`), `numPrompt`, `smartFromCanvas`, `placeCanvas`, `handleGenErr`. |
| `file.js` | File menu: new, open, close, save, revert, export, Place Embedded, exit. |
| `edit.js` | Edit menu: undo/redo, clipboard, Clear, Fill, Stroke, Content-Aware Fill (workspace, or a direct fill when given a settings object), Content-Aware Scale, Generative Fill and Expand, Prompt to Edit and Dynamic Layer (registered here, bodies in `ui/promptedit.js`), transforms, Preferences, Keyboard Shortcuts. |
| `image.js` | Image menu: adjustments, auto corrections, Image Size, Canvas Size, rotation, Crop, Trim, Duplicate, Remove Background. |
| `layer.js` | Layer menu: new, duplicate, delete, fill and adjustment layers, masks, vector masks, clipping, groups, arrange, align, rasterize, merge, layer styles. |
| `select.js` | Select menu: All, Deselect, Inverse, Color Range, Subject, Sky, Select and Mask, Modify, Grow, Similar, Quick Mask. |
| `filter.js` | Filter menu: run a filter, Last Filter, Liquify. |
| `view.js` | View menu: zoom, channel view, Proof Colors, Gamut Warning, extras, rulers, grid, guides. |
| `window.js` | Window and Help: panels, tool and colour commands, history snapshots, About. |
| `menus.js` | `MENUS` (menu bar tree), `SHORTCUTS`, the Keyboard Shortcuts help list and `allCommandEntries` for command search. Data only. |
| `paths.js` | Fill and stroke path, path to selection, selection to path, path records. |
| `smart.js` | Smart Objects: convert, edit contents, replace and export contents, Smart Filter blending. |
| `artboard.js` | Artboards and export of artboards to files. |
| `mode.js` | Image modes (Grayscale, Indexed, Bitmap, CMYK proof, Lab), Proof Colors and Gamut Warning post-processing (`postProcessComposite`). |
| `actions.js` | Actions: recordable command list, recording wrapper, default action set, playback, batch. Imports the modules above so it wraps their commands after they exist. |
| `timeline.js` | Frame animation: frames, tweening, GIF and video export. |
| `workspaces.js` | Opens the Camera Raw, Puppet/Perspective/Warp and Neural Filters workspaces and applies their results. |

### `src/js/doc/`: document model

| File | Role |
| --- | --- |
| `document.js` | `Layer`, `Document`, compositing (`render`, `renderList`, `drawBlended`), layer effects rendering, text and shape rasterisation (`refreshVector`), history, canvas resize and transform. |
| `blend.js` | Blend mode table, Canvas composite mapping, per-pixel fallbacks, PSD blend name mapping. |
| `selection.js` | Selection construction and maths: shapes, combine, feather, grow, border, smooth, magic wand, colour range, marching-ants path. |
| `paths.js` | Path model, Bézier geometry, hit testing, curve fitting, selection to path, PSD path conversion. |
| `gradient.js` | Gradient presets, LUTs and rendering shared by the tool, fill layers and Gradient Map. |
| `io.js` | Open and save: PSD through `ag-psd`, raster formats, export. |

### `src/js/engine/`: pure maths (Node and worker safe)

| File | Role |
| --- | --- |
| `adjust.js` | The 15 adjustments, LUT builders, histogram, auto tone/contrast/colour, equalize, desaturate. |
| `filters.js` | `FILTERS` registry (each entry: `name`, `category`, `params`, `run`), `FILTER_CATEGORIES`, blur primitives. |
| `inpaint.js` | Content-aware fill (PatchMatch), healing, spot healing, source-offset search. Also `patchHeal` (Patch tool, Normal), `contentAwarePatch` (Patch tool, Content-Aware, and Content-Aware Move) and `contentAwareFill` (the workspace's fill: sampling mask, colour adaptation levels, rotation/scale/mirror adaptation by laying transformed copies of the sampling area beside the image). |
| `livewire.js` | Edge map, edge snapping and shortest-path tracing for the Magnetic Lasso. |
| `retarget.js` | Seam carving with forward energy, protection masks and skin-tone protection for Content-Aware Scale; bilinear `resample`. |
| `painttools.js` | Colour matching (Sampling, Limits, Tolerance, Protect Foreground Color), Background Eraser with colour decontamination, Color Replacement blend modes, Art History Brush stroke generation and styles, and the original procedural Pattern Stamp presets (`PATTERN_PRESETS`, until P1.6 adds a pattern registry). |
| `inpaint.worker.js`, `client.js` | Worker wrapper and the promise client `retouch(op, args)` with main-thread fallback. Ops: `inpaint`, `spotHeal`, `heal`, `findSourceOffset`, `patchHeal`, `contentAwarePatch`, `contentAwareFill`, `contentAwareScale`. |
| `raw.js` | Camera Raw pipeline: white balance, tone, curve, detail, colour mixer, grading, optics, geometry, effects, presets, auto. |
| `raw.worker.js` | Worker holding full, preview and draft images for the Camera Raw dialog. |
| `warp.js` | Triangle rasteriser, puppet mesh and ARAP solver, homographies for Perspective Warp, Bézier warp nets and presets. |

### `src/js/tools/`

| File | Role |
| --- | --- |
| `base.js` | Tool registry, `Surface`, paint target resolution, lock checks, rasterise prompts. |
| `paint.js` | Brush engine (tips, dynamics, pressure) and Brush, Pencil, Color Replacement, Eraser, Background Eraser, Magic Eraser, Clone Stamp, Pattern Stamp, History Brush, Art History Brush, Healing, Spot Healing, Patch, Content-Aware Move, Remove, Red Eye, Blur, Sharpen, Smudge, Dodge, Burn, Sponge. Patch and Content-Aware Move share `moveSelectionTool` (draw a selection, drag it, run a worker op on a crop). |
| `select.js` | Marquees, Lasso, Polygonal Lasso, Magnetic Lasso (edge maps computed per window around the pointer, so memory does not grow with the document), Magic Wand, Quick Selection, Object Selection. |
| `pen.js` | Pen, Freeform Pen, anchor tools, Path Selection, Direct Selection, path overlay drawing. |
| `transform.js` | Free Transform, Transform Selection, instant flips and rotations. |
| `misc.js` | Move, Crop, Eyedropper, Hand, Zoom, Gradient, Paint Bucket, Type, shape tools; font loading. |
| `artboard.js` | Artboard tool. |

### `src/js/ui/`

| File | Role |
| --- | --- |
| `common.js` | Shared widgets (see "Core concepts"). |
| `toolbar.js` | Toolbar with tool groups and flyouts. |
| `optionsbar.js` | Context-sensitive options bar for every tool. |
| `panels/index.js` | Panel dock: tabbed panel groups, panel width resizing, `initPanels`. |
| `panels/<name>.js` | One file per panel: `color`, `swatches`, `navigator`, `info`, `histogram`, `properties`, `adjustments`, `brushsettings`, `layers`, `channels`, `paths`, `history`, `actions`. Each exports a `<name>Panel(body)` mount function. `layers.js` also exports `layerContextMenu` and `adjMenuItems`; `adjustments.js` exports `ADJ_ICON`. |
| `adjui.js` | Editors for each adjustment (Properties panel and destructive dialogs). |
| `dialogs/<name>.js` | One file per dialog: `newdoc`, `imagesize`, `canvassize`, `filter` (generic filter dialog with live preview), `adjustment` (destructive adjustment dialog), `colorpicker`, `layerstyle`, `liquify`, `preferences` (also `updateStatusText`), `export`, `shortcuts`, `contentawarescale`. |
| `cameraraw.js` | Camera Raw workspace. |
| `contentaware.js` | Content-Aware Fill workspace: sampling view with the Sampling Brush and Lasso, live preview, settings, Output To. Exports `contentAwareFillWorkspace`, `autoSamplingMask`, `CAF_DEFAULTS`. |
| `warps.js` | Puppet Warp, Perspective Warp and Warp on-canvas workspaces. |
| `neural.js` | Neural Filters workspace. |
| `promptedit.js` | Prompt to Edit on the task bar (instruction, model picker of the backends that can edit, Markup buttons), the Markup Brush and Markup Note tools (temporary tools with no toolbar slot; strokes and notes live in `app.promptEdit.markup`, drawn on the overlay, never on a layer), the Dynamic Layer controls for the task bar and the Properties panel, and the bodies of the Prompt to Edit commands. The task bar re-renders on `app.emit('taskbar')`. |
| `timeline.js` | Timeline strip. |

### `src/js/ai/`

| File | Role |
| --- | --- |
| `ai.js` | Gathers the AI features below on `app.ai` for tools and commands. Import this one file to load them. |
| `runtime.js` | Shared on-device helpers: Transformers.js and ONNX Runtime Web loading, WebGPU or WASM choice, download progress, the model cache (`fetchCached`), friendly download errors. |
| `select.js` | Select Subject and Remove Background (`briaai/RMBG-1.4` or MODNet), Select Sky (SegFormer ADE). |
| `remove.js` | Remove tool and empty-prompt Generative Fill: LaMa ONNX with Content-Aware Fill as fallback. |
| `generate.js` | Everything that calls a generative backend: `generativeFill` (Generative Fill and Expand), and the shared calls later features use: `editImage` (edit by instruction, with reference images), `imageToImage` (with a strength), `upscaleImage`, `textRequest` (LLM, optionally with images). Also `backendInfo`, `backendsThatCan` and `checkCapability`. A call the chosen backend cannot do throws an error with `needsProvider` set before any image is sent; `handleGenErr` in `commands/shared.js` turns that into a dialog with Open Preferences. |
| `promptedit.js` | Prompt to Edit, Dynamic Layer and Markup. Pure half (tested in Node): `blendFrames` (premultiplied mix between the frames of a Dynamic Layer), `intensityPrompt`, `markupPrompt`, `markupHasContent`, `promptLayerName`. Renderer half: `runPromptEdit` (sends the visible image, or the marked-up image plus the clean one as a reference, through `app.ai.editImage`), `moreVariations`, `buildDynamicFrames` (in-between states at 25, 50 and 75%, falling back to a plain blend when the backend fails) and `dynamicCanvas`. A Prompt to Edit layer is a pixel layer whose `generative` is `{ mode: 'edit', prompt, sent, provider, source, input, references, markupInfo, variants, index, dynamic: { amount, frames, generated } }`. That object is replaced, never changed in place, so history snapshots (which share it) keep their own state. |
| `neural.js` | Neural Filters engine: model registry (`NEURAL_MODELS`: Swin2SR ×2/×4, Swin2SR JPEG, Depth Anything v2), pure post-processing for every filter, filter stack runner. |

### `test/`

| Path | Role |
| --- | --- |
| `test/run-engine.mjs` | `npm test`. Runs every `test/engine/*.test.mjs` in its own Node process and fails if any file fails. Arguments filter by file name. |
| `test/engine/*.test.mjs` | Node tests for `adjust`, `filters`, `inpaint`, `neural`, `raw`, `warp`, `promptedit` (Dynamic Layer blending and Markup prompts), `aibackends` (capability checks and each backend's request shape, with a stub `fetch`), and `p12tools` (livewire, retarget, painttools and the P1.2 inpaint functions). Each file exits non-zero on a failed check. 1,535 checks, all passing at v0.3.0. |
| `test/e2e/run.cjs` | `npm run test:e2e`. Runs each flow in `FLOWS` through `smoke.cjs`, one fresh app per flow, and fails if any flow fails. Arguments filter by flow name. On Linux without a display it re-runs itself under `xvfb-run -a`. |
| `test/e2e/smoke.cjs` | Playwright launcher for Electron. Starts the app from source with a temporary `--user-data-dir`, blocks model hosts unless `STRATA_E2E_NETWORK=1`, runs one flow file, and exits non-zero on a thrown error, a failed check, an uncaught page error, or a console error other than expected offline noise. |
| `test/e2e/lib.cjs` | Shared settings (`OUT`, `NETWORK`, `FIXTURES`, the offline-noise pattern) and `checker(errs, tag)`, the assertion helper flows use. |
| `test/e2e/flow1.cjs` … `flow10.cjs`, `cameraraw.cjs`, `neural.cjs`, `warps.cjs`, `genbackends.cjs`, `retouchtools.cjs`, `promptedit.cjs` | Feature flows driven with real mouse and keyboard events and `win.evaluate`, each with checks. |
| `test/e2e/pk.cjs` | Start check for a packaged build. Run by hand: `node test/e2e/pk.cjs [path-to-exe]`. Not part of `test:e2e`. |
| `test/fixtures/images/` | Public-domain and CC0 sample photos from scikit-image used by the Neural Filters flow. Licences in its README. |
| `.github/workflows/ci.yml` | Runs `npm test` and `npm run test:e2e` on Ubuntu (under xvfb) and Windows for every pull request into `main` and every push to `main`. Uploads screenshots when a run fails. |

## How to add things

**A command.** Add it to the `defineCommands({...})` block in the `commands/` file for its menu (put a helper used by more than one area in `commands/shared.js`), add a `MENUS` entry in the same position Photoshop uses, and a `SHORTCUTS` entry if Photoshop has one (both in `commands/menus.js`). A new command module must be imported in `commands/index.js`; if Actions should record it automatically, add its name to `RECORDABLE` in `commands/actions.js` and make sure `actions.js` imports the module. End a state-changing command with `doc.commit('Photoshop's history name', icon)`.

**A filter.** Add an entry to `FILTERS` in `engine/filters.js` with `name`, `category`, `params` and a pure `run(img, params, env)` that returns a new image. The generic filter dialog, live preview, Smart Filter support, Actions recording and the Filter menu pick it up from the registry. Add a Node test.

**An adjustment.** Add to `ADJUSTMENT_TYPES`, `defaultParams` and `applyAdjustment` in `engine/adjust.js`, an editor in `ui/adjui.js`, and PSD mapping in `doc/io.js`.

**A tool.** `registerTool({...})` in the matching `tools/` file, an icon in `icons.js`, a toolbar group entry in `ui/toolbar.js`, and options in `ui/optionsbar.js`. Paint-like tools must go through `resolveTarget` and `Surface` so masks, locks and selections are honoured.

**A layer property.** Add the field to `Layer`, include it in `snapLayer`/`restoreLayer` (history), `layerSig` (render cache), `cloneLayer` in `commands/shared.js`, and PSD read/write in `doc/io.js`. Missing any one of these produces undo or save bugs.

**A panel.** Create `ui/panels/<name>.js` exporting `<name>Panel(body)`, mount it in a group in `initPanels` (`ui/panels/index.js`), and add it to the Window menu in `commands/menus.js`.

**A dialog.** Create `ui/dialogs/<name>.js` exporting an async function that resolves to the chosen values (or `null` on Cancel), built with `modal` and the widgets from `ui/common.js`.

**A heavy computation.** Put the maths in `engine/` as a pure function, call it through a worker, and show progress with `withBusy`.

**A test.** An engine change gets checks in the matching `test/engine/*.test.mjs` (or a new `<module>.test.mjs`, which `npm test` picks up by itself). A user-facing feature gets an Electron flow: a new `test/e2e/<name>.cjs` exporting `async (win, OUT, errs) => {}` that uses `checker(errs, '<name>')` from `lib.cjs`, added to `FLOWS` in `test/e2e/run.cjs`. Flows must pass offline: model downloads are blocked by default, so test AI features through their graceful failure or a stand-in model.

**A generative feature.** Call `editImage`, `imageToImage`, `upscaleImage` or `textRequest` from `ai/generate.js` (or `app.ai`) and pass errors to `handleGenErr`. To show which backends a dialog's feature works with, use `backendsThatCan(op)`. A new operation or backend goes in `aibackends.js`: declare it in `BACKENDS[id].caps`, add its label to `OPS`, implement it in `IMPL[id]`, add any key to `SECRET_KEYS` and a field in Preferences, and add request-shape checks to `test/engine/aibackends.test.mjs`.

**A dependency.** Add to `devDependencies`, copy its browser build in `scripts/vendor.cjs`, load it from `src/vendor/`. Only `electron-updater` is a runtime `dependency`.

**A system capability.** Add an `ipcMain.handle` in `main.js` and expose it in `preload.js`. Never enable Node integration in the renderer.

## Build and release

| Task | Command |
| --- | --- |
| Run from source | `npm install`, then `npm start` |
| Engine tests | `npm test` (one file: `npm test -- warp`) |
| End-to-end flows | `npm run test:e2e` (some: `npm run test:e2e -- flow1 warps`). Screenshots go to `STRATA_E2E_OUT`, default `<tmp>/strata-e2e`. |
| One flow by hand (Linux) | `xvfb-run -a node test/e2e/smoke.cjs test/e2e/flow1.cjs` |
| Local installer (Windows only) | `npm run dist` |
| Portable folder | `npm run dist:dir`, then `node scripts/winexe.cjs` |

**Release pipeline.** Pushing to the `release` branch (or running the workflow by hand) starts `.github/workflows/release.yml` on a Windows runner. It reads the version from `package.json`, creates tag `v<version>` and a draft release, runs `electron-builder --win nsis --publish always`, attaches a source zip, checks that `latest.yml`, the Setup `.exe` and its blockmap are present, then publishes the release as latest. Installed copies pick it up within 6 hours or through Help › Check for Updates.

So a release is: bump `version` in `package.json` on `main`, then fast-forward `release` to `main`. If the version is not bumped the workflow overwrites the existing release of that version, so always bump.

## Known architectural limits

- **8-bit Canvas 2D pipeline.** True 16/32-bit, real CMYK/Lab and ICC colour management need layer storage in typed arrays and a GPU compositor. This is Phase 2 of the roadmap and affects `doc/document.js`, `doc/blend.js`, every tool's `Surface`, and I/O.
- **Whole-layer snapshots.** History stores whole layer canvases. Large documents will need tiled storage.
- **Main-thread filters.** Most filters run on the main thread; only inpainting and Camera Raw use workers.
- **Dense files.** Several files pack many statements per line. New code should be formatted normally; do not reformat old code outside a dedicated refactor item.
