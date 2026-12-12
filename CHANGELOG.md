# Changelog

All notable changes to Strata. Each release lists what a user would notice; work in progress goes under Unreleased.

## Unreleased

- Development: `npm test` runs the engine tests and `npm run test:e2e` runs the Electron flows; both run on Ubuntu and Windows for every pull request (roadmap F0.2). No change to the app itself.
- Generative AI preferences now have an Image backend and a Text backend. New backends: Google Gemini (image editing and text), Anthropic Claude (text) and a local LLM server such as Ollama or LM Studio (text). Preferences shows what each backend can do, and a feature the chosen backend cannot do now says which backends can (roadmap P4.5).
- The default OpenAI image model is now `gpt-image-2`, because OpenAI shut down `gpt-image-1` in October 2026.
- Layers panel: Layer Cleanup (broom button at the bottom of the panel) deletes empty layers and renames layers by their content, for the whole document or the selected layers, in one undoable step. New panel menu option Show Layer Size shows how much memory each layer uses. Renaming a Smart Object in the Layers panel now renames its contents too, and a Smart Object can be renamed from its contents tab (right-click the tab) (roadmap P1.18).
- Development: the command, panel and dialog code is split into one file per menu area, panel and dialog (roadmap F0.3). No change to the app itself.

## 0.3.0 (2026-10-31)

- Photoshop-style editor with layers, masks, styles, selections, brushes, PSD open and save, adjustments, filters, Liquify, retouching tools, on-device AI selection and removal, Generative Fill and Expand, Pen and paths, Smart Objects and Smart Filters, artboards, Actions, Timeline, Camera Raw Filter, Puppet/Perspective/Warp and Neural Filters.
- Automatic updates from GitHub Releases.
