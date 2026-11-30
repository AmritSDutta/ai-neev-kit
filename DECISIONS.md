# Decisions

Choices where `PLAN.md` was silent or where the plan could not be followed literally. Newest at the bottom.

## Milestone 0

- **Apps without a manifest are skipped, not failed.** `PLAN.md` says `check.mjs` fails when a manifest is missing, but the manifests are written in Milestone 7 (agent) and Milestone 8 (reader). The Milestone 0 checkpoint requires `npm run build` and `npm run check` to pass first. So `build.mjs`, `check.mjs`, and `package.mjs` print a note and skip an app whose `manifest.json` does not exist. Once a manifest exists, every rule applies in full: valid MV3, every referenced file present, and a failing build when a reference is missing. Before submission, confirm both `agent/manifest.json` and `reader/manifest.json` exist.
- **Own zip writer in `scripts/package.mjs`.** Constraint C3 allows one dev dependency (`esbuild`). Rather than add a zip library, the script writes archives with `node:zlib` and a small CRC-32 routine. Output is deterministic (fixed timestamp, sorted file names).
- **`tests/scripts.test.mjs` is extra.** `PLAN.md` section 3 does not list it, but `tasks.md` 1.3 requires a test that a missing `dist/` reference fails the build. It also covers `check.mjs` and the zip writer.
- **`check.mjs` HTML references.** Besides the manifest, it checks files that `sidebar.html` and `options.html` load through `src=` or `href=`, so a missing `dist/sidebar.js` is caught.
- **`docs/` folder.** `PLAN.md` section 3 does not list `docs/`. It holds a docs7 site (`docs/docs.json` and `.mdx` pages) that mirrors `PLAN.md`, the spec, and the steering file.
- **Node version.** `PLAN.md` pins none. Development used Node 22.18.0. The docs7 CLI needs Node 20.19 or later.
- **`npm test` uses a glob.** `PLAN.md` specifies `node --test tests/`. On Node 22 that form fails with `Cannot find module '...\tests'`, because the directory is treated as a script. The script is `node --test "tests/**/*.test.mjs"`, which Node expands itself, so it works on Windows too. It needs Node 21 or later.
