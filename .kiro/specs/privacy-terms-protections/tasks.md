# Tasks

- [x] 1. `PRIVACY_AND_TERMS.md`: the "In short" list, 1.2 (no logs), 1.6 (not a fiduciary, controller or processor), and Part 2 rewritten to the new layout in the design. Effective date is the date of the change.
- [x] 1a. `THIRD_PARTY_NOTICES.md`: the licence text of each bundled open-source package, copied from `node_modules`. `scripts/package.mjs`: add `LICENSE`, `PRIVACY_AND_TERMS.md` and `THIRD_PARTY_NOTICES.md` to each zip. Tests in `tests/scripts.test.mjs`.
- [x] 2. `tests/privacy-and-terms.test.mjs`: new headings, a check for each clause by its key words, the processor check, and the updated age and governing-law checks. No date comparison.
- [x] 3. `docs/chrome-web-store.mdx`: the one-line listing text. `docs/DECISIONS.md`: an entry for this change, the decisions, and the trade-offs. `README.md`, `DISCLOSURE.md` and both user manuals: "installing or using". `README.md`, `docs/installation.mdx` and `docs/build-and-test.mdx`: downloading or loading a build means accepting, and the release-notes line.
- [x] 4. Run `npm run build`, `npm run check` and `npm test`.
- [ ] 5. Open the PR from `privacy-terms-protections` and wait for the GitHub Actions run to pass. Remind the owner that counsel should review the text before a public release or a store submission.
