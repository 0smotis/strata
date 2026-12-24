# Strata: roadmap toward Photoshop parity

_Drafted 2026-12-11 against v0.3.0. Status: **approved by Noah on 2026-12-11** (features first)._

_Amended 2026-12-12: added the features from the newest Photoshop releases (2026 updates up to Photoshop 2027, version 28.0, and the 28.1 beta), at Noah's request. They are items P1.12 to P1.21 and P4.5 to P4.15, plus additions to P1.4 and P4.3. See "Newest Photoshop features" below for the map._

_Amended 2026-12-24: added the bugs found by the full bug check of `main` (commit `f6b3bd6`, Linux only) as items F0.6 to F0.11. Report: [Strata full bug check, 24 December 2026](https://claude.ai/artifact/X7Cnspmbe2HoCzdF5poeZc)._

## How to use this roadmap

- Each row is one **work item**, sized for one thread and one pull request (large items say so and may take a few PRs).
- **Modules** lists the files the item is expected to touch. If two open items list the same file, they should not run at the same time unless the file has been split (see F0.3).
- **Depends on** lists items that must be merged first.
- **Status** is one of `todo`, `in progress (thread link)`, `done (PR link)`. The thread that takes an item updates its row in its first commit and again when it merges.
- Paths are relative to `src/js/` unless they start with another folder.
- Items within a phase can run in any order that respects dependencies. Phases overlap: Phase 2's design item should start early, because it decides interfaces that Phase 1 code should follow.

## Recommended order

1. All of Phase 0.
2. P2.1 (pipeline design) in parallel with the first Phase 1 items.
3. Phase 1 items, most-used features first: P1.1, P1.2, P1.4, P1.5, P1.9.
4. Phase 2 build (P2.2 onward), then Phase 3, which needs 16-bit.
5. Phase 4 can start any time after F0.1 confirms the models run on Windows. The exception is P4.5 and the items that depend only on it (P4.6, P4.9, P4.10, P4.15): they call a generative backend and download no model, so they can start now.
6. Phase 5 last.
7. The newest-Photoshop items (P1.12 to P1.21) were approved to start right away. P1.12, P1.16, P1.17, P1.18, P1.19 and P1.20 share no modules with each other or with P1.1, P1.2 and P1.5, apart from the small overlaps their rows name.

---

## Phase 0: Foundation

Make the project safe for many threads to work on at once, and close the "never tested" list.

| ID | Work item | Modules | Depends on | Status |
| --- | --- | --- | --- | --- |
| F0.1 | **Windows verification.** With Noah on his PC: install 0.3.0, confirm launch, open/save PSD, auto-update end to end, each model-download AI feature, Safe Mode. File a bug list. | none (findings feed F0.4) | none | todo |
| F0.2 | **Test and CI harness.** Add `npm test` (engine) and `npm run test:e2e`; add `playwright` to devDependencies; remove hard-coded paths in `test/e2e/smoke.cjs` and `pk.cjs`; add a pull-request workflow that runs engine tests and the e2e flows under xvfb; add `CHANGELOG.md`. | `package.json`, `test/`, `.github/workflows/` | none | done ([PR 2](https://github.com/0smotis/strata/pull/2)) |
| F0.3 | **Split the big files.** Break `commands.js` into `commands/file.js`, `edit.js`, `image.js`, `layer.js`, `select.js`, `filter.js`, `view.js`, `menus.js`; fold `commands2.js`/`commands3.js` into the same folder; split `ui/panels.js` into one file per panel and `ui/dialogs.js` into one file per dialog. No behaviour change. | `commands*.js`, `ui/panels*.js`, `ui/dialogs.js`, `app.js` imports | F0.2 | done ([PR 3](https://github.com/0smotis/strata/pull/3)) |
| F0.4 | **Fix what F0.1 finds.** Bugs from the Windows pass, then release 0.3.1. | as found | F0.1, F0.2 | todo |
| F0.5 | **Parity checklist.** Create `docs/PARITY.md`: every Photoshop menu item, tool, panel and dialog with a status (done, partial, missing, out of scope) and the roadmap ID that covers it. Later threads tick it off. | `docs/` | none | todo |
| F0.6 | **Selection edge and selection command bugs (audit).** (1) `blendWithSelection` leaves soft selection edges up to 25% transparent after every filter and destructive adjustment: it erases through the selection and then draws the result with source-over; add the result back so opacity is preserved, and add an e2e check with a feathered selection on a Background layer. (2) Quick Mask entered with no selection: the whole image shows red, painting does nothing and leaving gives no selection; it should start as "everything selected". (3) Select › Modify › Expand and Contract above 6 px use blur and threshold and are inexact and soft (Expand 100 reaches 89 px, Contract 50 removes 43 px); make them exact. | `commands/shared.js`, `commands/filter.js`, `commands/workspaces.js`, `tools/base.js`, `doc/selection.js`, `commands/select.js` | F0.2 | todo |
| F0.7 | **PSD round-trip losses (audit).** Saving as PSD and reopening loses: Channel Mixer, Gradient Map and Selective Color adjustment layers (the layer disappears); Inner Shadow and Gradient Overlay styles; Solid Color and Gradient fill layers (come back as pixel layers); guides; saved paths; frame animation; Grayscale mode (reopens as RGB); the Background lock when the file has other layers; Lock Position; the text underline flag. Fix each, and add a round-trip e2e flow per layer kind. Overlaps P1.1 (styles), P1.6 (fill layers) and the open P1.12 work on adjustment layers in PSD: coordinate before starting. | `doc/io.js`, `test/e2e/` | F0.2 | todo |
| F0.8 | **Missing guards and silent failures (audit).** (1) Delete Layer with every layer selected in a document without a Background leaves a document with no layers. (2) Image Size accepts 0 and makes a 0 × 0 document with uncaught errors. (3) Content-Aware Fill workspace: OK pressed while the preview is still updating closes the dialog and applies nothing. (4) Object Selection tool has no error handling when the model is unavailable (`up()` in `tools/select.js`): show the same message as Select Subject. (5) Number boxes in Levels, Curves and the Color Picker keep out-of-range values; New Document shows a typed 1,000,000 px but creates 30,000 px. | `commands/layer.js`, `ui/dialogs/` (image size, new document, colour picker), `ui/adjui.js`, `ui/contentaware.js`, `tools/select.js`, `ui/common.js` | F0.2 | todo |
| F0.9 | **Filters and previews off the main thread (audit).** `runFilter` and the filter dialog preview call the filter directly, so the window freezes with no progress: on a 1920 × 1312 photo Median at radius 100 takes 14.7 s, Dust & Scratches 10.3 s, Surface Blur 7.8 s, and each Radial Blur slider move about 3 s. Run them through the existing engine worker with `withBusy` progress and a debounced, cancellable preview. P2.5 later adds the worker pool. | `commands/shared.js`, `engine/client.js`, `ui/dialogs/filter.js` | F0.2 | todo |
| F0.10 | **Small bugs (audit).** View › Fill Screen does the same as Fit on Screen, and Fit on Screen never goes above 100%. Sliders with a 0.1 minimum sit on x.1 values (Gaussian Blur, High Pass, Add Noise, Feather Selection). Shadows/Highlights has no effect at radius 1000 and above. Image › Trim has no dialog, trims transparent pixels only and records "Crop" even when nothing changed. History panel footer buttons scroll out of view. Panel groups do not collapse (Close Tab Group, double-click on a tab): an inline `display` overrides the `collapsed` style. Help › Toggle Developer Tools shows F12, which runs Revert when the document has a file. Ctrl+Shift+= does not zoom in. The contextual task bar does not redraw while one of its own buttons has focus (`renderTaskbar` in `app.js`): the Generative Fill prompt box never appears (a second click generates with an empty prompt), and after its Deselect button it keeps showing the selection buttons. Gradient dithering uses `Math.random`, so Redo is not pixel-identical. `test/engine/raw.test.mjs` has a 7,000 ms timing check that fails on slower machines. | `view/viewport.js`, `ui/common.js`, `engine/filters.js`, `commands/image.js`, `ui/panels/history.js`, `ui/panels/index.js`, `app.js`, `commands/menus.js`, `doc/gradient.js`, `test/engine/raw.test.mjs` | F0.2 | todo |
| F0.11 | **Behaviour differences from Photoshop (audit).** On a locked Background layer, Free Transform, Add Layer Mask, Add Vector Mask, Convert to Smart Object and Convert for Smart Filters refuse instead of converting the Background or transforming the selected pixels. Layer Via Copy and Layer Via Cut keep the selection; Canvas Size and Image Rotation drop it. Escape commits text instead of cancelling. Cropping past the edge leaves transparency in a locked Background. Menu items with "…" that open no dialog (New Layer, Group, Group from Layers, Artboard from Layers, Duplicate Layer, Image › Duplicate, Trim, New Fill Layer › Gradient). Cut is recorded as "Clear"; OK with no change still adds a history state (Canvas Size, Image Size, adjustments, Liquify, the warps). Vector Mask › Current Path is enabled with no path. Animated GIF export creates a timeline as a side effect. Opacity and Flow accept 0. Levels has no sliders under the histogram. Preferences Save Token and Remove give no feedback when empty. Define Brush Preset and Lab Color are always disabled (covered by P1.3 and P2.4). Look each one up in Adobe's documentation before changing it. | as listed per fix | F0.2 | todo |

## Phase 1: Complete the everyday feature set (still 8-bit)

Everything a regular Photoshop user reaches for that does not need the new pixel pipeline.

| ID | Work item | Modules | Depends on | Status |
| --- | --- | --- | --- | --- |
| P1.1 | **Layer styles, complete.** Bevel & Emboss, Inner Glow, Satin, Pattern Overlay, contours, Global Light, Blend If sliders, knockout, style presets; PSD round trip. | `doc/document.js` (effects), layer style dialog, `doc/io.js` | F0.3 | todo |
| P1.2 | **Missing selection and retouch tools.** Magnetic Lasso, Patch, Content-Aware Move, Background Eraser, Color Replacement, Pattern Stamp, Art History Brush; Content-Aware Fill workspace; Content-Aware Scale. | `tools/select.js`, `tools/paint.js`, `engine/inpaint.js`, `ui/optionsbar.js`, `ui/toolbar.js` | F0.3 | in progress ([thread](https://claude.ai/code/project/chan_01LuSpqc8RUzMYQgJXAk2reU?thread=cmsg_01LuSpqc8RUzMYQgJXAk2reUUTF33ZLq5PjX85TEAyscA2)) |
| P1.2b | **Retouch tool follow-ups.** Content-Aware Move "Transform On Drop"; Content-Aware Scale as an on-canvas bounding box with the options bar (P1.2 uses a dialog with preview); Magnetic Lasso pen pressure for Width and the Caps Lock width cursor; zoom and pan inside the Content-Aware Fill workspace. | `tools/paint.js`, `tools/select.js`, `tools/transform.js`, `ui/contentaware.js`, `ui/optionsbar.js` | P1.2 | todo |
| P1.3 | **Brush engine.** Mixer Brush, sampled brush tips, ABR import, dual brush, texture, transfer, wet edges, build-up, smoothing modes, symmetry painting, Brushes panel with folders. | `tools/paint.js`, Brush Settings panel, new `engine/brush.js` | F0.3 | todo |
| P1.4 | **Type.** Vertical Type, type mask tools, paragraph (area) text, Character and Paragraph panels, text on a path, Warp Text, find and replace, font preview, PSD text round trip. **Dynamic Text** (Contextual Task Bar › Dynamic Text): text that fits and reflows inside or along a Circle, Arch or Bow shape or any path, resizing as the box or the wording changes. Favourite fonts (star a font, filter the font list to favourites). Custom placeholder text (a Type preference for point and paragraph text, and Type › Paste Placeholder Text). | `tools/misc.js` (move type to `tools/type.js`), `doc/document.js` (text render), `doc/io.js`, new panels, task bar in `app.js`, `ui/dialogs/preferences.js` | F0.3 | todo |
| P1.5 | **Shapes and vectors.** Custom Shape tool and Shapes panel, live shape properties (corner radii), path operations (combine, subtract, intersect, exclude), stroke options (dash, align, caps), Curvature Pen, align and distribute. | `tools/misc.js` (move shapes to `tools/shape.js`), `tools/pen.js`, `doc/paths.js`, Properties panel | F0.3 | todo |
| P1.6 | **Gradients, patterns and presets.** Gradient editor with all five gradient types and noise gradients, live gradients, Pattern fill layers, Define Pattern, Gradients/Patterns/Styles panels, import of `.grd`, `.pat`, `.aco`/`.ase`, `.asl`. Move the Pattern Stamp's built-in patterns (`PATTERN_PRESETS` in `engine/painttools.js`, added by P1.2) into the new registry and let the Pattern Stamp pick from it. | `doc/gradient.js`, new `doc/pattern.js`, `tools/misc.js`, `engine/painttools.js`, `tools/paint.js` (Pattern Stamp), panels | F0.3 | todo |
| P1.7a | **Remaining standard filters and Filter Gallery.** The filters missing from each menu group (for example Lens Flare, Lighting Effects, Displace, Glass, Ocean Ripple, Shear, Extrude, Wind, Trace Contour, Mezzotint, Facet, Fragment, Custom, De-Interlace) and the Filter Gallery workspace with its artistic, brush stroke, sketch and texture filters. Fade command. | `engine/filters.js` (split by category), new `ui/filtergallery.js` | F0.3 | todo |
| P1.7b | **Blur Gallery and Lens Blur.** Field, Iris, Tilt-Shift, Path and Spin blur with on-canvas controls; Lens Blur with depth map. | new `engine/blurgallery.js`, new `ui/blurgallery.js` | F0.3 | todo |
| P1.7c | **Correction workspaces.** Lens Correction, Adaptive Wide Angle, Vanishing Point; Liquify face-aware controls and missing Liquify tools. | `engine/warp.js`, new `ui/` workspaces, Liquify dialog | F0.3 | todo |
| P1.8 | **Adjustments, complete.** Color Lookup (3D LUT files), HDR Toning, Match Color, Replace Color, Shadows/Highlights as a full dialog, Apply Image, Calculations, adjustment presets, Adjustments panel presets view. | `engine/adjust.js`, `ui/adjui.js`, `doc/io.js` | F0.3 | todo |
| P1.9 | **Channels, masks and layer management.** Alpha and spot channels, Save/Load Selection, channel operations, mask Density and Feather, Focus Area, Layer Comps, layer linking, layer search and filter, Auto-Align and Auto-Blend Layers. Add alpha channels to Content-Aware Scale's Protect list (P1.2 offers None and the current selection). | `doc/document.js`, `doc/selection.js`, Channels and Layers panels, `doc/io.js` | F0.3 | todo |
| P1.10 | **Workspace and view.** Smart Guides, guide layouts, measurement units, Rotate View, Ruler, Note and Count tools, Slice tools, Frame tool, floating and dockable panels with saved workspaces, editable shortcuts, menus and toolbar, screen modes, multi-window arrange. | `view/viewport.js`, `app.js`, `ui/toolbar.js`, panel dock | F0.3 | todo |
| P1.11a | **File formats.** TIFF, BMP, GIF, PDF, SVG, HEIC/AVIF, PSB; Export As with multiple scales; Save for Web; File Info (EXIF/XMP/IPTC); Print. | `doc/io.js` (split into `doc/io/`), export dialog, `main.js` | F0.3 | todo |
| P1.11b | **Automate.** Photomerge, Merge to HDR, Image Processor, Contact Sheet, Load Files into Stack, Crop and Straighten Photos, Fit Image. | new `engine/stitch.js`, commands | P1.9 | todo |
| P1.12 | **New adjustment layers.** Light, Color and Vibrance, Clarity, Dehaze and Grain, each as an adjustment layer and in the Adjustments panel, reusing the Camera Raw maths in `engine/raw.js`. Confirm each control's name, range and default against Adobe's help pages. Saved in PSD as Strata's own data with a fallback for other apps. | `engine/adjust.js`, `ui/adjui.js`, `ui/panels/adjustments.js`, `doc/io.js` (adjustment mapping only, a small overlap with P1.1) | F0.3 | todo |
| P1.13 | **Adjust Colors and the redesigned Hue/Saturation.** Adjust Colors finds the prominent colours in the image, shows them as swatches, and changes each one's hue, saturation and lightness, with on-canvas picking and dragging. Hue/Saturation gets the same colour-chip layout. Colour finding is a pure engine function. | `engine/adjust.js`, `ui/adjui.js`, `view/viewport.js` (on-canvas control), `ui/panels/properties.js` | P1.12, P1.5 | todo |
| P1.14 | **Filters as layers.** A filter becomes an item in the Layers panel that affects what is below it, like an adjustment layer: add from the Filter menu or the Layers panel, edit its settings in the Properties panel with live preview on the canvas, drag it to reorder or to clip it to one layer, mask it, hide it. Built as a new layer kind on the current compositor, driven by the `FILTERS` registry, so every registered filter works. Design note: Smart Filters stay as they are (P3.3 finishes them); P2.2 must carry filter layers into the GPU compositor, so P2.1 must cover them. Saved in PSD as Strata's own data plus a flattened fallback. Covers the full "new layer property" checklist. | `doc/document.js`, `doc/io.js`, `commands/filter.js`, `commands/shared.js`, `ui/panels/layers.js`, `ui/panels/properties.js`, `docs/ARCHITECTURE.md` | P1.1, P1.5 | todo |
| P1.15 | **Light Leaks filter.** Film-style light leak with original presets, Properties panel sliders (pattern, streak amount, colour) and on-canvas controls for size, rotation and centre. Not AI. Works as a normal filter and as a filter layer. | `engine/filters.js`, `ui/dialogs/filter.js`, `view/viewport.js` (on-canvas control) | P1.14 | todo |
| P1.16 | **Quick Compare.** View › Quick Compare and a toolbar button: compare the current edit with the document as opened, in Left/Right Split, Top/Bottom Split or Single View, with a divider that can be dragged across the canvas. Changes nothing in the document. | `view/viewport.js`, `commands/view.js`, new `ui/quickcompare.js` (the toolbar button in `ui/toolbar.js` waits for P1.2 to merge) | F0.3 | todo |
| P1.17 | **Timelapse.** Window › Timelapse panel: choose resolution (2560 or 1920) and quality, start and stop recording of the canvas as the document changes, then File › Export › Export Timelapse with a speed setting, saved as MP4. Encoding with WebCodecs and a small MP4 muxer (dependency, note its licence); P5.1 reuses the encoder. | new `ui/panels/timelapse.js`, new `commands/timelapse.js`, new `engine/mp4.js` or vendored muxer, `main.js` and `preload.js` (file write), `scripts/vendor.cjs` | F0.3 | todo |
| P1.18 | **Layers panel helpers.** Layer Cleanup (broom button at the bottom of the Layers panel: delete empty layers, rename layers by their content, using layer kind, text and simple image analysis; no model needed). Show each layer's size in memory in the Layers panel (panel option). Rename a Smart Object from the panel and its contents tab. | `ui/panels/layers.js`, `commands/layer.js`, `commands/smart.js` | F0.3 | todo |
| P1.19 | **Actions panel redesign.** Search box, categories, grid (button) view with presets, and a hover preview that shows what an action would do to the current document without committing it. Existing recorded actions keep working. | `ui/panels/actions.js`, `commands/actions.js` | F0.3 | todo |
| P1.20 | **Small file and input fixes.** Open a JPEG (or any flat image) as a normal layer instead of a locked Background; a New Document option for no default background layer; choose which formats File › Save As offers; a pen-input preference (WinTab or Windows Ink) as far as Electron allows, with the limit stated plainly if it cannot switch. | `commands/file.js`, `commands/shared.js` (open and new document), `ui/dialogs/newdoc.js`, `ui/dialogs/preferences.js`, `main.js` (save dialog filters) | F0.3 | todo |
| P1.21 | **Content Credentials (C2PA).** Show the credentials of an opened file (File › File Info or a Content Credentials panel), and attach a signed manifest on export listing the app and the edit actions, including when generative AI was used. Signing uses a local certificate made on the PC, so other apps will show the signer as unverified; say so in the dialog. Needs a C2PA library (check licence and that it runs without a native build step). | new `doc/c2pa.js`, `ui/dialogs/export.js`, `main.js`, `preload.js`, `scripts/vendor.cjs` | F0.3 (and after P1.11a if that is open, since both change the export dialog) | todo |

## Phase 2: Pixel pipeline (the deep gaps)

True high bit depth and real colour. This is the largest and riskiest phase because it changes how every pixel is stored and drawn.

| ID | Work item | Modules | Depends on | Status |
| --- | --- | --- | --- | --- |
| P2.1 | **Design the new pipeline (document only).** Decide layer storage (typed arrays or GPU textures, tiled), compositor (WebGL2 or WebGPU), working space and ICC handling, how tools paint, how engine functions become bit-depth generic, migration order. Output `docs/design/pixel-pipeline.md`. | `docs/` | F0.2 | todo |
| P2.2 | **GPU compositor.** Replace Canvas 2D compositing with the new renderer at 8-bit first, behind a preference, with pixel-match tests against the old path. Several PRs. | `doc/document.js`, `doc/blend.js`, `view/viewport.js`, new `gfx/` | P2.1, F0.3 | todo |
| P2.3 | **16-bit and 32-bit editing.** Typed-array layer data, bit-depth generic engine functions, tools painting into the new storage, 16-bit PSD/PNG/TIFF I/O, 32-bit HDR with exposure view. Several PRs. | `engine/*`, `tools/base.js` (`Surface`), `tools/paint.js`, `doc/io.js` | P2.2 | todo |
| P2.4 | **Colour management and colour modes.** ICC profiles (Little CMS in WebAssembly), Assign and Convert to Profile, real CMYK and Lab editing, CMYK PSD/TIFF save, profile-based soft proofing, Duotone, Multichannel, spot colour output. | `doc/document.js`, image mode commands, `doc/io.js`, new `engine/color.js` | P2.2 | todo |
| P2.5 | **Scale and speed.** Tiled history, large documents, worker pool for filters, scratch storage on disk, performance preferences. | `doc/document.js`, `engine/client.js`, `main.js` | P2.2 | todo |

## Phase 3: Camera Raw and Smart Objects, complete

| ID | Work item | Modules | Depends on | Status |
| --- | --- | --- | --- | --- |
| P3.1 | **Camera Raw tools.** Crop and rotate, masking (brush, linear and radial gradient, colour/luminance range, AI subject and sky), healing, red eye, profiles, snapshots, calibration. | `ui/cameraraw.js`, `engine/raw.js`, `engine/raw.worker.js` | F0.3 | todo |
| P3.2 | **Raw files and lens profiles.** Open camera raw files (LibRaw in WebAssembly) straight into Camera Raw, lens profile corrections (Lensfun database), AI Denoise, Raw Details. | `doc/io.js`, `engine/raw.js`, `ai/` | P3.1, P2.3 | todo |
| P3.3 | **Smart Objects, complete.** Linked Smart Objects, stack modes, Smart Filters saved as editable in PSD, filter mask editing, Convert to Layers. | Smart Object commands, `doc/io.js`, `doc/document.js` | F0.3 | todo |

## Phase 4: AI

| ID | Work item | Modules | Depends on | Status |
| --- | --- | --- | --- | --- |
| P4.1 | **Model manager.** Fix whatever F0.1 finds in model downloads; Preferences pane listing each model with size, licence, download, delete and offline status; choose a fully open default for Select Subject. | `ai/ai.js`, `ai/neural.js`, Preferences dialog, `main.js` | F0.1 | todo |
| P4.2 | **Selection AI.** Better Select Subject with hair refinement, Select People (parts), Object Finder hover, Remove tool distraction finding (people, wires), Sky Replacement. | `ai/ai.js`, `tools/select.js`, Select and Mask | P4.1 | todo |
| P4.3 | **Generative features.** Variations and a Generative Layer properties panel, Generate Image, Generate Background, Generate Similar, Reference Image, Generative Expand inside the Crop tool, more backends. Composition reference and several reference images at once (as many as the chosen backend accepts), each set to guide the object or the whole image. | `ai/ai.js`, `main.js` (`ai:generate`), Properties panel, task bar | P4.1 | todo |
| P4.4 | **Neural Filters, remaining.** Smart Portrait, Makeup Transfer, Landscape Mixer, automatic Colorize, improved Depth Blur. | `ai/neural.js`, `ui/neural.js` | P4.1 | todo |
| P4.5 | **Generative backend capabilities.** Split `ai/ai.js` so each AI feature has its own file. Extend the backend layer beyond fill: edit by instruction, image to image with a strength, several reference images, upscale, and text (LLM) requests. Each backend declares what it can do, and a feature a backend cannot do fails with a clear message naming a backend that can. No model download, so it does not wait for P4.1. | `ai/ai.js` (split into `ai/select.js`, `ai/remove.js`, new `ai/generate.js`), `main.js` (`ai:generate`), `preload.js`, `ui/dialogs/preferences.js`, `docs/ARCHITECTURE.md` | F0.3 | done ([PR 11](https://github.com/0smotis/strata/pull/11)) |
| P4.6 | **Prompt to Edit, Dynamic Layer slider and Markup.** Edit › Prompt to Edit and the task bar: change the whole image from a typed instruction, with no selection, into a generative layer. The Dynamic Layer slider blends between the original and the edit. Markup: draw or write on the canvas to show the backend where and what to change. | new `ai/promptedit.js`, new `ui/promptedit.js`, `commands/edit.js`, task bar in `app.js`, `ui/panels/properties.js` | P4.5 | todo |
| P4.7 | **Harmonize and Relight.** Harmonize: match a pasted layer's colour and light to the layers beneath and add a contact shadow (on-device colour matching first, backend for the full result). Layer › New Relight Layer: up to three lights with colour (Kelvin presets or custom), position, intensity and diffusion, and a control for the original lighting. On-device version from a depth and normals estimate (Depth Anything, already used by Depth Blur); backend version where the backend can relight. | `ai/neural.js`, new `engine/relight.js`, new `ui/relight.js`, `commands/layer.js` | P4.1, P4.5 | todo |
| P4.8 | **Generative Upscale, AI Sharpen and AI Denoise.** Image › Generative Upscale (2x or 4x into a new document) with a model list: the on-device Swin2SR models and any backend that can upscale. Filter › Sharpen › AI Sharpen and Filter › Noise › AI Denoise with on-device models and the existing non-AI filters as fallback. Record each model's size and licence. | `ai/neural.js`, new `ai/enhance.js`, `commands/image.js`, `commands/filter.js` | P4.1, P4.5 | todo |
| P4.9 | **Rotate Object and Camera Angles.** Edit › Rotate Object: turn a cut-out layer or Smart Object with rotate and tumble controls, regenerated by the backend from the new angle. Layer › New Camera Angles Layer: re-render the scene from a preset (Level horizon, Close-up, Wide shot, Centered reframe, High angle, Low angle). Both depend on a backend that can edit by instruction; quality varies by backend, and the dialog says which backends support it. | new `ai/viewpoint.js`, new `ui/rotateobject.js`, `commands/edit.js`, `commands/layer.js` | P4.5 | todo |
| P4.10 | **Generative Recompose and Generative Restyle.** Edit › Generative Recompose: fit the image to a new aspect ratio and output size by rearranging its contents, with an optional instruction. Generative Restyle (task bar, after Prompt to Edit): restyle the image, blend original and result with a slider, and Capture as Layer. | new `ai/recompose.js`, `commands/edit.js`, task bar in `app.js` | P4.6 | todo |
| P4.11 | **Reflection Removal and Remove related elements.** Edit › Reflection Removal: remove window-glass reflections from the whole image, giving a clean layer and a separate reflection layer whose opacity can be raised, with a quality setting. Remove tool option to also remove what belongs to the object (shadows, reflections), and Edit › Remove Ambient Effects with Find Distractions entries for shadows, reflections, lens flares and haze. On-device models where an openly licensed one exists, backend otherwise, Content-Aware fallback. | new `ai/reflection.js`, `ai/remove.js`, `tools/paint.js` (Remove tool options), `ui/optionsbar.js`, `commands/edit.js` | P4.1, P4.5, P1.2 | todo |
| P4.12 | **Enhance Edge.** Clean up the fringe of a mask or cut-out: refine soft edges such as hair and remove background colour from edge pixels. Offered in Select and Mask, in the mask properties and after Remove Background. On-device matting model, with a non-AI fallback (edge-aware refine plus colour decontamination in `engine/`). | new `ai/matting.js`, new `engine/matte.js`, Select and Mask, `ui/panels/properties.js` | P4.1 (run after or with P4.2, which also changes Select and Mask) | todo |
| P4.13 | **Convert to Text Layers.** Type › Convert to Text Layers and the task bar: find the text in a photo or flat design by on-device OCR, match font, size and colour from the installed fonts, fill in the background behind it, and create a group of editable type layers. | new `ai/ocr.js`, `commands/layer.js` or new `commands/type.js`, `scripts/vendor.cjs` | P4.1, P1.4 | todo |
| P4.14 | **Mockup.** Layer › Convert to Mockup: place artwork on a surface in a photo so that it follows the surface's shape, with Properties controls for environment lighting, accent highlights and shadows, and wrapping. Surface from an on-device depth and normals estimate; the artwork stays editable as a Smart Object. | new `engine/mockup.js`, `engine/warp.js`, `ai/neural.js`, `commands/smart.js`, `ui/panels/properties.js` | P4.1, P1.5 | todo |
| P4.15 | **AI Assistant and agent mode.** An assistant panel that takes a request in words, plans the steps and runs them as Strata commands, each step on the History panel and undoable, with follow-up requests. Uses an LLM backend chosen in Preferences (hosted with the user's own key, or a local server). Optional local MCP server so an outside agent can drive Strata: off by default, this PC only, with a token. The panel states what is sent to the backend. | new `ai/assistant.js`, new `ui/panels/assistant.js`, new `mcp.js` (main process), `main.js`, `preload.js`, `ui/dialogs/preferences.js` | P4.5 | todo |

## Phase 5: Video, automation and shipping quality

| ID | Work item | Modules | Depends on | Status |
| --- | --- | --- | --- | --- |
| P5.1 | **Video timeline.** Video layers, keyframed properties, audio tracks, transitions, MP4 render (WebCodecs or ffmpeg in WebAssembly). | `ui/timeline.js`, timeline commands, `doc/document.js` | F0.3 | todo |
| P5.2 | **Automation.** Actions parity (conditionals, stops, insert menu item, droplets), a scripting API with a script runner, Variables and Data Sets, Export Layers/Layer Comps to Files. | Actions commands and panel, new `script/` | P1.9 | todo |
| P5.3 | **Preferences and recovery.** Complete Preferences, auto-save and crash recovery, History Log, full keyboard and screen-reader pass. | Preferences dialog, `main.js`, `doc/document.js` | F0.3 | todo |
| P5.4 | **Distribution.** Code signing (needs a certificate, Noah's decision), updater hardening, release notes in the update prompt, optional macOS build. | `package.json`, `updater.js`, `.github/workflows/release.yml` | F0.2 | todo |

## Newest Photoshop features (added 2026-12-12)

Where each feature from the 2026 updates and Photoshop 2027 landed. Threads building these must check the feature's current behaviour in Adobe's documentation first, because several were still changing in beta.

| Feature | Item |
| --- | --- |
| Light, Color and Vibrance, Clarity, Dehaze, Grain adjustment layers | P1.12 |
| Adjust Colors, redesigned Hue/Saturation | P1.13 |
| Filters as layers | P1.14 |
| Light Leaks | P1.15 |
| Quick Compare | P1.16 |
| Timelapse | P1.17 |
| Layer Cleanup, per-layer size, rename Smart Objects | P1.18 |
| Actions panel redesign | P1.19 |
| JPEG opens as a normal layer, no default background layer, Save As formats, pen input toggle | P1.20 |
| Content Credentials | P1.21 |
| Dynamic Text, favourite fonts, custom placeholder text | P1.4 |
| Composition and multiple reference images | P4.3 |
| Prompt to Edit, Dynamic Layer slider, Markup | P4.6 |
| Harmonize with shadows, Relight | P4.7 |
| Generative Upscale, AI Sharpen, AI Denoise | P4.8 |
| Rotate Object, Camera Angles | P4.9 |
| Generative Recompose, Generative Restyle | P4.10 |
| Reflection Removal, Remove related elements and ambient effects | P4.11 |
| Enhance Edge | P4.12 |
| Convert to Text Layers | P4.13 |
| Mockup | P4.14 |
| AI Assistant, agent mode, local MCP server | P4.15 |

**Honest limits.** The generative items (P4.6, P4.9, P4.10, and the backend halves of P4.7, P4.8 and P4.11) can only be as good as the backend Noah picks in Preferences, and Claude cannot test them against a real hosted backend. Adobe runs these on its own Firefly and partner models, which Strata cannot use.

**Found during the lookup, not yet approved.** These shipped in Photoshop 2027 but were not in the list Noah approved. They need his OK before becoming items: the Camera Raw 19 additions (Denoise for JPEG and other non-raw files, up to three LUTs in Color Grading, Glow styles in Effects, the reworked blemish removal), recent colours in the Color Picker, clickable channels in Curves, and the "modern interface" option.

## Out of scope (cannot or should not be one-to-one)

- Adobe cloud services: Creative Cloud Libraries sync, cloud documents, Adobe Fonts, Adobe Stock, Firefly credits, Firefly Boards, Share for Review, and Adobe's own Firefly and partner models. Local equivalents are possible later.
- Adobe's own assets: bundled brushes, shapes, patterns, gradients, fonts, icons and branding. Strata ships original presets and imports the user's own preset files.
- Proprietary plug-in formats (`.8bf`, UXP plug-ins from the Adobe marketplace).
- The legacy 3D workspace, which Adobe has removed from Photoshop.

## Open questions for Noah

1. ~~Features first or 16-bit/CMYK first?~~ **Decided 2026-12-11: features first.** Phase 1 runs before the Phase 2 build; P2.1 (design only) may still run alongside.
2. F0.1 needs about 30 minutes of you at your PC. When suits?
3. Code signing costs money (a certificate). Wanted, or keep the SmartScreen warning?
