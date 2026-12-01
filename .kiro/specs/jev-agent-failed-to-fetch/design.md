# Jev Agent "Failed to fetch" Bugfix Design

## Overview

This is an investigation-first design: the bug is confirmed to exist and to be environment-specific (agent vs. reader), but the exact cause is not yet confirmed, because that requires reading the live browser console, which this investigation does not have access to. The design below lists every candidate cause considered, what evidence would confirm or rule out each one, and the exact fix for each — so that once the console evidence (bugfix.md, 3.1) comes back, the matching row can be implemented directly with no further investigation.

## Glossary

- **Bug_Condition (C)**: A Jev Test connection request from the agent's settings page fails with a browser-level fetch error (`TypeError: Failed to fetch` or similar), while the identical request from the reader's settings page succeeds.
- **Candidate cause**: One specific, falsifiable explanation for C, each with its own confirming evidence and its own fix.

## Update: console evidence received

The owner reported the actual console output:

```
options.html:1 Access to fetch at 'https://api.typesafe.ai/v1/systemone' from origin
'chrome-extension://dkjlpaiikmjclalckacmjkapdcnjlfee' has been blocked by CORS policy:
Response to preflight request doesn't pass access control check: No 'Access-Control-Allow-Origin'
header is present on the requested resource.
options.js:185  POST https://api.typesafe.ai/v1/systemone net::ERR_FAILED
```

Three things this confirms:

1. **A real CORS preflight ran and failed**, from `options.html` (the agent's options page, not the side panel). This matters: per Chrome's own documented behavior, an extension page (a popup, side panel, or options page, as distinct from a content script) is **not** subject to CORS at all for a host its extension has declared in `host_permissions` — the browser is supposed to skip the preflight and the origin check entirely for that case, the same way it already does for the reader's identical request to the same host. ([Chromium's own cross-origin-request documentation](https://www.chromium.org/Home/chromium-security/extension-content-script-fetches/) states extension pages "continue to be allowed to bypass CORS for cross-origin requests," conditioned on the declared host permission.)
2. **This is not a server-side CORS problem to fix on TypeSafe's end.** The server not sending `Access-Control-Allow-Origin` is normal and expected — that is exactly the situation `host_permissions` exists to make irrelevant for an extension page. The reader's identical request to the same server succeeds for the same reason: its manifest's declared host permission is being honored, so Chrome never sends a preflight or enforces CORS for that call at all.
3. **The request body, headers, and code path are confirmed identical** to the reader's (same `requestJson` call, same `Content-Type: application/json`, same adapter). So the only variable left is whether Chrome is currently applying the agent's `<all_urls>` host permission grant to this installed copy of the extension.

This converges the investigation onto **Candidate A**: Chrome is not honoring the agent's `host_permissions` for this request, in this browser, right now — most plausibly because the running, installed agent extension has not been reloaded since its last `host_permissions`-affecting change (or load), so it is enforcing CORS the normal, un-privileged way, exactly as it would for an ordinary web page. The reader likely has been reloaded more recently, or was loaded fresh after its own last manifest edit, which is why it works.

## Update: reload did not fix it — Candidate A ruled out

The owner reloaded the agent extension in `chrome://extensions` and retried Test connection. The identical CORS preflight failure recurred verbatim. This rules out Candidate A (a stale, unreloaded permission grant): the failure is reproducible against the extension's current, freshly-reloaded state, so it is not a "the browser hasn't noticed the manifest changed yet" problem.

This also corrects an overstated claim in the original evidence writeup above: Chrome's own docs ([Cross-origin network requests](https://developer.chrome.com/docs/extensions/develop/concepts/network-requests)) say a script in an extension **service worker or foreground tab** can bypass CORS given host permissions — but that bypass assumes the permission is actually *active*, which is not automatic for `<all_urls>`.

That is the new, better-supported mechanism for **Candidate B**: unlike an explicit `host_permissions` list (the reader's approach), a broad `<all_urls>` grant is subject to Chrome's per-extension **Site access** control (`chrome://extensions` → Details → "Site access": *On click* / *On specific sites* / *On all sites*). If the agent's Site access is set to anything other than "On all sites" — which can happen independently of the manifest file, via direct user action or Chrome's own default/least-privilege nudging for broad host patterns — then `fetch()` calls from the agent's pages to arbitrary hosts are **not** covered by an active host permission at runtime, and Chrome enforces ordinary CORS exactly as it would for an unprivileged page. This reproduces the console output exactly and would not be fixed by a reload, since it is a standing runtime setting, not a stale manifest cache. (Source: Chrome's Extensions team itself describes this as the intended MV3 direction for `<all_urls>` — see the [chromium-extensions group discussion](https://groups.google.com/a/chromium.org/g/chromium-extensions/c/b2OSjwtV8TM) — and multiple independent write-ups confirm the three-state Site access toggle controls exactly this.)

**Confirming evidence needed:** in `chrome://extensions`, open the agent card's **Details** page and check the **Site access** setting. If it reads anything other than "On all sites," that is the cause.

**Fix, if confirmed:** this does not require a manifest change (the manifest already requests the correct permission) — the user needs to set Site access to "On all sites" for the agent extension. However, since this failure mode is fragile and silent (a reload does not restore it, and nothing in the extension surfaces why the request failed), the fix going forward should be to switch the agent to the same pattern the reader already uses: declare the required hosts explicitly in `host_permissions` (not `<all_urls>`), since an explicit host list is unconditionally granted at install and is not subject to the Site access toggle at all. `<all_urls>` would move to `optional_host_permissions` if the agent still needs broader access for some other feature (none currently requires it beyond the decision-model/tool hosts), matching the reader's existing structure exactly.

## Update: implemented

The owner was unable to locate the Site access control after two attempts (reporting Chrome's general per-site permissions page and the extension's Developer-mode toggles instead). Since the fix for Candidate B does not depend on knowing the exact runtime mechanism — only on the fact that an explicit host list is documented to be unconditionally granted, unlike a wildcard pattern — the fix was implemented directly rather than continuing to wait on that one confirmation:

- `agent/manifest.json`'s `host_permissions` changed from `["<all_urls>"]` to the same nine explicit hosts `reader/manifest.json` already lists (`generativelanguage.googleapis.com`, `api.openai.com`, `api.tavily.com`, `api.firecrawl.dev`, `api.search.tinyfish.ai`, `api.fetch.tinyfish.ai`, `api.typesafe.ai`, `api.dictionaryapi.dev`, `api.mathjs.org`).
- `content_scripts.matches: ["<all_urls>"]` is untouched — confirmed, by reading `agent/background.js`, `agent/sidebar.js`, `agent/content.js`, and `agent/injected.js`, that WebMCP tool discovery depends only on `scripting` and `content_scripts.matches`, never on `host_permissions`. The agent can still inject its page bridge into any site.
- Four tests that asserted the agent's old `host_permissions` value were updated: `tests/agent.test.mjs`, `tests/reader.test.mjs` (now asserts the two apps' host lists are equal, rather than that the agent's is `<all_urls>`), `tests/hermetic-e2e.test.mjs`, `tests/tool-check-ui.test.mjs`.
- `docs/agent/permissions.mdx` updated to list the nine hosts (satisfying the docs-drift test that every manifest host appear on its app's permissions page) and to stop crediting `host_permissions` for the content-script injection behavior, which is actually `content_scripts.matches`.
- `docs/DECISIONS.md` records the decision and explicitly supersedes its own earlier Milestone 8 reasoning that `<all_urls>` already covered the Jev host for the agent — that reasoning was correct about textual coverage but did not account for `<all_urls>` being subject to a runtime-gated permission model that an explicit host list is not.
- Full suite: 727/729 pass. The 2 failures are the same pre-existing, sandbox-only ones from before this change (`agent/dist/background.js is missing` and `tests/scripts.test.mjs`, both needing `esbuild`/a build step unavailable in this sandbox) — no new failures, no regressions.

**Still outstanding:** the owner has not yet confirmed that this manifest change actually fixes the live CORS error in their browser (that requires rebuilding and reloading the agent extension locally, which only the owner can do). If it does not, the console error should look the same (or report a different detail — report back if so), and the investigation would need to revisit Candidates C or D, or get the Site access screenshot directly after all.

## Candidate causes, ranked by how well they fit the evidence gathered so far

### A. The agent extension has not been reloaded since a manifest change (most likely)

**Evidence for:** Chrome does not re-apply a `manifest.json` change to a running, already-loaded extension. If `host_permissions`, the CSP string, or any other manifest field changed in a recent merge (this repository has had several manifest-touching PRs merged in quick succession this session) and the user's loaded agent extension was not reloaded afterward, the *installed* extension could be running under a stale permission set that predates the current file — even though the file on disk looks correct. The bug report gives no indication either way; this needs direct confirmation.

**Confirming evidence:** In `chrome://extensions`, the agent card's "Inspect views" / version matches expectations, and clicking **Reload** on the agent's card, then retrying Test connection, changes the outcome. **This reload test is now the single decisive piece of evidence left** — the console output already received (above) is consistent with Candidate A, but only the reload test can confirm it over Candidate B.

**Fix, if confirmed:** No code change. Document the need to reload after a manifest change more prominently (it's already implicit in `docs/troubleshooting.mdx`'s "An edit has no effect" row for source changes, but that row talks about `dist/`, not the manifest specifically — consider adding a manifest-specific row).

### B. A Content-Security-Policy or host-permission block, specific to `https://api.typesafe.ai`, that `<all_urls>` does not actually cover for this request shape

**Evidence for:** This is the textbook cause of an instant `TypeError: Failed to fetch` from an extension page, and matches the "works in reader, fails in agent" asymmetry on its face.

**Evidence against:** `<all_urls>` is a strictly broader host-permission grant than the reader's explicit list (which does include `https://api.typesafe.ai/*`). The project's own `docs/DECISIONS.md` already reasoned through this exact question at the time the Jev URL moved from `jev-ai.org` to `api.typesafe.ai`, and concluded `<all_urls>` already covers it, making no manifest change for the agent. Both manifests' `content_security_policy.extension_pages` strings are byte-identical and have no `connect-src` directive (so no CSP directive singles out network fetches more restrictively for one app than the other).

**Confirming evidence:** The browser console shows a line naming `api.typesafe.ai`, a CSP directive, or a permissions error specifically — not just the generic `TypeError`.

**Fix, if confirmed:** Add `"https://api.typesafe.ai/*"` explicitly to `agent/manifest.json`'s `host_permissions` (even though it is already covered by `<all_urls>` on paper) only if live evidence shows Chrome is not actually honoring `<all_urls>` for this host in this context; otherwise this fix should not be applied, since it would contradict the project's own already-recorded reasoning without new evidence.

### C. A DNS, network, or certificate failure unrelated to either app, that happened to occur when the agent was tested but not when the reader was tested

**Evidence for:** 418 ms is fast, but not impossibly fast for an immediate connection refusal or a DNS lookup failure, and such failures are not always reproducible — a transient network blip, captive portal, or corporate proxy rule could affect one request and not a later one, independent of which extension made it.

**Confirming evidence:** Retrying Test connection in the agent, several times, at different moments; checking whether the reader's Jev test still succeeds at the same moment the agent's fails; and the exact console error (a `net::ERR_NAME_NOT_RESOLVED`, `net::ERR_CONNECTION_REFUSED`, or similar Chrome network-stack error, rather than anything mentioning CSP or permissions, would point here).

**Fix, if confirmed:** No code change needed; this would not be a bug in the repository at all. Document it as a possible transient-network cause in `docs/troubleshooting.mdx`'s existing provider-error guidance.

### D. Something about `redirect: "error"` in `requestJson`, specific to how `api.typesafe.ai` responds when called from the agent's origin

**Evidence for:** `shared/web/http.js`'s `fetchText` explicitly refuses redirects (`redirect: "error"`), and a `fetch()` with `redirect: "error"` throws a `TypeError` (which surfaces as "Failed to fetch") if the server *does* respond with a redirect. If `api.typesafe.ai` redirects requests from some origins (for example based on an `Origin` header difference between the two extensions' distinct extension IDs) and not others, this would explain an asymmetry with no manifest difference at all.

**Evidence against:** This is speculative; nothing in the adapter or the server's documented behavior suggests origin-based redirect logic, and TypeSafe's own SDK (cited in `docs/DECISIONS.md`) does not mention this.

**Confirming evidence:** Temporarily testing with `redirect: "error"` relaxed (in a throwaway local build, never committed) to see if the request then succeeds with a 3xx status visible; or capturing the request in Chrome's Network tab (which shows a redirect attempt even when `fetch()` itself throws).

**Fix, if confirmed:** This would be a server-side behavior outside this repository's control; no application-side fix would be correct except documenting it, since `redirect: "error"` is a deliberate security choice (it stops a key header from silently following a redirect to another host) that should not be weakened.

## What this design does not do

It does not change `agent/manifest.json`, `shared/decision/jev.js`, `shared/web/http.js`, or any other source file. Per `bugfix.md`'s own convention (confirm the bug condition against real behavior first, as `.kiro/specs/jev-valid-key-401-fix/` did), writing a fix for an unconfirmed cause risks either doing nothing (if the real cause is A or C) or actively contradicting this project's own prior, already-reasoned decision about `<all_urls>` (if B is assumed without the console evidence to back it).

## Tests

No test can be written yet, because there is no confirmed, reproducible bug condition inside this repository's own code to assert against — the candidate causes above are either outside the code (A, C, D) or contradicted by the code as currently written (B, pending live evidence). Once the owner reports which candidate the console confirms, add this spec's final task: write a test that pins the correct fix, following the same before/after pattern every other bugfix spec in this project uses.
