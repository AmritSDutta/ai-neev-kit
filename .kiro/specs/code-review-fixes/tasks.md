# Implementation Plan

Tests are `node --test` example tests with fakes. No new dependency. Each task ships on its own and keeps `npm test` green. Do them in order of risk; tasks 1 to 4 are the security items. Review numbers (R2 and so on) are in `bugfix.md`.

- [x] 1. Refuse redirects on model requests (R2)
  - [x] 1.1 Write a failing test: Gemini, OpenAI, and custom requests carry `redirect: "error"`, and a caller's `redirect: "follow"` is overridden. _Requirements: 1.1, 2.1_
  - [x] 1.2 Force `redirect: "error"` inside `fetchText` (`shared/web/http.js`). _Requirements: 2.1, 3.1_
  - [x] 1.3 Add the troubleshooting row for a base URL that redirects. _Requirement: 2.1_

- [x] 2. Budgets for page reads, page tools, and calls per step (R8)
  - [x] 2.1 Write failing tests: 17 calls in a step give 16 runs and one error response (Gemini and OpenAI, every call answered); 16 calls all run; the 11th page read and the 21st page-tool call fail; a new turn resets. _Requirements: 1.2, 1.3, 2.2, 2.3, 3.2_
  - [x] 2.2 Add `MAX_TOOL_CALLS_PER_STEP = 16` to both loops in `shared/llm/providers.js`. _Requirement: 2.2_
  - [x] 2.3 Add `agent/budget.js` and use it in `runRead` and `runPage` (`agent/sidebar.js`). _Requirement: 2.3_

- [x] 3. No "Always allow" for the opaque origin (R5)
  - [x] 3.1 Write failing tests: no Always button for `"null"`; two `"null"` calls ask twice after an `ALWAYS` answer; a normal origin still remembers it. _Requirements: 1.4, 2.4, 3.3_
  - [x] 3.2 Export `OPAQUE_ORIGIN` from `shared/webmcp/protocol.js`; hide the button in `shared/ui/approval.js`; skip remembering it in `agent/guard.js`. _Requirement: 2.4_

- [x] 4. Rescan limit and storage access level (R3)
  - [x] 4.1 Write failing tests for `nextRescanDelay` (first call, burst, quiet period, trailing run) and for `restrictStorageAccess` (right level; a failure is ignored). _Requirements: 1.5, 1.6, 2.5, 2.6_
  - [x] 4.2 Add `agent/rescan.js` and use it in `agent/background.js` and `agent/sidebar.js`. _Requirements: 2.5, 3.4_
  - [x] 4.3 Add `agent/storage-access.js` and call it on each service-worker start. _Requirement: 2.6_

- [x] 5. Vault hardening (R7)
  - [x] 5.1 Write failing tests: undecryptable value gives `{ ok: false }` and the unreadable list names the key; a value saved by the old code still decrypts; `requirePersistentKey` refuses to encrypt without IndexedDB; two concurrent key creations on a fake IndexedDB end with one key. _Requirements: 1.7, 1.8, 1.9, 2.7, 2.8, 2.9, 3.5_
  - [x] 5.2 `tryDecryptString`, `loadSettingsWithStatus`, and the unlock notice in `shared/ui/settings.js`. _Requirement: 2.7_
  - [x] 5.3 `requirePersistentKey` in `createVault`, set by both extension stores, with the message on Save. Adjust the tests that build the real stores. _Requirement: 2.8_
  - [x] 5.4 One-transaction master key creation in `loadFromIndexedDb`. _Requirement: 2.9_

- [x] 6. Clearer "no WebMCP" message (R9)
  - [x] 6.1 Write a test that the message mentions Chrome 146 and the flag; update `NO_MODEL_CONTEXT`, `docs/troubleshooting.mdx`, and the agent manual. Keep `minimum_chrome_version` at 116 and record why in `docs/DECISIONS.md`. _Requirements: 1.10, 2.10, 3.6_

- [x] 7. Tooling notes (R9)
  - [x] 7.1 Add `"engines": { "node": ">=21" }` to `package.json`. _Requirement: 3.1_
  - [x] 7.2 Add the `confirmToolCalls` comment in `agent/store.js`. _Requirement: 3.6_

- [x] 8. Documentation (R1, R3, R6, R11)
  - [x] 8.1 Model IDs: the four places, with the date and the "not checked against provider docs" wording. _Requirements: 1.11, 2.11_
  - [x] 8.2 `docs/security.mdx`: C7 wording, "read-only is the page's claim", the services, best-effort banner, detectability; tooltip on the tool list badge. _Requirements: 1.12, 2.12_
  - [x] 8.3 Both `legalNotice` strings, `DISCLOSURE.md`, and the README safety section name the dictionary and math services; the tested sentence is unchanged. _Requirements: 1.12, 2.12, 3.7_
  - [x] 8.4 Superseded pointers for the Jev URL in `docs/PLAN.md` (two places) and `.kiro/specs/ai-neev-kit/requirements.md`. _Requirements: 1.13, 2.13_
  - [x] 8.5 "Code review fixes" entry in `docs/DECISIONS.md`. _Requirement: 2.13_

- [ ] 9. Owner tasks (no code; the agent updates docs from the answers)
  - [ ] 9.1 Run the `docs/acceptance.mdx` checklist in a real Chrome and report which rows pass. Then update row 2 and the rest. _Requirement: 2.13_
  - [ ] 9.2 Confirm the date and scope of the hand testing of model IDs, and which "Not verified live" lines are now tested. _Requirement: 2.11_
  - [ ] 9.3 Decide on lint (a second dev dependency against C3) and on `match_about_blank`.
  - [ ] 9.4 Check tasks 3, 4, and 6 in Chrome: a sandboxed frame asks every time; a page that posts tool changes in a loop does not slow the tab; the new "no WebMCP" message appears on an ordinary page. _Requirements: 2.4, 2.5, 2.10_

- [ ] 10. Run `npm run build`, `npm run check`, and `npm test`; open the pull request(s) and confirm CI is green. _Requirements: 3.1 to 3.7_
