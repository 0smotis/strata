# Changelog

All notable changes to Strata. Each release lists what a user would notice; work in progress goes under Unreleased.

## Unreleased

- Development: `npm test` runs the engine tests and `npm run test:e2e` runs the Electron flows; both run on Ubuntu and Windows for every pull request (roadmap F0.2). No change to the app itself.
- Layer styles are complete (roadmap P1.1): Bevel & Emboss with Contour and Texture, Inner Glow, Satin and Pattern Overlay join the existing effects; every effect has Photoshop's full options (contours, noise, technique, range, jitter, gradient glows, gradient and pattern strokes, all five gradient styles); Stroke, Inner Shadow, Color Overlay, Gradient Overlay and Drop Shadow can be added more than once; Global Light; Blend If sliders, knockout, channel restrictions and the advanced blending options; a Styles pane with original presets and New Style…; Make Default and Reset to Default; Contour Editor; Global Light…, Hide All Effects, Show All Effects and Scale Effects… in Layer > Layer Style. All of it is saved to and read from PSD files, including Blend If.
- Generative AI preferences now have an Image backend and a Text backend. New backends: Google Gemini (image editing and text), Anthropic Claude (text) and a local LLM server such as Ollama or LM Studio (text). Preferences shows what each backend can do, and a feature the chosen backend cannot do now says which backends can (roadmap P4.5).
- The default OpenAI image model is now `gpt-image-2`, because OpenAI shut down `gpt-image-1` in October 2026.
- Development: the command, panel and dialog code is split into one file per menu area, panel and dialog (roadmap F0.3). No change to the app itself.

## 0.3.0 (2026-10-31)

- Photoshop-style editor with layers, masks, styles, selections, brushes, PSD open and save, adjustments, filters, Liquify, retouching tools, on-device AI selection and removal, Generative Fill and Expand, Pen and paths, Smart Objects and Smart Filters, artboards, Actions, Timeline, Camera Raw Filter, Puppet/Perspective/Warp and Neural Filters.
- Automatic updates from GitHub Releases.
