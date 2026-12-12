# Changelog

All notable changes to Strata. Each release lists what a user would notice; work in progress goes under Unreleased.

## Unreleased

- New adjustment layers from Photoshop 2026: Light (Exposure, Contrast, Highlights, Shadows, Whites, Blacks, with Legacy versions that work like Brightness/Contrast), Color and Vibrance (white balance eyedropper, Temperature, Tint, Vibrance, Saturation), Clarity and Dehaze, and Grain (Amount, Size, Roughness). Find them in Layer › New Adjustment Layer, the Layers panel's adjustment button and the Adjustments panel, where Light takes the place of Brightness/Contrast. They are kept when saving a PSD; other apps see a Curves or Brightness/Contrast layer in their place (roadmap P1.12).

- Development: `npm test` runs the engine tests and `npm run test:e2e` runs the Electron flows; both run on Ubuntu and Windows for every pull request (roadmap F0.2). No change to the app itself.
- Generative AI preferences now have an Image backend and a Text backend. New backends: Google Gemini (image editing and text), Anthropic Claude (text) and a local LLM server such as Ollama or LM Studio (text). Preferences shows what each backend can do, and a feature the chosen backend cannot do now says which backends can (roadmap P4.5).
- The default OpenAI image model is now `gpt-image-2`, because OpenAI shut down `gpt-image-1` in October 2026.
- Development: the command, panel and dialog code is split into one file per menu area, panel and dialog (roadmap F0.3). No change to the app itself.

## 0.3.0 (2026-10-31)

- Photoshop-style editor with layers, masks, styles, selections, brushes, PSD open and save, adjustments, filters, Liquify, retouching tools, on-device AI selection and removal, Generative Fill and Expand, Pen and paths, Smart Objects and Smart Filters, artboards, Actions, Timeline, Camera Raw Filter, Puppet/Perspective/Warp and Neural Filters.
- Automatic updates from GitHub Releases.
