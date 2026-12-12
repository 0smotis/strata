# Changelog

All notable changes to Strata. Each release lists what a user would notice; work in progress goes under Unreleased.

## Unreleased

- Development: `npm test` runs the engine tests and `npm run test:e2e` runs the Electron flows; both run on Ubuntu and Windows for every pull request (roadmap F0.2). No change to the app itself.
- New tools (roadmap P1.2): Magnetic Lasso, Patch, Content-Aware Move, Background Eraser, Color Replacement, Pattern Stamp and Art History Brush, each in its Photoshop toolbar group with its options bar. Edit › Content-Aware Fill… now opens a workspace with a sampling area you can paint, a live preview, colour, rotation, scale and mirror adaptation, and output to the current, a new or a duplicate layer. New Edit › Content-Aware Scale (Alt+Shift+Ctrl+C).
- Generative AI preferences now have an Image backend and a Text backend. New backends: Google Gemini (image editing and text), Anthropic Claude (text) and a local LLM server such as Ollama or LM Studio (text). Preferences shows what each backend can do, and a feature the chosen backend cannot do now says which backends can (roadmap P4.5).
- Edit › Prompt to Edit (also on the task bar): type a change for the whole image, pick a model, and the result arrives as a generative layer, with no selection needed. Markup lets you draw on the image or place text notes to show where and what to change. Dynamic layer turns the result into an Intensity slider from the original to the full edit, in the task bar and the Properties panel. Needs OpenAI or Google Gemini set up in Preferences (roadmap P4.6).
- The default OpenAI image model is now `gpt-image-2`, because OpenAI shut down `gpt-image-1` in October 2026.
- Development: the command, panel and dialog code is split into one file per menu area, panel and dialog (roadmap F0.3). No change to the app itself.

## 0.3.0 (2026-10-31)

- Photoshop-style editor with layers, masks, styles, selections, brushes, PSD open and save, adjustments, filters, Liquify, retouching tools, on-device AI selection and removal, Generative Fill and Expand, Pen and paths, Smart Objects and Smart Filters, artboards, Actions, Timeline, Camera Raw Filter, Puppet/Perspective/Warp and Neural Filters.
- Automatic updates from GitHub Releases.
