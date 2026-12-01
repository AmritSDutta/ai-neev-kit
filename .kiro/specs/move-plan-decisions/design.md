# Design

## Steps
1. `git mv PLAN.md docs/PLAN.md` and `git mv DECISIONS.md docs/DECISIONS.md`.
2. Add `docs/.docs7ignore`:
   ```
   PLAN.md
   DECISIONS.md
   ```
   Source: the Docs7 CLI reference says an upload leaves out the files listed in `.docs7ignore` (or `.mintignore`) in the documentation folder. It does not say whether a deployment connected through GitHub reads the same file; that is checked by the owner (task 6).
3. Update references with a script, then review the diff by hand. One scripted pass, not an editor's find-and-replace over the whole tree, so the changes are listed and repeatable.
4. Search again and confirm nothing points to the root.

## How references are rewritten
Match whole-word `PLAN.md` and `DECISIONS.md` that are not already preceded by `docs/`.

| Where | Old | New |
| --- | --- | --- |
| `README.md` link | `[`PLAN.md`](PLAN.md)` | `[`docs/PLAN.md`](docs/PLAN.md)` |
| Other root documents, `.kiro/` steering and specs, scripts' messages | `PLAN.md`, `DECISIONS.md` | `docs/PLAN.md`, `docs/DECISIONS.md` |
| `docs/**/*.mdx` prose | `PLAN.md`, `DECISIONS.md` | `docs/PLAN.md`, `docs/DECISIONS.md` (the docs site does not link to them, so these stay plain code spans) |
| Inside `docs/PLAN.md` and `docs/DECISIONS.md` | mentions of the other file | the bare file name, since both are now in the same folder (links use `PLAN.md` and `DECISIONS.md`) |
| Repository layout in `docs/PLAN.md` | `PLAN.md` at the root | the new location in the tree |

Special cases to review by hand:
- **The layout tree in `docs/PLAN.md`** (around line 56) lists the repository structure. Update it so it matches the new layout.
- **`.kiro/steering/project.md`** says `PLAN.md` at the repo root holds the full spec. It must say `docs/PLAN.md`.
- **Historical text.** `DECISIONS.md` records decisions that mention `PLAN.md` by name. They are rewritten to the new path, because the file is the same file. A short entry is added at the end of `docs/DECISIONS.md` recording the move.
- **`docs/docs.json`** is untouched.

## Why `docs/` and not `.kiro/`
`.kiro/` is for Kiro's configuration and specs, and many file viewers hide dot-folders. `docs/` already holds project documentation. The two files are documentation, not tool configuration.

## Why not leave `DECISIONS.md` at the root
The scripts print `see DECISIONS.md` when an app has no manifest. Those three messages are updated to `docs/DECISIONS.md`, which is cheap, so the root can stay free of both files.

## Verification
- `grep -rnE "(^|[^/A-Za-z])(PLAN|DECISIONS)\.md"` over the tree, excluding `node_modules` and `.git`, lists every remaining bare mention. Each is either inside `docs/PLAN.md` or `docs/DECISIONS.md`, or in a docs page that is clearly about the `docs/` folder.
- `git status` shows both files as renames, not deletions plus additions.
- `npm run build`, `npm run check`, `npm test`, and the CI run all pass.
- Confirm `docs/.docs7ignore` exists and the two names are listed.

## Risks
- **Missed reference.** Mitigated by the final search. A missed prose mention is a wrong hint, not a broken build; a missed link in the README would be a dead link, so the README is checked by hand.
- **Docs7 site.** If the site deploys from `docs/`, the two files could be processed as pages without the ignore file, and `{...}` text in `PLAN.md` could fail the MDX parse. `.docs7ignore` prevents that for CLI uploads (documented). Whether a GitHub-connected deployment honors it is not documented, and `docs7` cannot be run from the authoring sandbox. The first real check is `docs7 dev docs` locally and the next deploy.
- **Old links.** Anyone with a link to `PLAN.md` on GitHub gets a 404 after the move. GitHub keeps no redirect for moved files. Acceptable for a small project; mention it in the PR.
