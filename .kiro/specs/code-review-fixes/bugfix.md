# Bugfix Requirements Document

## Introduction

An independent high-level code review (2026-12-01, `CODE-REVIEW`, 11 findings) was checked against the code, finding by finding. Each claim was read in the source; nothing was run in a browser. Seven findings are confirmed as real defects or gaps and are fixed here. Four are partly or wholly not acted on, with the reason recorded in `design.md` ("Findings not acted on").

Review numbers are written as R1 to R11. File paths use the current layout (`PLAN.md` and `DECISIONS.md` now live in `docs/`).

Confirmed in the code:
- R2: `postJson` in `shared/llm/providers.js:49-56` builds its request with no `redirect` option. The only other caller of `fetchText`, `requestJson` in `shared/web/http.js:74`, sets `redirect: "error"`. The agent has `<all_urls>` host permission, so a redirect to another host would not be stopped by permissions, and a cross-origin redirect keeps custom headers such as `x-goog-api-key`.
- R8: `builtin_read_page` (`agent/sidebar.js`, `runRead`) and page tools (`runPage`) have no per-turn budget. Both tool loops run every call a model returns in one step (`shared/llm/providers.js:191-198` and `264-275`), up to 8 steps.
- R5: a frame with an opaque origin reports `"null"` (`agent/content.js:8-11`), so every such frame in a tab is one principal. `agent/guard.js` adds that string to `allowedOrigins` on "Always allow".
- R3: a page can post `TOOLS_CHANGED` envelopes. `shared/webmcp/content-client.js:28-39` forwards each one, and `agent/background.js:72-76` runs `scheduleBadge`, which is a 300 ms trailing debounce with no minimum gap, so a page that posts every 350 ms causes about three all-frame scans a second. `agent/sidebar.js` has the same pattern for the open panel. Also, content scripts can read `chrome.storage.local` by default, and the agent's content scripts never use it.
- R7: `shared/data/crypto.js:110-113` returns `""` when a value cannot be decrypted. `resolveKey` falls back to a per-context in-memory key when IndexedDB fails, and `saveSettings` then writes ciphertext under that key. Key creation is a read, then a separate write (`crypto.js:54-59`).
- R6: `docs/security.mdx` says requests go "only to the provider endpoints you configure" and that a model cannot change a page without approval. `builtin_calculate` (api.mathjs.org) and `builtin_define_word` (api.dictionaryapi.dev) are always on in both apps and are named in neither `DISCLOSURE.md`, the README safety section, nor the two settings notices. A tool the page marks `readOnlyHint: true` runs with no prompt.
- R1, R11, R9 (part): four places call the model IDs unverified; `docs/PLAN.md` gives the old `jev-ai.org` URL at two lines; `agent/manifest.json` says Chrome 116 while WebMCP needs Chrome 146 or later behind a flag ([developer.chrome.com guidance](https://developer.chrome.com/docs/modern-web-guidance/guides/webmcp/webmcp)), and the "no modelContext" message does not say so.

## Bug Analysis

### Current Behavior (Defect)

**LLM requests (R2)**
1.1 WHEN the model provider's endpoint answers a chat request with a redirect THEN the system follows it and re-sends the request body and the provider key header to the redirect target.

**Tool-call limits (R8)**
1.2 WHEN a model asks for many tool calls in one step THEN the system runs all of them, with no cap per step.
1.3 WHEN a model reads the page (`builtin_read_page`) or calls page tools repeatedly in one turn THEN the system runs every call, with no per-turn budget, each adding up to 12,000 characters to the next request.

**Frames and rescans (R5, R3)**
1.4 WHEN a tool comes from a frame whose origin is `"null"` and the user chooses "Always allow from this origin" THEN the system remembers `"null"` for the tab, and every later tool from any opaque-origin frame runs without a prompt.
1.5 WHEN a page posts tool-change messages every few hundred milliseconds THEN the system runs an all-frame scan for each one that passes the 300 ms debounce, with no limit on how often.
1.6 WHEN a content script of the agent runs THEN it can read `chrome.storage.local`, which it never needs.

**Vault (R7)**
1.7 WHEN a stored key cannot be decrypted THEN the settings page shows "not configured", the same as when no key was ever entered, and nothing says the key was lost.
1.8 WHEN IndexedDB is unavailable THEN the system encrypts new keys with a key held only in that page's memory and writes them to storage, so they cannot be read again after a restart or from another extension page.
1.9 WHEN two contexts create the master key at the same moment THEN one can encrypt under a key that the other then replaces.

**Messages and metadata (R9)**
1.10 WHEN a page has no `navigator.modelContext` THEN the system says "no modelContext was found", which reads as a page problem even when the cause is that Chrome is older than 146 or the WebMCP flag is off.

**Documentation (R1, R6, R11, R3)**
1.11 WHEN a reader reads `docs/DECISIONS.md` (the Gemini decision model entry), `docs/settings.mdx`, `docs/troubleshooting.mdx`, or the comment in `shared/data/settings.js` THEN the model IDs are called unverified, although the maintainer reports testing them by hand.
1.12 WHEN a reader reads `docs/security.mdx`, the two settings notices, `DISCLOSURE.md`, or the README safety section THEN they do not learn that math expressions and dictionary words go to api.mathjs.org and api.dictionaryapi.dev, and `docs/security.mdx` says a model cannot change a page without approval and that requests go only to endpoints the user configures.
1.13 WHEN a reader reads `docs/PLAN.md` (Jev adapter and criterion D3) or `.kiro/specs/ai-neev-kit/requirements.md` THEN the Jev endpoint is `https://jev-ai.org/api/v1/systemone/`, although the code uses `https://api.typesafe.ai/v1/systemone`.
1.14 WHEN a reader reads `docs/acceptance.mdx` row 2 THEN it says nobody has loaded the extensions in Chrome, which is out of date.

### Expected Behavior (Correct)

2.1 WHEN any model provider request is made THEN the system SHALL refuse redirects (`redirect: "error"`), set once inside `fetchText` so no caller can omit it, and SHALL NOT send the key or body to a redirect target.
2.2 WHEN a model returns more than 16 tool calls in one step THEN the system SHALL run the first 16 and answer each remaining call with an error result ("Too many tool calls in one step. This call was not run."), so every call still gets a response.
2.3 WHEN a turn makes more than 10 `builtin_read_page` calls or more than 20 page-tool calls THEN the system SHALL answer the extra calls with a budget error and SHALL NOT read the page or run the tool. The budgets start again each turn.
2.4 WHEN a tool comes from a frame whose origin is `"null"` THEN the system SHALL offer Allow once and Deny only, SHALL NOT remember `"null"` as allowed, and SHALL ask again for the next call.
2.5 WHEN tool-change messages arrive THEN the system SHALL start at most one scan per tab every 1,500 ms and SHALL still run one final scan after the last message.
2.6 WHEN the agent's service worker starts THEN the system SHALL set `chrome.storage.local` to `TRUSTED_CONTEXTS`, so content scripts cannot read it. A failure SHALL be ignored.
2.7 WHEN a stored key cannot be decrypted THEN the system SHALL tell the user "Your saved key could not be unlocked. Please enter it again." next to that key field, and SHALL NOT show it as never entered.
2.8 WHEN IndexedDB is unavailable in an extension page THEN the system SHALL NOT save keys, and SHALL show "Secure key storage is not available in this browser profile, so keys cannot be saved."
2.9 WHEN the master key is created THEN the system SHALL create it so that exactly one key is stored and every context uses that one.
2.10 WHEN a page has no `navigator.modelContext` THEN the system SHALL say that this page has no WebMCP or this Chrome does not offer it, and that WebMCP is a preview needing Chrome 146 or later with the `#enable-webmcp-testing` flag.
2.11 The four places in 1.11 SHALL say the model IDs were tested by hand by the maintainer (reported 2026-12-01) and not checked against provider documentation, and SHALL keep the earlier history.
2.12 `docs/security.mdx`, both settings notices, `DISCLOSURE.md`, and the README safety section SHALL name api.mathjs.org (the expressions) and api.dictionaryapi.dev (the word). `docs/security.mdx` SHALL say a model cannot change a page "through a tool the page marks as mutating", that "read-only" is the page's own claim (also as a tooltip on the tool list badge), that the on-page banner is best-effort, and that the extension is detectable by a page (accepted as S3).
2.13 `docs/PLAN.md` and `.kiro/specs/ai-neev-kit/requirements.md` SHALL carry a "superseded" pointer at each old Jev URL. `docs/acceptance.mdx` row 2 SHALL be updated with what the maintainer reports.

### Unchanged Behavior (Regression Prevention)

3.1 WHEN a provider answers normally (no redirect) THEN the system SHALL CONTINUE TO send the same URL, headers, body, retries, and timeouts, and keys SHALL CONTINUE TO stay out of URLs, errors, and logs.
3.2 WHEN a model makes up to 16 tool calls in a step THEN the system SHALL CONTINUE TO run them all, in order, with the 8-step limit and the existing web, decision, dictionary, and math budgets unchanged.
3.3 WHEN a tool comes from a frame with a normal origin THEN "Always allow from this origin" SHALL CONTINUE TO work for that tab only, and approvals, the origin checks before and after approval, and the read-only re-check SHALL CONTINUE TO behave as now.
3.4 WHEN the tools of a page change once THEN the panel and the badge SHALL CONTINUE TO refresh within about 300 ms to 1.5 s.
3.5 WHEN IndexedDB works THEN keys SHALL CONTINUE TO be encrypted with AES-GCM-256 under a non-extractable key, and values saved before this change SHALL CONTINUE TO decrypt.
3.6 `agent/manifest.json` SHALL CONTINUE TO say `minimum_chrome_version` `116` and keep `match_about_blank` and the `Symbol.for` install flag. `confirmToolCalls` SHALL CONTINUE TO exist in the agent defaults.
3.7 The sentence "Page text, your questions, and tool results are sent to the model provider you select." SHALL CONTINUE TO appear unchanged in both notices, `DISCLOSURE.md`, and the README (a test checks it).
