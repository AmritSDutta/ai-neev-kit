# Requirements: Move PLAN.md and DECISIONS.md into docs/

## Introduction

`PLAN.md` (the original requirements, 1,070 lines) and `DECISIONS.md` (every choice the plan left open, 466 lines) are long working records. They sit in the repository root next to `README.md`, `LICENSE`, and the submission documents, which are the files a first-time reader looks for. Moving the two working records into `docs/` leaves the root for those files.

`DISCLOSURE.md`, `KIRO_USAGE.md`, and `SUBMISSION.md` stay in the root. `.kiro/` stays for Kiro's own files only.

The two files are mentioned in 52 files (docs pages, specs, steering, scripts, the README, and the other root documents), so the move is mostly a matter of keeping every reference correct.

## Requirements

### 1. The move
1.1 `PLAN.md` SHALL move to `docs/PLAN.md` and `DECISIONS.md` SHALL move to `docs/DECISIONS.md`.
1.2 The move SHALL use `git mv`, so file history follows the files.
1.3 The file contents SHALL NOT change, except for the path fixes in requirement 2.2.
1.4 No file named `PLAN.md` or `DECISIONS.md` SHALL remain in the root.

### 2. References stay correct
2.1 Every reference to either file in the repository SHALL point to its new location. This covers: `README.md`, `DISCLOSURE.md`, `KIRO_USAGE.md`, `SUBMISSION.md`, `.kiro/steering/project.md`, every spec under `.kiro/specs/`, every page under `docs/`, and the messages in `scripts/build.mjs`, `scripts/check.mjs`, and `scripts/package.mjs` (`see DECISIONS.md`).
2.2 References inside the two moved files (for example the repository layout in `PLAN.md`, and `DECISIONS.md` pointing at `PLAN.md`) SHALL be fixed too.
2.3 Links SHALL work from where they are written: the README links to `docs/PLAN.md`; the two moved files link to each other as `PLAN.md` and `DECISIONS.md`.
2.4 Prose mentions such as "`PLAN.md` section 11" SHALL become `docs/PLAN.md` where a reader would need to find the file, and MAY stay as the short name inside a docs page that already says it is in `docs/`.
2.5 Steering and spec file includes of the form `#[[file:...]]` SHALL point to the new paths. (None exist today; the check is that none are broken.)
2.6 A search for `PLAN.md` and `DECISIONS.md` SHALL turn up no reference that points to the repository root.

### 3. The documentation site
3.1 `docs/` is the root of the Docs7 site (`docs/docs.json`, previewed with `docs7 dev docs`). The two moved files contain text such as `{requirements.md,design.md,tasks.md}` that the site's MDX parser may reject, and they are not meant to be published as pages.
3.2 Therefore `docs/.docs7ignore` SHALL list `PLAN.md` and `DECISIONS.md`, so they are neither processed nor published.
3.3 `docs/docs.json` SHALL NOT be changed. The two files are not added to the navigation.

### 4. Nothing else breaks
4.1 `npm run build`, `npm run check`, and `npm test` SHALL pass, and the CI workflow SHALL be green.
4.2 `npm run package` output (the two extension zips) SHALL be unchanged, since neither file is part of an extension.
4.3 `tests/reader.test.mjs` (which reads `DISCLOSURE.md`) SHALL still pass without edits.

### 5. Out of scope
5.1 `DISCLOSURE.md`, `KIRO_USAGE.md`, and `SUBMISSION.md` do not move.
5.2 No rewrite or trimming of the content of the two files.
5.3 No change to how the Docs7 site is hosted or deployed.
