# Implementation Plan

- [x] 1. `git mv` both files into `docs/` and add `docs/.mintignore`. _Requirements: 1, 3_
- [x] 2. Rewrite references with one script and review the diff: root documents, `.kiro/steering`, every spec, `docs/` pages, the three script messages, and mentions inside the two moved files (including the layout tree in `docs/PLAN.md`). _Requirements: 2_
- [x] 3. Add a "Moved to docs/" entry at the end of `docs/DECISIONS.md`. _Requirement: 2.4_
- [x] 4. Search for any remaining reference that points to the root, and check the README links by hand. _Requirements: 2.6, 1.4_
- [x] 5. Run `npm run build`, `npm run check`, and `npm test`. Open the pull request and confirm the CI run is green and git shows both files as renames. _Requirements: 4_
- [ ] 6. (Owner) If the docs site is deployed from `docs/`, check the preview or the next deploy still builds. _Requirement: 3_
