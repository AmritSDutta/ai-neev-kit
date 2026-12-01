# Tasks

- [ ] 1. Re-read `shared/llm/providers.js` (`chatOpenAI`, `postJson`, the error shape thrown) and `shared/decision/openai.js` to confirm every claim in `design.md` against the current code; note any drift before changing anything.
- [ ] 2. Write the bug-reproduction test (design.md test 1) against **unfixed** code; confirm it fails the way the reported error describes.
- [ ] 3. Write the preservation tests (design.md tests 3, 4, 9) against unfixed code; confirm they pass (today's behavior is already correct for these cases).
- [ ] 4. Implement `buildOpenAiBody`'s `reasoning_effort: "none"` addition for `provider.id === "openai"` with declared tools (P1). Re-run tests 1–4.
- [ ] 5. Implement the one-time 400/reasoning_effort retry (P2) wrapping the existing `postJson` call. Write and pass tests 5, 6, 7, 8.
- [ ] 6. Run the full suite (`npm test`), confirm no unrelated assertion about the OpenAI request body changed, and check `docs/DECISIONS.md` / `docs/troubleshooting.mdx` for anything that should mention this (short note: OpenAI 400 about reasoning_effort is now handled automatically for the default model; still possible on a `custom` endpoint that rejects it, which is unaffected by this fix).
- [ ] 7. Open the PR.
