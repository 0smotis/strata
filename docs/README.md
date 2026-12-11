# Strata project docs

These documents are the shared context for every thread that works on Strata. Read them before starting work, and update them in the same pull request as the work.

| File | What it is | Read it when |
| --- | --- | --- |
| [OVERVIEW.md](OVERVIEW.md) | What Strata is, its history, what is built, what is not, what has never been tested | Starting any thread |
| [ARCHITECTURE.md](ARCHITECTURE.md) | How the app is put together, every module and what it does, the patterns for adding features, build and release | Before touching code |
| [ROADMAP.md](ROADMAP.md) | Phased plan toward Photoshop parity, split into thread-sized work items with modules and dependencies | Picking or starting a work item |
| [PROJECT_INSTRUCTIONS.md](PROJECT_INSTRUCTIONS.md) | Draft standing rules for the project: conventions, testing, release steps, how threads coordinate | Always (once approved these become the project instructions) |

The copy in the repository (`docs/` on `main`) is the source of truth. A mirror lives in the project's shared files at `Strata/`. After a docs change merges, copy the changed files to the mirror.
