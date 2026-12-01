# Implementation Plan

Tests are `node --test` example tests, written before the code. New code goes in new files under `agent/tool-check/`; existing files change only where `design.md` lists them. No new dependency.

- [ ] 1. Read the standard again and fix the plan
  - [ ] 1.1 Read <https://developer.chrome.com/docs/ai/webmcp>, its "Best practices" and "Creating security-minded tools" pages, and <https://webmachinelearning.github.io/webmcp/> again (the fetch tool got HTTP 403, so read them in a browser, or through the specification repository). Note any rule in `design.md` that they contradict, and any that they add. _Requirements: "The standard the check follows"_
- [ ] 2. Foundations
  - [ ] 2.1 Tests for `limits.js`, `text.js`, and `patterns.js`: leading verb of `get_order_status`, `finalizeCart`, `delete-note`; schema walk depth and node caps; hidden-character detection; `excerpt` and `cut`. _Requirements: 6.2_
  - [ ] 2.2 Write the three files.
- [ ] 3. Danger rules
  - [ ] 3.1 Tests with the standard's examples (`search-web`, `search-dresses`, `finalizeCart`) and a positive and a negative case for each of the six rules. _Requirements: 4_
  - [ ] 3.2 Write `danger-rules.js`.
- [ ] 4. Quality rules
  - [ ] 4.1 Tests: a positive and a negative case for each of the twelve rules, including the near misses. _Requirements: 3_
  - [ ] 4.2 Write `quality-rules.js`.
- [ ] 5. Scoring and `checkTools`
  - [ ] 5.1 Tests: bands, rounding, list rules, grouping, ranking, the caps (5 suggestions, 5 reasons, 110 and 80 characters), the "N more" counts, danger hides the score, determinism, the input is not modified, the bounds. _Requirements: 2.2, 3, 4, 6_
  - [ ] 5.2 Write `score.js` and `index.js`.
- [ ] 6. The card
  - [ ] 6.1 Tests with the fake DOM: contents for each verdict, hostile text stays text, links, footer, **Close**, replacing the card, no `innerHTML`. _Requirements: 5_
  - [ ] 6.2 Write `view.js` and `tool-check.css` (theme variables only, no `url()`).
- [ ] 7. The button and the wiring
  - [ ] 7.1 Tests: the controller (disabled with no tools or a paused tab, with the right tooltip; enabled otherwise; stale card removed; focus moves), the header order in `agent/sidebar.html`, the call from `showTools`. Update the header test in `tests/agent.test.mjs`. _Requirements: 1, 5.6, 9_
  - [ ] 7.2 Write `controller.js`. Edit `agent/sidebar.html` and `agent/sidebar.js` as listed in `design.md`, and nothing else.
- [ ] 8. Demo page
  - [ ] 8.1 `public/tool-check-demo.html` and `public/js/tool-check-demo.js`: a good, a sloppy, and a risky tool set, chosen by a link, using the existing polyfill. Test that the page loads nothing remote and has no inline script, as the other demo pages are tested. _Requirements: 8_
- [ ] 9. Documentation
  - [ ] 9.1 `docs/agent/tool-check.mdx` (every rule, its severity, and the part of the standard it follows; the two sources), the navigation, `docs/agent/side-panel.mdx`, `USER_MANUAL_AGENT.md`, one step in the README, and the new limits in `docs/limits.mdx` with their entries in `tests/docs-drift.test.mjs`. A `docs/DECISIONS.md` entry with the choice of a deterministic check, the two findings, and the later rules. _Requirements: 8_
- [ ] 10. Final check
  - [ ] 10.1 `npm run build`, `npm run check`, `npm test`, and CI green. _Requirements: 7, 9_
  - [ ] 10.2 Owner: open `public/tool-check-demo.html` and a real WebMCP site in Chrome, run the check on each, and say which results look wrong. Tune the thresholds and word lists from that. _Requirements: all_
