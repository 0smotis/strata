# Strata: roadmap toward Photoshop parity

_Drafted 2026-12-11 against v0.3.0. Status: **approved by Noah on 2026-12-11** (features first)._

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
5. Phase 4 can start any time after F0.1 confirms the models run on Windows.
6. Phase 5 last.

---

## Phase 0: Foundation

Make the project safe for many threads to work on at once, and close the "never tested" list.

| ID | Work item | Modules | Depends on | Status |
| --- | --- | --- | --- | --- |
| F0.1 | **Windows verification.** With Noah on his PC: install 0.3.0, confirm launch, open/save PSD, auto-update end to end, each model-download AI feature, Safe Mode. File a bug list. | none (findings feed F0.4) | none | todo |
| F0.2 | **Test and CI harness.** Add `npm test` (engine) and `npm run test:e2e`; add `playwright` to devDependencies; remove hard-coded paths in `test/e2e/smoke.cjs` and `pk.cjs`; add a pull-request workflow that runs engine tests and the e2e flows under xvfb; add `CHANGELOG.md`. | `package.json`, `test/`, `.github/workflows/` | none | done ([PR 2](https://github.com/0smotis/strata/pull/2)) |
| F0.3 | **Split the big files.** Break `commands.js` into `commands/file.js`, `edit.js`, `image.js`, `layer.js`, `select.js`, `filter.js`, `view.js`, `menus.js`; fold `commands2.js`/`commands3.js` into the same folder; split `ui/panels.js` into one file per panel and `ui/dialogs.js` into one file per dialog. No behaviour change. | `commands*.js`, `ui/panels*.js`, `ui/dialogs.js`, `app.js` imports | F0.2 | in progress ([thread](https://claude.ai/code/project/chan_01LuSpqc8RUzMYQgJXAk2reU?thread=cmsg_01LuSpqc8RUzMYQgJXAk2reUFVykg9C1AUb28k8tyNG1L2)) |
| F0.4 | **Fix what F0.1 finds.** Bugs from the Windows pass, then release 0.3.1. | as found | F0.1, F0.2 | todo |
| F0.5 | **Parity checklist.** Create `docs/PARITY.md`: every Photoshop menu item, tool, panel and dialog with a status (done, partial, missing, out of scope) and the roadmap ID that covers it. Later threads tick it off. | `docs/` | none | todo |

## Phase 1: Complete the everyday feature set (still 8-bit)

Everything a regular Photoshop user reaches for that does not need the new pixel pipeline.

| ID | Work item | Modules | Depends on | Status |
| --- | --- | --- | --- | --- |
| P1.1 | **Layer styles, complete.** Bevel & Emboss, Inner Glow, Satin, Pattern Overlay, contours, Global Light, Blend If sliders, knockout, style presets; PSD round trip. | `doc/document.js` (effects), layer style dialog, `doc/io.js` | F0.3 | todo |
| P1.2 | **Missing selection and retouch tools.** Magnetic Lasso, Patch, Content-Aware Move, Background Eraser, Color Replacement, Pattern Stamp, Art History Brush; Content-Aware Fill workspace; Content-Aware Scale. | `tools/select.js`, `tools/paint.js`, `engine/inpaint.js`, `ui/optionsbar.js`, `ui/toolbar.js` | F0.3 | in progress ([thread](https://claude.ai/code/project/chan_01LuSpqc8RUzMYQgJXAk2reU?thread=cmsg_01LuSpqc8RUzMYQgJXAk2reUUTF33ZLq5PjX85TEAyscA2)) |
| P1.2b | **Retouch tool follow-ups.** Content-Aware Move "Transform On Drop"; Content-Aware Scale as an on-canvas bounding box with the options bar (P1.2 uses a dialog with preview); Magnetic Lasso pen pressure for Width and the Caps Lock width cursor; zoom and pan inside the Content-Aware Fill workspace. | `tools/paint.js`, `tools/select.js`, `tools/transform.js`, `ui/contentaware.js`, `ui/optionsbar.js` | P1.2 | todo |
| P1.3 | **Brush engine.** Mixer Brush, sampled brush tips, ABR import, dual brush, texture, transfer, wet edges, build-up, smoothing modes, symmetry painting, Brushes panel with folders. | `tools/paint.js`, Brush Settings panel, new `engine/brush.js` | F0.3 | todo |
| P1.4 | **Type.** Vertical Type, type mask tools, paragraph (area) text, Character and Paragraph panels, text on a path, Warp Text, find and replace, font preview, PSD text round trip. | `tools/misc.js` (move type to `tools/type.js`), `doc/document.js` (text render), `doc/io.js`, new panels | F0.3 | todo |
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
| P4.3 | **Generative features.** Variations and a Generative Layer properties panel, Generate Image, Generate Background, Generate Similar, Reference Image, Generative Expand inside the Crop tool, more backends. | `ai/ai.js`, `main.js` (`ai:generate`), Properties panel, task bar | P4.1 | todo |
| P4.4 | **Neural Filters, remaining.** Smart Portrait, Makeup Transfer, Landscape Mixer, automatic Colorize, improved Depth Blur. | `ai/neural.js`, `ui/neural.js` | P4.1 | todo |

## Phase 5: Video, automation and shipping quality

| ID | Work item | Modules | Depends on | Status |
| --- | --- | --- | --- | --- |
| P5.1 | **Video timeline.** Video layers, keyframed properties, audio tracks, transitions, MP4 render (WebCodecs or ffmpeg in WebAssembly). | `ui/timeline.js`, timeline commands, `doc/document.js` | F0.3 | todo |
| P5.2 | **Automation.** Actions parity (conditionals, stops, insert menu item, droplets), a scripting API with a script runner, Variables and Data Sets, Export Layers/Layer Comps to Files. | Actions commands and panel, new `script/` | P1.9 | todo |
| P5.3 | **Preferences and recovery.** Complete Preferences, auto-save and crash recovery, History Log, full keyboard and screen-reader pass. | Preferences dialog, `main.js`, `doc/document.js` | F0.3 | todo |
| P5.4 | **Distribution.** Code signing (needs a certificate, Noah's decision), updater hardening, release notes in the update prompt, optional macOS build. | `package.json`, `updater.js`, `.github/workflows/release.yml` | F0.2 | todo |

## Out of scope (cannot or should not be one-to-one)

- Adobe cloud services: Creative Cloud Libraries sync, cloud documents, Adobe Fonts, Adobe Stock, Firefly credits, Share for Review. Local equivalents are possible later.
- Adobe's own assets: bundled brushes, shapes, patterns, gradients, fonts, icons and branding. Strata ships original presets and imports the user's own preset files.
- Proprietary plug-in formats (`.8bf`, UXP plug-ins from the Adobe marketplace).
- The legacy 3D workspace, which Adobe has removed from Photoshop.

## Open questions for Noah

1. ~~Features first or 16-bit/CMYK first?~~ **Decided 2026-12-11: features first.** Phase 1 runs before the Phase 2 build; P2.1 (design only) may still run alongside.
2. F0.1 needs about 30 minutes of you at your PC. When suits?
3. Code signing costs money (a certificate). Wanted, or keep the SmartScreen warning?
