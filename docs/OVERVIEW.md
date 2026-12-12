# Strata: overview and context

_Last updated 2026-12-11, against `main` at v0.3.0 (commit `fe0c9b0`)._

## What Strata is

Strata is Noah's Photoshop-style layered photo editor for Windows. It is an Electron desktop app written in plain JavaScript (ES modules, no framework, no bundler). The goal is to get as close to one-to-one with current Adobe Photoshop as is feasible, built in phases. It is a personal project, not affiliated with Adobe, and it uses only original icons and code.

- Repository: `0smotis/strata` (private), default branch `main`.
- Current release: v0.3.0, installed with `Strata-Setup-0.3.0.exe` from the repo's GitHub Releases.
- Sibling project: Folio (`0smotis/folio-pdf`), Noah's Acrobat-style PDF app. Strata's private-repo auto-update setup copies Folio's.

## History

| Version | What happened |
| --- | --- |
| 0.1.0 | First build in a single chat thread: interface, core editing, adjustments and filters, retouching, on-device AI, Generative Fill. Delivered as a portable zip. |
| 0.2.0 | Pen and paths, Smart Objects and Smart Filters, artboards, image modes, Actions, Timeline, Camera Raw Filter, Puppet/Perspective/Warp, Neural Filters, extra panels. |
| 0.2.1 | Fix for the window never appearing on Noah's PC (window is now shown immediately; GPU crash relaunches in Safe Mode; log file added). |
| 0.3.0 | Moved to the private GitHub repo with an NSIS installer built by GitHub Actions and auto-update through `electron-updater`. |

Work now continues in the "Strata PS Clone" project, one thread per roadmap item.

## What is built (v0.3.0)

**Interface.** Photoshop-style menu bar, options bar, grouped toolbar, document tabs, start screen, command search (Ctrl+F), contextual task bar under selections, Photoshop keyboard shortcuts, rulers, grid, guides. Panels: Color, Swatches, Properties, Adjustments, Layers, Channels, History, Paths, Actions, Brush Settings, Navigator, Info, Histogram. Timeline strip.

**Documents and layers.** Pixel, type, shape, fill (solid and gradient), adjustment, group and Smart Object layers. Layer masks, vector masks, clipping masks, 27 blend modes, opacity and fill, locks, colour tags. Layer styles: Drop Shadow, Inner Shadow, Outer Glow, Stroke, Color Overlay, Gradient Overlay. Snapshot-based history (50 states by default, adjustable) with snapshots. Artboards.

**Tools (about 57).** Move, Artboard, the four marquees, Lasso, Polygonal Lasso, Magnetic Lasso, Magic Wand, Quick Selection, Object Selection, Crop, Eyedropper, Brush, Pencil, Color Replacement, Eraser, Background Eraser, Magic Eraser, Clone Stamp, Pattern Stamp, History Brush, Art History Brush, Healing Brush, Spot Healing Brush, Patch, Content-Aware Move, Remove, Red Eye, Blur, Sharpen, Smudge, Dodge, Burn, Sponge, Gradient, Paint Bucket, Horizontal Type, Pen, Freeform Pen, Add/Delete Anchor, Convert Point, Path Selection, Direct Selection, Rectangle, Ellipse, Triangle, Polygon, Line, Hand, Zoom. Free Transform, Transform Selection, Warp (15 presets plus custom grid), Puppet Warp, Perspective Warp.

**Selections.** Select and Mask, Color Range, Modify (border, smooth, expand, contract, feather), Grow, Similar, Quick Mask, path to selection and back.

**Adjustments (15).** Brightness/Contrast, Levels, Curves, Exposure, Vibrance, Hue/Saturation, Color Balance, Black & White, Photo Filter, Channel Mixer, Invert, Posterize, Threshold, Gradient Map, Selective Color. Each works as an adjustment layer or applied directly. Auto Tone, Auto Contrast, Auto Color.

**Filters (about 45).** Blur, Distort, Noise, Pixelate, Render, Sharpen, Stylize and Other groups with live preview, plus Liquify and Shadows/Highlights. Camera Raw Filter (Basic, Curve, Detail, Color Mixer, Color Grading, Optics, Geometry, Effects, presets, histogram, before/after). Neural Filters: Skin Smoothing, Style Transfer, Colorize (manual colour points), Harmonization, Color Transfer, Photo Restoration, Depth Blur, Super Zoom, JPEG Artifacts Removal.

**Retouching.** Content-Aware Fill workspace (PatchMatch based, with sampling area, colour/rotation/scale/mirror adaptation and output options), Content-Aware Scale (seam carving), healing in Content-Aware, Proximity Match and Texture modes.

**AI.** On device through Transformers.js and ONNX Runtime Web: Select Subject, Remove Background, Select Sky, Object Selection, Remove tool (LaMa, with Content-Aware fallback). Generative Fill and Generative Expand use the on-device fill for an empty prompt, and a user-chosen backend for prompts. Image backends: local Stable Diffusion server, Stability AI, OpenAI, Google Gemini. Text (LLM) backends: OpenAI, Google Gemini, Anthropic Claude, or a local server such as Ollama. Each backend declares what it can do (fill, edit by instruction, image to image, reference images, upscale, text); keys are stored encrypted.

**Smart Objects.** Convert, Place Embedded, Edit Contents in a tab, Replace and Export Contents, Smart Filters with on/off, re-edit and blending options.

**Files.** Opens and saves PSD (layers, masks, text, adjustment layers, shapes, vector masks, Smart Objects, artboards, some effects) through `ag-psd`. Opens and exports PNG, JPG, WebP. Exports artboards to files, animated GIF and WebM. Batch automation over a folder.

**Other.** Image modes (Grayscale, Indexed with dithering, Bitmap, CMYK soft proof), Proof Colors, Gamut Warning. Actions recording and playback with six starter actions. Frame animation timeline with tweening.

**App shell.** NSIS installer, auto-update from private GitHub Releases, Safe Mode (no GPU), log file at `%AppData%\Strata\strata.log`, PSD/PNG/JPG/WebP file associations.

## Known gaps

Carried over from the original thread:

1. **Bit depth.** Editing is 8 bits per channel. 16- and 32-bit files open but are converted to 8-bit.
2. **CMYK.** Soft-proof preview only. Files are saved as RGB. No ICC colour management.
3. **Camera Raw.** No crop, masking or lens-profile tools, and it does not open camera raw files.
4. **Smart Filters in PSD.** Saved as their result, not as editable filters.

Found while mapping the code for this document:

5. **Layer styles.** Bevel & Emboss, Inner Glow, Satin and Pattern Overlay are missing.
6. **Tools.** Magnetic Lasso, Patch, Content-Aware Move, Color Replacement, Pattern Stamp, Background Eraser and Art History Brush were added by P1.2. Still missing: Mixer Brush, Vertical Type, Curvature Pen, Custom Shape, Slice, Frame, Rotate View, Ruler, Note or Count tools.
7. **Filters.** No Filter Gallery, Blur Gallery, Lens Blur, Lens Correction, Adaptive Wide Angle or Vanishing Point.
8. **Type.** Single horizontal type tool only. No paragraph panel, text on a path or warp text.
9. **Test harness.** Fixed by F0.2: `npm test`, `npm run test:e2e` and a CI workflow on pull requests (Ubuntu and Windows).
10. **Code layout.** Fixed by F0.3: `commands.js`, `ui/panels.js` and `ui/dialogs.js` were split into `commands/`, `ui/panels/` and `ui/dialogs/`, one file per area, panel or dialog, so parallel threads no longer collide on them.

The full gap list, turned into work items, is in [ROADMAP.md](ROADMAP.md).

## What has never been tested

- **Windows.** Every build was tested on Linux in the same Electron version. Nobody has reported a Windows test of the 0.3.0 installer or of auto-update.
- **Model-download AI.** Select Subject, Remove Background, Select Sky, the Remove tool, Depth Blur, Super Zoom and AI JPEG cleanup have never run against real downloaded models. Only graceful failure and stand-in models were tested.
- **Hosted generative backends.** Stability AI, OpenAI, Google Gemini and Anthropic calls were not exercised with real keys; only their request shape is tested against a stub. Local Stable Diffusion and local LLM servers are tested against a mock server, not a real one.

Verified on 2026-12-11 in this project: all five engine test files pass (1,535 checks), and all 13 Electron end-to-end flows pass on Linux under xvfb (F0.2). From F0.2 on, CI also runs both on a Windows runner, from source rather than the installer.

## Licences and constraints to remember

- The default model for Select Subject and Remove Background, `briaai/RMBG-1.4`, is licensed for non-commercial use only. An open alternative is selectable in Preferences.
- The installer is not code signed, so Windows SmartScreen warns on first run.
- The repo is private, so each installed copy needs a read-only fine-grained GitHub token (Contents: Read on `0smotis/strata`) pasted once in Edit › Preferences › Updates.
- Strata must never ship Adobe assets, icons, names of Adobe-owned presets copied from files, or Adobe branding.
