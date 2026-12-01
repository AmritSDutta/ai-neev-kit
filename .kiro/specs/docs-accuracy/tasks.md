# Implementation Plan

Each task is one pull request or part of one. Every task updates `audit.md` for the pages it touches. Documents only, plus the drift test and exporting a constant where the test needs it. If a page and the code disagree and the code looks wrong, write a finding and describe the code as it is.

- [x] 1. Audit record and drift test
  - [x] 1.1 Create `audit.md` with one row per covered document, and the findings D1 to D7 from `design.md`. _Requirements: 1.2_
  - [x] 1.2 Write `tests/docs-drift.test.mjs` with the seven checks. Run it first and confirm it fails on the known gaps (D2 limits, D5 README tools, D6 source lines). _Requirements: 8.2, 8.3_
  - [x] 1.3 Export the few limit constants the test needs and does not yet get from the code. No export was needed: the test reads the constants from the source files. _Requirement: 9.1_

- [x] 2. Decision models (the reported page)
  - [x] 2.1 Rewrite the Gemini section of `docs/decision-models.mdx` from `shared/decision/gemini.js` and `common.js` (D1). _Requirements: 2.1_
  - [x] 2.2 Re-check the Jev and OpenAI sections the same way, and the intro. _Requirement: 2.3_
  - [x] 2.3 Make every other mention of the Gemini decision model agree: `docs/settings.mdx`, `docs/agent/settings.mdx`, `docs/reader/settings.mdx`, `docs/troubleshooting.mdx`. _Requirement: 2.2_

- [x] 3. Limits (D2)
  - [x] 3.1 Add every missing cap and timeout to `docs/limits.mdx`, grouped by area, with where it applies. _Requirement: 3.1_
  - [ ] 3.2 Check every number on other pages against that table. _Requirement: 3.2_

- [ ] 4. Getting started pages: `index`, `quickstart`, `installation`, `build-and-test`, `troubleshooting`. Add a `Source:` line to `index`. _Requirements: 1.3, 4.1_

- [ ] 5. Concepts and architecture: `concepts`, `how-it-works`, `architecture`, `shared-library`. Check the diagrams and the file lists against the code. _Requirements: 4.2, 4.8_

- [ ] 6. Agent pages: the nine pages under `docs/agent/`. Include the budgets, the `null` origin rule, the rescan limit, and `builtin_read_page`. _Requirements: 4.3, 4.7_

- [ ] 7. Reader pages: the nine pages under `docs/reader/`. Include formatted replies, notes, pause, and the banner. _Requirements: 4.4, 4.7_

- [ ] 8. Shared reference: `web-research`, `dictionary`, `math`, `webmcp`, `settings`. Include the unlock notice and the vault rules. _Requirements: 4.5, 4.7_

- [ ] 9. Demo, safety, and quality: `playground`, `security`, `limits`, `testing`, `acceptance`, `kiro-workflow`. Leave the statements that need the maintainer (task 11) marked. _Requirements: 4.6_

- [ ] 10. README (D5)
  - [ ] 10.1 Update as in `design.md`: one home per fact, a per-extension feature list, CI, and links. Started: the agents section, the Developing pointers, and the layout and tools links are done; `docs/contributing.mdx` is new. _Requirements: 0, 5.1, 5.3_
  - [ ] 10.2 Update "Known limits" once task 11 has the maintainer's report. _Requirement: 5.2_

- [ ] 11. Maintainer input (no code)
  - [ ] 11.1 Report what was run in a real Chrome, on what date, and which rows of `docs/acceptance.mdx` passed. The agent then updates `docs/acceptance.mdx`, the README, `DISCLOSURE.md`, `KIRO_USAGE.md`, and `SUBMISSION.md` (D3). _Requirements: 5.2, 7.1_
  - [ ] 11.2 Confirm what in D1 was wrong in the page, if it differs from what the code check found. _Requirement: 2.1_

- [ ] 12. User manuals, disclosure, and steering
  - [ ] 12.1 Check both manuals against the source with the bold-label method, and fix them. _Requirements: 6.1, 6.2_
  - [ ] 12.2 `DISCLOSURE.md`, `KIRO_USAGE.md`, `SUBMISSION.md`: statements about what the software does and what was tested. _Requirements: 7.1, 7.2_
  - [ ] 12.3 Rewrite "Docs sync" in `.kiro/steering/project.md`; add the two helper scripts or remove the sentence naming them (D7). Fix the `docs/reader.mdx` reference in `docs/DECISIONS.md` (D4). _Requirements: 8.1, 1.4_

- [ ] 13. Final check
  - [ ] 13.1 Run `npm run build`, `npm run check`, and `npm test`, including the drift test, and confirm CI is green. _Requirement: 9.2_
  - [ ] 13.2 The owner runs `npx @upstash/docs7 dev` from `docs/`, opens a few pages, and confirms there are no errors. _Requirement: 9.3_
  - [ ] 13.3 List the findings from `audit.md` that need a bugfix spec.
