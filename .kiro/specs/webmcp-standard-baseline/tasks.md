# Tasks

Each step passes `npm test` on its own, so the work can stop after any step.

## Win 1: report up to 10 items
- [x] 1. `agent/tool-check/parse.js`: `MAX_SUGGESTIONS = 10`, `MAX_REASONS = 10`. `agent/tool-check/prompt.js`: "at most 5 short suggestions" becomes "at most 10". Update the two tests in `tests/tool-check.test.mjs` that state 5 (use 14 suggestions and 13 reasons so the cut and the "more" counts are still exercised). `tests/docs-drift.test.mjs` reads the constants, so update `docs/limits.mdx` (rows for `MAX_SUGGESTIONS` and `MAX_REASONS`, and the "of the 5 above" wording on the short-card row), `docs/agent/tool-check.mdx` and `USER_MANUAL_AGENT.md` in the same step.

## Win 2: the saved baseline tool
- [x] 2. Re-read the spec text (the README "Best Practices" section and `ToolAnnotations` in `index.bs`) and the latest commit of `webmachinelearning/webmcp`. Confirm each of the 10 rules in the design, fix `SPEC_COMMIT` and `SAVED_ON`, and drop any rule whose wording cannot be confirmed.
- [x] 3. New `agent/tool-check/standard.js` as in the design: the data, `getStandardTools`, `isStandardTool`, `executeStandardTool`, and the refresh comment at the top.
- [x] 4. New `tests/tool-check-standard.test.mjs`: the tool is read-only with an empty schema; the result is the same on every call; the date format, the revision, rule length (at most 160), unique ids and a source on each rule (requirement 5.2, no comparison with today's date); the links include the four sources; an unknown name throws; the description does not repeat the system prompt.
- [x] 5. `agent/tool-check/run.js`: declare the tool next to the web tools, route it before the egress guard, and return `baseline`. `deps` gets the three new functions. Extend `tests/tool-check.test.mjs`: with web search off the tool list still holds this one tool, a call to it does not touch the web budget or the egress guard, `webToolCount` is unchanged, `hostsRead` is not affected, and `baseline` is null when the tool is not called.
- [x] 6. `agent/tool-check/prompt.js`: add the one sentence to `REVIEWER_INSTRUCTION`. Extend the prompt tests: the sentence names the tool, each source URL still appears once, and none of the forbidden terms or rule texts is in the instruction.
- [x] 7. A test that `buildToolsWithReport` (agent chat) and `buildReaderTools` (reader) do not contain `builtin_webmcp_standard`.

## Win 3: the card line
- [x] 8. `agent/tool-check/controller.js`: pass `baseline` to `store.save` and into the review state. `agent/tool-check/store.js`: keep `baseline` in `cleanRecord`, with a missing value read as `null`. Extend `tests/tool-check-store.test.mjs` (round trip, a record without `baseline`, a bad `baseline` becomes `null`).
- [x] 9. `agent/tool-check/view.js`: add the line after the standard line when `baseline` is set. `agent/tool-check/settings-section.js`: pass `record.baseline`. Extend `tests/tool-check-ui.test.mjs` and `tests/tool-check-settings-section.test.mjs`: the line shows when set, not when `null`, is set with `textContent`, and the standard line is unchanged.

## Docs, checks and PR
- [x] 10. Docs: `docs/agent/tool-check.mdx` (the baseline, the fallback role, the extra line, up to 10 items), `docs/DECISIONS.md` (the earlier "no copy of the rules" decision and why it changes), and, if a contributor needs it, how to refresh the rules. No exact rule counts.
- [x] 11. Run `npm run build`, `npm run check`, `npm test`. Fix anything the drift tests report.
- [ ] 12. Open the PR from `webmcp-standard-baseline`, and wait for the GitHub Actions run on the branch to pass before calling it done.
