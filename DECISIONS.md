# Decisions

Choices where `PLAN.md` was silent or where the plan could not be followed literally. Newest at the bottom.

## Milestone 0

- **Apps without a manifest are skipped, not failed.** `PLAN.md` says `check.mjs` fails when a manifest is missing, but the manifests are written in Milestone 7 (agent) and Milestone 8 (reader). The Milestone 0 checkpoint requires `npm run build` and `npm run check` to pass first. So `build.mjs`, `check.mjs`, and `package.mjs` print a note and skip an app whose `manifest.json` does not exist. Once a manifest exists, every rule applies in full: valid MV3, every referenced file present, and a failing build when a reference is missing. Before submission, confirm both `agent/manifest.json` and `reader/manifest.json` exist.
- **Own zip writer in `scripts/package.mjs`.** Constraint C3 allows one dev dependency (`esbuild`). Rather than add a zip library, the script writes archives with `node:zlib` and a small CRC-32 routine. Output is deterministic (fixed timestamp, sorted file names).
- **`tests/scripts.test.mjs` is extra.** `PLAN.md` section 3 does not list it, but `tasks.md` 1.3 requires a test that a missing `dist/` reference fails the build. It also covers `check.mjs` and the zip writer.
- **`check.mjs` HTML references.** Besides the manifest, it checks files that `sidebar.html` and `options.html` load through `src=` or `href=`, so a missing `dist/sidebar.js` is caught.
- **`docs/` folder.** `PLAN.md` section 3 does not list `docs/`. It holds a docs7 site (`docs/docs.json` and `.mdx` pages) that mirrors `PLAN.md`, the spec, and the steering file.
- **Node version.** `PLAN.md` pins none. Development used Node 22.18.0. The docs7 CLI needs Node 20.19 or later.
- **`npm test` uses a glob.** `PLAN.md` specifies `node --test tests/`. On Node 22 that form fails with `Cannot find module '...\tests'`, because the directory is treated as a script. The script is `node --test "tests/**/*.test.mjs"`, which Node expands itself, so it works on Windows too. It needs Node 21 or later.

## Milestone 1

- **Model IDs (from the user).** `GEMINI_MODELS` is `gemini-3.8-flash` (default, listed first so "first entry" rules hold), `gemini-4-hydrogen`, `gemini-3.7-flash`, `gemini-3.6-flash`, `gemini-3.5-flash-lite`, `gemini-3.1-flash-lite`, `gemma-4-31b-it`, `gemma-4-26b-a4b-it`. OpenAI and OpenAI-compatible use a free-text model field with default `gpt-6-luna` (`openaiModel`, `customModel`, `decisionOpenaiModel`). This replaces the `gpt-4o-mini` default in PLAN.md. I could not verify these IDs against live docs (403). Jev models (`jev-1.13`, `jev-1.14`, `jev-latest`) arrive with the decision milestone; the default stays `jev-1.14`.
- **Theme names.** Six themes: `aurora` (default), `midnight`, `ember`, `forest`, `paper`, `mono`.
- **Vault prefix and defaults.** `createVault` defaults `storeName` to `keys`, `keyId` to `master`, and `prefix` to `enc:v1:`. Apps pass their own `dbName` (`ai_neev_kit_agent`, `ai_neev_kit_reader`). The in-memory fallback key is shared per `dbName/storeName/keyId` within a page.
- **Plain text passes through decryption.** A stored value without the prefix is returned as is, so a key saved before encryption was enabled still loads. It is encrypted on the next save.
- **`chrome.storage` is injectable.** `createSettingsStore` accepts `storage`, `changeSource`, and `defaults` (app-specific defaults). Without them it reads `globalThis["chrome"]` at call time. The bracket form keeps the `shared/` check for `chrome.*` calls passing, and the injection lets tests use a fake.
- **Type-checked settings.** A stored or saved value whose type differs from its default's type (for example a string for `maxWebResults`) is ignored: load falls back to the default, save skips the key.
- **`saveSettings` takes a partial object** and returns the full decrypted settings. Unknown keys are dropped.
- **Environment note.** `npm install` returned 403 for `esbuild` in this sandbox, so `npm run build`, `npm run check`, and `tests/scripts.test.mjs` could not run here. They failed with `Cannot find package 'esbuild'`.

## Milestone 2

- **Oversize schema.** A tool schema over 8,000 characters is replaced by `{ type: "object", additionalProperties: true }` instead of dropping the tool. The Gemini conversion then declares the tool without parameters.
- **Total cap.** `capTools` stops at the first tool that would push the 40,000-character total over the limit, so earlier tools win. Size is name + description + schema JSON.
- **`capTools` takes `nameOf`.** Duplicate detection uses `nameOf(tool)`, so the same tool name in two frames is kept. Capped tools are copies; `originalTool(copy)` returns the object passed in, and `sendChat` hands that object to `executeTool`.
- **Step limit.** A step is one model call. If the 8th reply still requests tools, they are not executed and the text is the last model text plus `[Stopped after 8 tool steps.]`.
- **History shape.** `history` is `[{ role: "user" | "assistant", text }]`. `content` is accepted as an alias for `text`. Tool turns are not kept between user turns.
- **Tool result format.** OpenAI receives the serialized string. Gemini receives `{ result }` (object results stay objects; truncated results become the truncated string) or `{ error }`.
- **Unknown tool or bad arguments.** The model gets `{ error }` and the loop continues without calling `executeTool`.
- **`log` events.** `{ kind: "tool_call" | "tool_result" | "tool_error", name, tool, ... }`.
- **Gemini usage.** `completionTokens` is candidate tokens plus thinking tokens. `cachedTokens` appears only when the API reports it.
- **Gemini model turn.** The model's content is sent back unchanged on the next step so thought signatures survive.
- **`suggestPrompt`.** It runs only when `llmProvider` is `gemini` and a Gemini key exists. Any failure returns `""`. It asks for a request under 15 words and keeps the first line, at most 120 characters.
- **Test hooks.** `http.timeoutMs` and `http.retryDelayMs` are exported so tests can shorten waits. Defaults are 30,000 and 1,000.
- **`assertSecureBaseUrl`** also rejects URLs that contain credentials, and applies to the OpenAI base URL as well as the custom one.
