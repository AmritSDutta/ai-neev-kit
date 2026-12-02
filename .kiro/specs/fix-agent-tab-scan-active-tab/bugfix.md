# Bugfix Requirements Document

## Introduction

The WebMCP Explorer (agent) side panel shows "Tab origin unknown." on https://news.google.com and cannot see the active tab. Restarting Chrome does not help. The panel's notice reads "This tab does not allow extensions, or the page has not finished loading.", which does not say what is wrong or what the user can do. The Google console errors the user pasted (FetchEvent / Failed to fetch from m=base) come from the page's own service worker and are unrelated to this bug.

**Suspected cause (UNVERIFIED).** `agent/frames.js` `makeFrameApi.getAllFrames` calls `chrome.scripting.executeScript({ target: { tabId, allFrames: true }, func: FRAME_PROBE })` and swallows any error by returning `[]`. `executeScript` needs host permission (`host_permissions` or `activeTab`) for the tab URL. `agent/manifest.json` `host_permissions` now lists only nine fixed API hosts. It was narrowed from `<all_urls>` in the earlier `jev-agent-failed-to-fetch` fix, and `content_scripts.matches` was narrowed to four loopback and https patterns in `.kiro/specs/fix-broad-urls-and-jev-latest-model`. The agent has no `activeTab` permission. With an empty frame list, `agent/sidebar.js` `refreshTools` sets "Tab origin unknown." and the notice above. `agent/background.js` also calls `listFrameTools` for the toolbar badge, so it is affected the same way.

**Confirmation step (required before the fix).** Open the side panel's DevTools (right-click the panel, Inspect) and run:

```js
chrome.tabs.query({active:true,currentWindow:true}).then(([t]) => chrome.scripting.executeScript({target:{tabId:t.id,allFrames:true},func:()=>location.href}))
```

If the cause is as suspected, the call rejects with "Cannot access contents of the page. Extension manifest must request permission to access the respective host." If it resolves with frame results, the suspected cause is wrong and this document must be revised before any fix.

**Chosen direction (user decision).** Use `activeTab` instead of adding broad host permissions.

**Consequences and open questions (recorded, not resolved here):**

- `activeTab` grants access only to the tab whose toolbar icon was clicked (or an equivalent user gesture). The grant ends on navigation or tab switch. The agent currently opens the side panel with the automatic open-on-click setting. It is not yet known whether that click grants `activeTab`. The reader's `docs/DECISIONS.md` notes say its automatic setting was turned off and its click handler opens the panel explicitly, because the automatic path may not grant `activeTab`. That was not verified in a real browser.
- The agent's tab-switch scans (`sidebar.js`) and the toolbar badge in `background.js` scan tabs the user has not clicked. Under `activeTab` they would fail, or would need to degrade to a "Click the extension icon to grant page access." message, as the reader does.
- The content scripts (`dist/content.js`, `dist/injected.js`) are injected by `content_scripts.matches` and need neither `activeTab` nor `host_permissions`. Open design question: could frame discovery avoid `executeScript` entirely, for example by each content script reporting its frame to the background through `runtime.sendMessage` and using `sender.frameId`? This is an alternative to evaluate in design, not a decision.
- Install warning: dropping broad host access is not possible while `content_scripts.matches` stays `https://*/*`. The "all websites" warning remains either way.
- Must be preserved: agent session and pause behavior, the nine API `host_permissions`, the Jev wire format, and the reader manifest. `shared/webmcp` must never import `chrome.*`.

## Bug Analysis

### Current Behavior (Defect)

1.1 WHEN the active tab is https://news.google.com (or any https page not covered by `host_permissions`) and the side panel scans it THEN the system calls `executeScript` without host access, swallows the rejection, gets an empty frame list, and shows "Tab origin unknown." (suspected, pending confirmation)

1.2 WHEN the frame list is empty THEN the system shows the generic notice "This tab does not allow extensions, or the page has not finished loading.", which does not give the real reason or a way to recover

1.3 WHEN `getAllFrames` fails for any reason THEN the system returns `[]` and discards the error, so a permission failure looks the same as a restricted page or a page still loading

1.4 WHEN the toolbar badge in `background.js` scans a tab without host access THEN the system gets an empty frame list and reports no tools for a page that may have registered some (suspected)

### Expected Behavior (Correct)

2.1 WHEN the suspected root cause is being addressed THEN the system SHALL first have it confirmed with the `executeScript` check above, and the confirmed error text recorded in the design, before any fix is applied

2.2 WHEN the user grants page access through the chosen `activeTab` mechanism (toolbar icon click or equivalent gesture) on https://news.google.com THEN the system SHALL scan the tab's frames, show the tab origin, and list any registered page tools

2.3 WHEN a tab cannot be scanned THEN the system SHALL show a specific reason in the panel, set with `textContent` only, and SHALL distinguish at least: access not granted ("Click the extension icon to grant page access."), a restricted page that does not allow extensions, a page still loading, and an unexpected error

2.4 WHEN `getAllFrames` fails THEN the system SHALL surface the failure category to its caller instead of collapsing it to `[]`, without including secrets in any message

2.5 WHEN the tab-switch scan or the toolbar badge targets a tab the user has not clicked THEN the system SHALL degrade to the "Click the extension icon to grant page access." message or an unknown-count badge, and SHALL NOT report the tab as having no tools

2.6 WHEN the design is written THEN the system SHALL record the evaluated alternative of frame discovery through content-script `runtime.sendMessage` and `sender.frameId`, with the decision and reasoning, and SHALL verify in a real browser whether the side-panel open-on-click path grants `activeTab` (and open the panel explicitly from the click handler if it does not)

2.7 WHEN the fix ships THEN the system SHALL keep docs and tests in sync: `docs/agent/side-panel.mdx` status table, `docs/agent/permissions.mdx`, a new entry in `docs/DECISIONS.md`, and the manifest assertions in `tests/agent.test.mjs`, with no new dependencies, plain JS ES modules, and `textContent` only

2.8 WHEN the fix is verified THEN the system SHALL be checked in a real browser on https://news.google.com and on the localhost Agent demo page, covering the grant, the tab switch, navigation, and the reason messages

### Unchanged Behavior (Regression Prevention)

3.1 WHEN the active tab is the localhost Agent demo page or another page matched by `content_scripts.matches` and scanning works today THEN the system SHALL CONTINUE TO list its frames, origin, and page tools

3.2 WHEN the agent calls a page tool THEN the system SHALL CONTINUE TO require approval for model-initiated mutations, re-check annotations in the real tool, and honor the 60 s approval timeout

3.3 WHEN a tab is paused, or the session changes tabs THEN the system SHALL CONTINUE TO follow the existing per-tab session and pause behavior, and send no tools from a paused tab to the model

3.4 WHEN the agent calls the nine API hosts (Gemini, OpenAI, Tavily, Firecrawl, TinyFish search and fetch, TypeSafe, dictionary, math) THEN the system SHALL CONTINUE TO have them in `host_permissions`, and the Jev wire format SHALL CONTINUE TO be unchanged

3.5 WHEN the reader extension is built or used THEN the system SHALL CONTINUE TO use its current manifest and behavior unchanged

3.6 WHEN `shared/webmcp/` is used THEN the system SHALL CONTINUE TO have no `chrome.*` imports, with transport supplied by the apps

3.7 WHEN a tab is a restricted page (for example `chrome://`) THEN the system SHALL CONTINUE TO treat it as unscannable without throwing

## Bug Condition

```pascal
FUNCTION isBugCondition(X)
  INPUT: X of type TabScan   // X.tab, X.hasHostAccess, X.hasActiveTabGrant
  OUTPUT: boolean

  RETURN X.tab.url is an https page not in host_permissions
         AND NOT X.hasActiveTabGrant
         AND scanUsesExecuteScript(X)
END FUNCTION
```

```pascal
// Property: Fix Checking
FOR ALL X WHERE isBugCondition(X) DO
  result <- scanTab'(X)
  ASSERT (result.frames is empty AND result.reason is one of
          {accessNotGranted, restricted, loading, error} AND result.reason is shown to the user)
         OR (result.frames is not empty AND result.origin is known)
END FOR

// Property: Preservation Checking
FOR ALL X WHERE NOT isBugCondition(X) DO
  ASSERT scanTab(X) = scanTab'(X)
END FOR
```

Counterexample: with the side panel open on https://news.google.com and no icon click on that tab, `refreshTools` shows "Tab origin unknown." (suspected, pending confirmation).
