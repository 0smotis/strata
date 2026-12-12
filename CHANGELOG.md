# Changelog

All notable changes to Strata. Each release lists what a user would notice; work in progress goes under Unreleased.

## Unreleased

- Development: `npm test` runs the engine tests and `npm run test:e2e` runs the Electron flows; both run on Ubuntu and Windows for every pull request (roadmap F0.2). No change to the app itself.
- New tools (roadmap P1.2): Magnetic Lasso, Patch, Content-Aware Move, Background Eraser, Color Replacement, Pattern Stamp and Art History Brush, each in its Photoshop toolbar group with its options bar. Edit › Content-Aware Fill… now opens a workspace with a sampling area you can paint, a live preview, colour, rotation, scale and mirror adaptation, and output to the current, a new or a duplicate layer. New Edit › Content-Aware Scale (Alt+Shift+Ctrl+C).
- Development: the command, panel and dialog code is split into one file per menu area, panel and dialog (roadmap F0.3). No change to the app itself.

## 0.3.0 (2026-10-31)

- Photoshop-style editor with layers, masks, styles, selections, brushes, PSD open and save, adjustments, filters, Liquify, retouching tools, on-device AI selection and removal, Generative Fill and Expand, Pen and paths, Smart Objects and Smart Filters, artboards, Actions, Timeline, Camera Raw Filter, Puppet/Perspective/Warp and Neural Filters.
- Automatic updates from GitHub Releases.
