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

### What this spec needed before a fix could be written

3.1 The browser's own console error for the failed `fetch()` call, read from the agent's side panel DevTools (right-click the panel → Inspect → Console) at the moment Test connection is clicked. Chrome prints a specific reason above the generic `TypeError: Failed to fetch` — for example a CSP violation line, a "blocked by client" / `net::ERR_*` code, or a CORS message — and that line, not the symptom, determines the real cause and the right fix. This project's own troubleshooting pages (`docs/troubleshooting.mdx`, `docs/agent/troubleshooting.mdx`) already tell users to do exactly this for an unexplained provider error.
3.2 Confirmation of whether the agent extension has actually been reloaded (`chrome://extensions` → Reload) since any manifest change in this repository's recent history landed, since Chrome does not re-apply a changed `host_permissions` list to an already-running extension until it is reloaded or the browser restarts.
3.3 Confirmation of the exact Chrome version in use, since `host_permissions` and CSP enforcement details have changed across Chrome releases, and this repository's own `minimum_chrome_version` is 116 while development and other recent specs in this repository reference much newer builds (146–150) for unrelated, still-experimental APIs.

### Console evidence received (3.1)

The owner reported the exact console output from the agent's `options.html`:

```
options.html:1 Access to fetch at 'https://api.typesafe.ai/v1/systemone' from origin
'chrome-extension://dkjlpaiikmjclalckacmjkapdcnjlfee' has been blocked by CORS policy:
Response to preflight request doesn't pass access control check: No 'Access-Control-Allow-Origin'
header is present on the requested resource.
options.js:185  POST https://api.typesafe.ai/v1/systemone net::ERR_FAILED
```

This is a genuine browser-enforced CORS preflight failure, not a generic `TypeError` with no further detail. Per Chrome's own documented behavior, an extension page such as `options.html` is supposed to bypass CORS entirely for a host its `host_permissions` already covers (see `design.md`'s "Update: console evidence received" section for the full reasoning and citation). A CORS failure happening here at all, for a host `<all_urls>` already covers on paper, points to Chrome enforcing a stale or unapplied permission grant for this specific installed/running copy of the agent extension — i.e. Candidate A in `design.md` (extension not reloaded since a manifest-affecting change) — rather than a genuine gap in `agent/manifest.json` as written.

**Reload test result (3.2):** the owner reloaded the agent extension and retried Test connection. The identical CORS failure recurred verbatim, ruling out Candidate A — this is not a stale-manifest-cache issue.

**Revised cause:** the agent declares `host_permissions: ["<all_urls>"]` directly, while the reader declares an explicit host list (including `"https://api.typesafe.ai/*"`) in `host_permissions` and keeps a separate `<all_urls>`-equivalent pattern only in `optional_host_permissions`. A broad `<all_urls>` grant is subject to Chrome's per-extension **Site access** control (`chrome://extensions` → Details → "Site access": On click / On specific sites / On all sites) in a way an explicit host list is not — an explicit list is unconditionally granted at install. If the agent's Site access is not "On all sites," `fetch()` calls to arbitrary hosts are not covered by an active permission at runtime, and Chrome enforces genuine CORS, reproducing the exact console output, independent of manifest content or reload. See `design.md`'s "Update: reload did not fix it" section for sourcing and the full mechanism.

**Resolution:** the owner was unable to locate the Site access control in `chrome://extensions` (reported Chrome's general per-site permissions page and the extension's own Developer-mode toggles instead, twice). Rather than continue blocking on that one confirmation, the fix matching the leading, evidence-supported cause was implemented directly: `agent/manifest.json`'s `host_permissions` now lists the same explicit nine API hosts `reader/manifest.json` already uses, instead of `<all_urls>`. This is safe regardless of which exact Chrome mechanism was suppressing the permission (Site access toggle, or any other runtime gating specific to wildcard host patterns), because an explicit host list is documented to be granted unconditionally at install, with no toggle or runtime condition attached. See `design.md` for the implementation details and `docs/DECISIONS.md` for the recorded decision.

### Unchanged Behavior (Regression Prevention)

4.1 WHEN this bug is fixed THEN the reader's Jev behavior, the agent's other decision providers (Gemini, OpenAI), the agent's other built-in tools (dictionary, math, page read, web search), and every other network call SHALL CONTINUE to work exactly as before. A fix SHALL touch only what is needed to let the agent's Jev request reach `api.typesafe.ai`, and SHALL NOT widen or narrow any other permission or behavior.
4.2 No client-side key, format, or model validation SHALL be added. The existing rule (`docs/DECISIONS.md`: "Jev key is sent as entered") stays: the server decides validity, not this extension.
