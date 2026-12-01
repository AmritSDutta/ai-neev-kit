# Implementation Plan

Tests are `node --test` example tests with fakes, written before the code. New code goes in new files under `agent/tool-check/`; existing files change only where `design.md` lists them. No new dependency.

- [ ] 1. The prompt
  - [ ] 1.1 Tests: both URLs appear exactly, from one constant; the instruction says to read the current pages and to treat the data as untrusted; the tool data sits in `<tool-data>`; a `</tool-data>` in a description cannot end the block; the cap of 100 tools and the field caps. _Requirements: 2.2, 2.3, 2.6_
  - [ ] 1.2 Write `prompt.js`.
- [ ] 2. Reading the reply
  - [ ] 2.1 Tests for `parseReview` with the cases in `design.md`. _Requirements: 3.1, 3.2, 3.6_
  - [ ] 2.2 Write `parse.js`.
- [ ] 3. Running the review
  - [ ] 3.1 Tests with a fake `sendChat`: only web tools are offered (none when web search is off) and never a page tool or `builtin_read_page`; empty history; the two hosts run without approval and other hosts ask; the signal is passed; the standard is "read" only from a real fetch; no model ready gives the Settings message; a late result is dropped. _Requirements: 2, 3.5_
  - [ ] 3.2 Write `run.js`.
- [ ] 4. The card
  - [ ] 4.1 Tests with the fake DOM: each verdict, hostile text stays text, the standard line, links, footer, **Close**, replacement, the unreadable-reply card, no `innerHTML`. _Requirements: 3, 4_
  - [ ] 4.2 Write `view.js` and `tool-check.css` (theme variables only, no `url()`).
- [ ] 5. The button and the wiring
  - [ ] 5.1 Tests: the controller (disabled, busy, cancel, stale removal, focus), the header order in `agent/sidebar.html`, the call from `showTools`, and a source scan of `agent/tool-check/`. Update the header test in `tests/agent.test.mjs`. _Requirements: 1, 4.5, 6_
  - [ ] 5.2 Write `controller.js`. Edit `agent/sidebar.html` and `agent/sidebar.js` as listed in `design.md`, and nothing else.
- [ ] 6. Demo page
  - [ ] 6.1 `public/tool-check-demo.html` and `public/js/tool-check-demo.js`: a good, a sloppy, and a risky tool set, chosen by a link, using the existing polyfill. Test that the page loads nothing remote and has no inline script, as the other demo pages are tested.
- [ ] 7. Documentation
  - [ ] 7.1 `docs/agent/tool-check.mdx`, the navigation, `docs/agent/side-panel.mdx`, `USER_MANUAL_AGENT.md`, one README step, the new limits in `docs/limits.mdx` and the drift test, and a `docs/DECISIONS.md` entry (why a model call decides, why the extension holds no rules, and the reviewer-can-be-attacked risk). _Requirements: 7_
- [ ] 8. Final check
  - [ ] 8.1 `npm run build`, `npm run check`, `npm test`, and CI green. _Requirements: 5_
  - [ ] 8.2 Owner: with a model key and web search on, run the check on `public/tool-check-demo.html` and on a real WebMCP site. Say which results look wrong, and I will tune the instruction wording. _Requirements: all_
