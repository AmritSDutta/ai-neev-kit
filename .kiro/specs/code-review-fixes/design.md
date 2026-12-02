# Design

Each section matches one task in `tasks.md`. Every change is small and local. Tests are `node --test` with fakes, as elsewhere in the repository, and no new dependency is added.

## Findings reviewed and the decision on each

| Review | Verdict | Reason |
| --- | --- | --- |
| R1 docs call model IDs unverified; no real-Chrome or live test | **Agree.** Docs reworded (task 8). The manual checklist and the optional live suite are not code work (task 9) | The four lines are in the code and docs as described. `docs/acceptance.mdx` row 2 is also stale. The maintainer's claim of hand testing is quoted with its date, not asserted by this spec |
| R2 chat requests follow redirects | **Agree.** Task 1 | Confirmed: `postJson` has no `redirect`, `requestJson` does. The agent has broad network reach (nine fixed API hosts, and content scripts on https and loopback pages; it was `<all_urls>` when this was written), so a redirect target is not blocked by permissions. A cross-origin redirect drops only `Authorization`, so `x-goog-api-key` and the body would follow. Trigger needs a 3xx from the provider's own host, so Medium stands |
| R3 `<all_urls>` surface (now narrowed to `https://*/*`, `http://localhost/*`, `http://127.0.0.1/*`, `http://[::1]/*`; see `docs/DECISIONS.md`) | **Partly agree.** Rescan limit and storage access level are done (task 4). Documentation is added (task 8). Dropping the install flag and `match_about_blank` are **not** done | The flag keeps re-injection idempotent when the service worker injects into open tabs, and the bridge's `postMessage` channel fingerprints the extension anyway, so dropping the flag gains nothing (`docs/DECISIONS.md` S3, already accepted). `match_about_blank` is pinned by a test and no evidence says it is unneeded, so removing it could break tools in blank frames; the maintainer decides |
| R4 duplicated side panels | **Agree it is a risk, but it is a refactor, not a bug.** Not in this spec | The two files share a skeleton and the cancellation rules. A pure-move refactor with no behavior change belongs in its own spec after this one lands, so the two do not overlap in `agent/sidebar.js` and `reader/sidebar.js` |
| R5 opaque origin `"null"` | **Agree.** Task 3 | Confirmed in `agent/content.js` and `agent/guard.js`. Chrome's reporting of `"null"` for sandboxed frames has not been checked in a browser, so the fix protects against it without depending on it |
| R6 wording stronger than the code; math and dictionary unnamed | **Agree, and wider than the review says.** Task 8 | `DISCLOSURE.md` and the README safety section do not name the two services either, not only the notices and `docs/security.mdx`. A setting to turn each tool off would be a feature and is left out |
| R7 vault failures | **Agree.** Task 5 | All three claims are confirmed in `shared/data/crypto.js` and `shared/data/settings.js` |
| R8 no per-turn cap on page reads and page tools | **Agree, with one correction.** Task 2 | A cap per step must still answer every call: OpenAI needs a `tool` message for each `tool_call_id`, and Gemini a `functionResponse` for each call. Excess calls get an error result instead of being dropped |
| R9 `engines`, lint, `confirmToolCalls`, Chrome minimum | **Partly agree.** `engines` and the better message are done (tasks 6, 7). Lint, removing `confirmToolCalls`, and raising the minimum are **not** done | Lint adds a second dev dependency, which rule C3 forbids, and cannot be installed in the authoring sandbox: the maintainer decides. `confirmToolCalls` is listed in `docs/PLAN.md`, documented as inert in four places, and pinned by tests, so a code comment is enough. Raising the minimum would block users who only want page reading, web search, dictionary, and math, which work without WebMCP; the message is the right fix |
| R10 `settings.js` size; notes race | **Agree with the review: no action** | Long but linear. The notes race needs two writes within milliseconds from one user, and the star button already disables itself while saving |
| R11 `PLAN.md` names the old Jev URL | **Agree.** Task 8 | Confirmed at two lines in `docs/PLAN.md`, and one live requirement in `.kiro/specs/ai-neev-kit/requirements.md`. Older bugfix specs describe the bug as it was and stay unchanged |

## Task 1: Refuse redirects on model requests (R2)
- In `shared/web/http.js`, `fetchText` calls `fetch(url, { ...init, redirect: "error", signal })`. The option is forced after `init`, so no caller can override it. `requestJson` already passes the same value.
- `postJson` in `shared/llm/providers.js` needs no change.
- A base URL that redirects (for example `/v1` to `/v1/`) now fails with the generic "request failed" text. `docs/troubleshooting.mdx` gets one row: use the final address, without a redirect.
- Tests: Gemini, OpenAI, and custom requests carry `redirect: "error"` (pattern: `tests/math.test.mjs:29`); a caller passing `redirect: "follow"` still gets `"error"`.

## Task 2: Budgets for page reads and page tools (R8)
- `shared/llm/providers.js`: `MAX_TOOL_CALLS_PER_STEP = 16`. In both loops, the call at index 16 or later is not run. It gets `{ error: "Too many tool calls in one step. This call was not run." }` as its response (Gemini `functionResponse`, OpenAI `tool` message), and a `tool_error` log event.
- `agent/sidebar.js`: `runRead` and `runPage` are created inside `runTurn`, so counters in their closures reset every turn. `PAGE_READ_BUDGET = 10` and `PAGE_TOOL_BUDGET = 20`, exported from a small pure module (`agent/budget.js`) so tests can import it without `chrome`. Over budget: throw `Page read budget exceeded for this turn.` or `Page tool budget exceeded for this turn.` before touching the page.
- Tests: 17 calls in one step give 16 runs and one error response for Gemini and OpenAI; the 11th page read and the 21st page-tool call fail; a new turn starts at zero; 16 calls in a step all run.

## Task 3: No "Always allow" for the `"null"` origin (R5)
- `shared/webmcp/protocol.js` exports `OPAQUE_ORIGIN = "null"`.
- `shared/ui/approval.js`: the "Always allow from this origin" button is not created when `details.origin === OPAQUE_ORIGIN`. A muted line says "This frame has no named origin, so each call asks."
- `agent/guard.js`: for `OPAQUE_ORIGIN`, skip the `allowedOrigins.has` shortcut and never `add` it, even if the bar returned `ALWAYS`. This also covers a caller that builds its own approval function.
- Tests: no Always button for `"null"` and one for a normal origin; two calls from `"null"` ask twice after an `ALWAYS` answer; a normal origin still remembers it.

## Task 4: Rescan limit and storage access level (R3)
- New `agent/rescan.js` exports `nextRescanDelay({ now, lastRun, debounceMs, minGapMs })`, a pure function: the later of the debounce and `lastRun + minGapMs - now`. Defaults: 300 ms debounce, 1,500 ms minimum gap, per tab. `agent/background.js` (`scheduleBadge`) and `agent/sidebar.js` (`scheduleRefresh`) use it and keep a trailing run, so the last change is never lost.
- New `agent/storage-access.js` exports `restrictStorageAccess(chromeLike)`, which calls `chrome.storage.local.setAccessLevel({ accessLevel: "TRUSTED_CONTEXTS" })` and ignores any failure. `agent/background.js` calls it each time the service worker starts. The API's persistence across restarts is not documented here, so it is called every start. The reader has no content script and is unchanged.
- Tests: the delay function (first call, burst, quiet period); `restrictStorageAccess` calls the API with the right level, and does not throw when it fails.

## Task 5: Vault (R7)
- **5.1 Unreadable keys.** `shared/data/crypto.js` adds `tryDecryptString(value)` returning `{ ok: true, value }` or `{ ok: false }`. `decryptString` calls it and still returns `""` on failure, so existing callers keep working. `createSettingsStore` adds `loadSettingsWithStatus()` returning `{ settings, unreadable: [keys] }`. `shared/ui/settings.js` uses it to show "Your saved key could not be unlocked. Please enter it again." under the key field instead of the "not configured" badge.
- **5.2 No saving on a volatile key.** `createVault({ requirePersistentKey })`. When true and IndexedDB fails, `getMasterKey` throws `Secure key storage is not available in this browser profile, so keys cannot be saved.` Both extension stores pass `true`. The default stays `false`, so the existing vault tests (Node, no IndexedDB) keep working. Tests that build the real stores use a vault with the option off or a fake IndexedDB. `shared/ui/settings.js` shows the thrown message on Save.
- **5.3 One master key.** `loadFromIndexedDb` first reads (fast path). If the key is missing, it generates a candidate key, then opens one `readwrite` transaction, reads again, and only if still missing stores the candidate, using IndexedDB request callbacks and no `await` inside the transaction so it does not auto-commit. Transactions on one store are serialized across contexts, so exactly one key wins and the loser reads it.
- Tests: wrong-vault ciphertext gives `{ ok: false }` and the status list names the key; `requirePersistentKey` refuses to encrypt when IndexedDB is missing; two concurrent `getMasterKey` calls against a fake IndexedDB end with one stored key and equal keys in both.

## Task 6: Clearer "no WebMCP" message (R9)
- `NO_MODEL_CONTEXT` in `shared/webmcp/page-runtime.js` becomes: "WebMCP is not available on this page: no modelContext was found. The page may not use WebMCP, or this Chrome does not offer it yet. WebMCP is a preview that needs Chrome 146 or later with the #enable-webmcp-testing flag." The version and flag come from [developer.chrome.com](https://developer.chrome.com/docs/modern-web-guidance/guides/webmcp/webmcp) and are what the preview needs now. If Chrome ships it without a flag, the text must be updated.
- `docs/troubleshooting.mdx` and the agent manual say the same. `agent/manifest.json` keeps `116`: the agent still reads pages, searches the web, looks up words, and calculates without WebMCP. `docs/DECISIONS.md` records this.
- Tests: no test pins the old text; add one that the new text mentions Chrome 146.

## Task 7: Tooling notes (R9)
- `package.json`: `"engines": { "node": ">=21" }`. This matches the README and CI (Node 22). npm only warns on a mismatch.
- `agent/store.js`: a comment above `AGENT_DEFAULTS` says `confirmToolCalls` is kept because `docs/PLAN.md` lists it, nothing reads it, and approval is always required (`agent/guard.js`).

## Task 8: Documentation (R1, R3, R6, R11)
- **Model IDs.** Add a dated line (not a rewrite) at `docs/DECISIONS.md` (Gemini decision model entry), `docs/settings.mdx`, and `docs/troubleshooting.mdx`, and reword the comment at `shared/data/settings.js:20`: "tested by hand by the maintainer (reported 2026-12-01); not checked against provider documentation."
- **Security wording.** `docs/security.mdx`: C7 becomes "A model cannot change a page through a tool the page marks as mutating"; add that "read-only" is the page's own claim; replace "Requests go only to the provider endpoints you configure" and extend "What leaves your device" with the dictionary and math services; add a "Limits" note that the banner is best-effort and that a page can detect the extension (S3). `agent/tool-list.js`: the "read-only" badge gets a `title` of "The page says this tool is read-only", the text unchanged.
- **Disclosure.** Add one sentence to `legalNotice` in `agent/options.js` and `reader/options.js` (without double quotes, since a test reads the string), and to `DISCLOSURE.md` and the README safety section. The tested sentence stays as is.
- **Jev URL.** `docs/PLAN.md` and `.kiro/specs/ai-neev-kit/requirements.md`: after each old URL, add "(superseded: `https://api.typesafe.ai/v1/systemone`, see `docs/DECISIONS.md`)".
- **Entry.** `docs/DECISIONS.md` gets a "Code review fixes" entry with the verdict table above in short form.

## Task 9: Owner tasks (no code)
- Run `docs/acceptance.mdx` in a real Chrome and report which rows pass. The agent updates row 2 and the others from that report.
- Confirm the scope and date of the hand testing of model IDs, and whether the "Not verified live" lines for the OpenAI `/decisions` call, TypeSafe, and keyless Tavily are also now tested.
- Decide on lint (a second dev dependency, against C3) and on `match_about_blank`.
- Later, separate specs: the side-panel shell extraction (R4) and an optional opt-in live-API suite (R1).

## Risks
- **Redirecting custom endpoints** now fail (Task 1). Mitigated by the troubleshooting row. Test connection shows it at once.
- **`"null"` frames** lose "Always allow" (Task 3). If top-level `file:` pages report `"null"` in Chrome, local file pages also ask every time. That is the safe direction.
- **Vault changes** touch every stored key (Task 5). Values saved earlier must still decrypt (requirement 3.5), so the existing round-trip tests stay and a test reads a value written by the old code path.
- **Nothing here can be run in a browser** from the authoring sandbox. CI covers the Node tests and the build. The Chrome behavior of tasks 3, 4, and 6 needs the maintainer's manual check.
