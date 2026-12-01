# Jev Agent "Failed to fetch" Bugfix Design

## Overview

This is an investigation-first design: the bug is confirmed to exist and to be environment-specific (agent vs. reader), but the exact cause is not yet confirmed, because that requires reading the live browser console, which this investigation does not have access to. The design below lists every candidate cause considered, what evidence would confirm or rule out each one, and the exact fix for each — so that once the console evidence (bugfix.md, 3.1) comes back, the matching row can be implemented directly with no further investigation.

## Glossary

- **Bug_Condition (C)**: A Jev Test connection request from the agent's settings page fails with a browser-level fetch error (`TypeError: Failed to fetch` or similar), while the identical request from the reader's settings page succeeds.
- **Candidate cause**: One specific, falsifiable explanation for C, each with its own confirming evidence and its own fix.

## Candidate causes, ranked by how well they fit the evidence gathered so far

### A. The agent extension has not been reloaded since a manifest change (most likely)

**Evidence for:** Chrome does not re-apply a `manifest.json` change to a running, already-loaded extension. If `host_permissions`, the CSP string, or any other manifest field changed in a recent merge (this repository has had several manifest-touching PRs merged in quick succession this session) and the user's loaded agent extension was not reloaded afterward, the *installed* extension could be running under a stale permission set that predates the current file — even though the file on disk looks correct. The bug report gives no indication either way; this needs direct confirmation.

**Confirming evidence:** In `chrome://extensions`, the agent card's "Inspect views" / version matches expectations, and clicking **Reload** on the agent's card, then retrying Test connection, changes the outcome.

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
