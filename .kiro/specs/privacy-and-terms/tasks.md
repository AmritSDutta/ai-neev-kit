# Tasks

Each step passes `npm test` on its own.

## The document
- [x] 1. Re-read `DISCLOSURE.md`, `docs/security.mdx`, both manifests, and the settings pages' legal notices. List every fact Part 1 will state, and drop any that the code does not support.
- [x] 2. Write `PRIVACY_AND_TERMS.md` to the outline in the design: the summary, Part 1 (with the data-flow and storage tables and the Limited Use statement) and Part 2 (all clauses in requirement 3, including 3.5a, independent use). Effective date `2026-12-03` unless the merge date is different. Contact is the GitHub issues URL.

## The link
- [x] 3. Add the footer line to `agent/sidebar.html` and `reader/sidebar.html` (last child of the app container) to `agent/options.html` and `reader/options.html` (after the skeleton footer, which stays as it is), and to `reader/ontology.html` (last in the body, before the script). Add the two CSS rules to `shared/ui/theme.css`, outside the Kiro haunting block.

## Tests
- [x] 4. New `tests/privacy-and-terms.test.mjs` as in the design: the document against the manifests, the required clauses and headings, no compliance claims, the five links and their attributes, no script builds the link, the skeleton footer is unchanged, the Topics page's existing markup is unchanged, and the CSS uses variables only. No comparison with today's date.

## Store preparation
- [x] 5. Write `docs/chrome-web-store.mdx` (single purpose per extension, permission and host justifications, data-usage answers, no remote code, the policy URL, review risks, "not submitted") and list it in `docs/docs.json`. Extend the test so every manifest permission and host is on the page.

## Docs
- [x] 6. `README.md` (link), `DISCLOSURE.md` (one pointer sentence), both user manuals (one closing sentence and the link), `docs/security.mdx` (one sentence), `docs/DECISIONS.md` (the eight decisions and the reasons), and a note in `docs/contributing.mdx` that adding a host or permission means updating `PRIVACY_AND_TERMS.md` and `docs/chrome-web-store.mdx`.

## Checks and PR
- [x] 7. Run `npm run build`, `npm run check` and `npm test`. Fix anything the drift tests report.
- [ ] 8. Open the PR from `privacy-terms`, and wait for the GitHub Actions run on the branch to pass before calling it done. Remind the owner to have the document reviewed by a lawyer before a public release or a store submission.
