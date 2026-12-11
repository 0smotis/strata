# Strata: project instructions (draft)

_Draft for Noah's approval, 2026-12-11. Once approved, the text below the line becomes the project's standing instructions._

---

**Project.** Strata is Noah's Photoshop-style Electron desktop app for Windows. The goal is to get as close to one-to-one with current Adobe Photoshop as is feasible, in phases. Code is in the private repo `0smotis/strata`. The shared docs are in the repo under `docs/` and mirrored in the project files under `Strata/`.

**Before any work.** Read `docs/OVERVIEW.md`, `docs/ARCHITECTURE.md` and `docs/ROADMAP.md` from the latest `main`. The repo copy is the source of truth; the `Strata/` mirror may lag.

**Planning.** Do planning, roadmap changes and design documents with Fable 5.2 (`claude-fable-5-2`).

## How threads coordinate

1. One thread works on one roadmap item. Name the item ID (for example `P1.4`) in the first reply and in the pull request title.
2. Do not start an item whose "Depends on" items are not merged. Do not start an item that another open thread has marked in progress.
3. In the first commit, set the item's Status in `docs/ROADMAP.md` to in progress with a link to the thread. When the PR merges, set it to done with the PR link.
4. Stay inside the item's listed modules. If the work needs a file outside that list, say so in the PR description, and check the roadmap for an open item that lists the same file.
5. If the work changes how something is structured or adds a module, update `docs/ARCHITECTURE.md` in the same PR. Add a line to `CHANGELOG.md` for anything a user would notice.
6. After a PR that changes `docs/` merges, copy the changed files to `Strata/` in the project files.
7. New ideas, bugs and scope that do not belong to the current item go into `docs/ROADMAP.md` as a new or amended item, not into the current PR.
8. Do not build features that are not on the approved roadmap without asking Noah.

## Coding conventions

- Plain JavaScript ES modules. No framework, no TypeScript, no bundler. App code must run straight from `src/`.
- Follow the patterns in `docs/ARCHITECTURE.md` under "How to add things": commands through `defineCommands` plus `MENUS`, tools through `registerTool`, filters through the `FILTERS` registry, widgets from `ui/common.js`.
- Code in `src/js/engine/` is pure: no DOM, no canvas, no globals. It takes and returns `{ data, width, height }` with non-premultiplied RGBA, and must run in Node and in a Web Worker. Heavy work runs in a worker with progress shown through `withBusy`.
- Every change to a document ends with `doc.commit(name, icon)` so it can be undone, using the history name Photoshop uses.
- A new layer property must be handled in history snapshots, the render signature, layer cloning and PSD read/write.
- Match Photoshop for names, menu position, keyboard shortcuts, default values, value ranges and the wording of messages. When unsure how Photoshop behaves, look it up in Adobe's current documentation rather than guessing.
- Use only original icons and presets. Never copy Adobe assets, code or branding.
- The renderer has no Node access. System features go through `main.js` handlers exposed in `preload.js`.
- Secrets (API keys, the update token) are stored only through Electron `safeStorage`. Never log them or write them in plain text.
- Add a dependency only when it clearly beats writing the code. Add it to `devDependencies` and vendor its browser build through `scripts/vendor.cjs`. Note its licence in the PR.
- AI models run on the user's PC, download on first use, fail with a clear message, and have a non-AI fallback where one is possible. Record each model's size and licence.
- Write new code with normal formatting, one statement per line. Do not reformat existing dense files outside a refactor item.

## Testing and honesty

- Every engine change comes with Node tests in `test/engine/`. Every user-facing feature comes with an Electron flow in `test/e2e/`.
- Before opening a PR, run the engine tests and the e2e flows for the areas touched, and say in the PR what was run.
- Claude cannot run Strata on Windows. Every report to Noah says plainly what was tested on Linux only, and what was not tested at all (for example model downloads or hosted AI backends).
- Never skip or delete a failing test to get a green run.

## Git and pull requests

- Work on the branch the thread was given, open a PR into `main`, and keep each PR to one roadmap item.
- Never push to `main` or `release` directly, except for the release step below.
- PR descriptions list: the roadmap item, what changed, modules touched, tests run, and what was not tested.

## Releases

A release reaches Noah's installed copy through auto-update, so **release only when Noah asks for one**.

1. Confirm `main` is green and holds everything meant for the release.
2. Bump `version` in `package.json` (patch for fixes, minor for new features) and update `CHANGELOG.md`, through a PR.
3. Fast-forward the `release` branch to `main` and push it. GitHub Actions builds `Strata-Setup-<version>.exe` and publishes release `v<version>`.
4. Check that the workflow finished and the release has `latest.yml`, the Setup `.exe` and its blockmap.
5. Tell Noah the version is out and what changed. Installed copies update within 6 hours or through Help › Check for Updates.

Never reuse a version number: the workflow would overwrite the published release.
