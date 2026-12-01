# Bugfix: Jev Test connection fails in the agent, works in the reader

## Reported problem

Settings → Test connection for the Jev decision model reports:

```
Jev (decision model): Failed · 418 ms · Jev request failed: Failed to fetch
```

The user reports this happens in the **agent**, and that the same Jev settings work in the **reader**.

## What was checked, and what it rules out

The decision-model code path is identical between the two apps: `shared/ui/settings.js`'s `defaultDeps.testDecision` calls `decide()` (`shared/decision/index.js`), which calls `decideWithJev()` (`shared/decision/jev.js`), which calls `requestJson()` (`shared/web/http.js`). None of this code branches on which app is calling it. `agent/options.js` and `reader/options.js` both call `mountSettings` from the same shared module with no app-specific decision-model wiring. **This rules out an app-specific bug in the Jev adapter, the test-connection logic, or the settings form itself** — if there were one, it would be in shared code and would affect both apps identically.

`requestJson` wraps every non-timeout, non-cancel failure as `"${provider} request failed: ${err.message}"` (`shared/web/http.js`). "Failed to fetch" is the literal message Chrome's `fetch()` throws (a `TypeError`) when the request cannot even be attempted — most commonly a Content-Security-Policy block, a missing host permission, a DNS/connection failure, or (rarely) a certificate problem. **418 ms rules out the 30-second request timeout**, which has its own, different message (`"Jev request timed out after 30 s."`); this failed near-instantly, consistent with a block happening before any byte left the browser, or a fast connection refusal.

Manifest comparison (`agent/manifest.json` vs `reader/manifest.json`):

| | Agent | Reader |
| --- | --- | --- |
| `host_permissions` | `["<all_urls>"]` | explicit list including `"https://api.typesafe.ai/*"` |
| CSP `extension_pages` | identical string in both | identical string in both |

`<all_urls>` is documented, in this project's own `docs/DECISIONS.md` (the entry recording the Jev-to-TypeSafe URL fix), as already covering `api.typesafe.ai` for the agent — no permission change was made there at the time, on the stated reasoning that `<all_urls>` is a superset of any explicit host list. **On paper, the agent's permission is broader, not narrower, than the reader's**, so a plain "missing host permission" explanation does not fit without more evidence. Confirming or disproving this needs the actual browser console, which this investigation does not have access to. This is why this spec stops at "needs a live check" rather than committing to a specific permissions fix sight unseen — the project's own convention (see `.kiro/specs/jev-valid-key-401-fix/`) is to confirm a bug condition against real behavior before writing the fix, not to patch based on a plausible-sounding guess.

## Bug Analysis

### Current Behavior (Defect)

1.1 WHEN Test connection is run for the Jev decision model, from the agent's settings page, with the same key, model, and provider selection that succeeds in the reader THEN the request fails near-instantly with `Jev request failed: Failed to fetch`, instead of returning the Jev server's answer.
1.2 WHEN the identical settings are used from the reader's settings page THEN the request succeeds (per the report).

### Expected Behavior (Correct)

2.1 WHEN Test connection is run for the Jev decision model from either app, with a valid key THEN the request SHALL reach `https://api.typesafe.ai/v1/systemone` and return the server's real answer (success or a server-reported error), not a browser-level fetch failure.
2.2 The agent and the reader SHALL behave identically for the Jev decision model, since the underlying code path is shared and has no app-specific branch.

### What this spec needs before a fix can be written

3.1 The browser's own console error for the failed `fetch()` call, read from the agent's side panel DevTools (right-click the panel → Inspect → Console) at the moment Test connection is clicked. Chrome prints a specific reason above the generic `TypeError: Failed to fetch` — for example a CSP violation line, a "blocked by client" / `net::ERR_*` code, or a CORS message — and that line, not the symptom, determines the real cause and the right fix. This project's own troubleshooting pages (`docs/troubleshooting.mdx`, `docs/agent/troubleshooting.mdx`) already tell users to do exactly this for an unexplained provider error.
3.2 Confirmation of whether the agent extension has actually been reloaded (`chrome://extensions` → Reload) since any manifest change in this repository's recent history landed, since Chrome does not re-apply a changed `host_permissions` list to an already-running extension until it is reloaded or the browser restarts.
3.3 Confirmation of the exact Chrome version in use, since `host_permissions` and CSP enforcement details have changed across Chrome releases, and this repository's own `minimum_chrome_version` is 116 while development and other recent specs in this repository reference much newer builds (146–150) for unrelated, still-experimental APIs.

### Unchanged Behavior (Regression Prevention)

4.1 WHEN this bug is fixed THEN the reader's Jev behavior, the agent's other decision providers (Gemini, OpenAI), the agent's other built-in tools (dictionary, math, page read, web search), and every other network call SHALL CONTINUE to work exactly as before. A fix SHALL touch only what is needed to let the agent's Jev request reach `api.typesafe.ai`, and SHALL NOT widen or narrow any other permission or behavior.
4.2 No client-side key, format, or model validation SHALL be added. The existing rule (`docs/DECISIONS.md`: "Jev key is sent as entered") stays: the server decides validity, not this extension.
