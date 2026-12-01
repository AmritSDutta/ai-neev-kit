// Service worker: toolbar badge, side panel behavior, and bridge injection into open tabs.

import { listFrameTools, makeFrameApi } from "./frames.js";
import { badgeText, PAUSED_BADGE } from "./tools.js";
import { createPauseStore } from "../shared/ui/pause.js";

const api = makeFrameApi(chrome);

const timers = new Map();
// The same paused-tab list the side panel writes. A paused tab is not scanned and shows the pause badge.
const pauses = createPauseStore({ area: chrome.storage.session, app: "agent", changes: chrome.storage.onChanged });
const pausesReady = pauses.load().catch(() => {});

async function updateBadge(tabId) {
  try {
    await pausesReady;
    if (pauses.isPaused(tabId)) {
      await chrome.action.setBadgeText({ tabId, text: PAUSED_BADGE });
      await chrome.action.setBadgeBackgroundColor({ tabId, color: "#a96a00" });
      return;
    }
    const frames = await listFrameTools({ api, tabId, timeoutMs: 5000 });
    const count = frames.reduce((n, f) => n + f.tools.length, 0);
    await chrome.action.setBadgeText({ tabId, text: badgeText(count) });
    if (count > 0) await chrome.action.setBadgeBackgroundColor({ tabId, color: "#2f6fed" });
  } catch {
    // the tab may be gone or may not allow extensions
  }
}

function scheduleBadge(tabId, delayMs = 300) {
  clearTimeout(timers.get(tabId));
  timers.set(tabId, setTimeout(() => {
    timers.delete(tabId);
    updateBadge(tabId);
  }, delayMs));
}

const INJECTABLE = /^(https?|file):/i;

async function injectIntoOpenTabs() {
  const tabs = await chrome.tabs.query({});
  for (const tab of tabs) {
    if (tab.id == null || !INJECTABLE.test(tab.url || "")) continue;
    try {
      await chrome.scripting.executeScript({ target: { tabId: tab.id, allFrames: true }, files: ["dist/content.js"] });
      await chrome.scripting.executeScript({ target: { tabId: tab.id, allFrames: true }, world: "MAIN", files: ["dist/injected.js"] });
      scheduleBadge(tab.id, 500);
    } catch {
      // pages such as the Chrome Web Store refuse injection
    }
  }
}

chrome.runtime.onInstalled.addListener(() => {
  chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => {});
  injectIntoOpenTabs();
});

chrome.runtime.onStartup?.addListener(() => {
  chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => {});
});

chrome.tabs.onUpdated.addListener((tabId, info) => {
  // A tab that starts loading drops the old badge, so a count from the last page is never shown on the next one.
  if (info.status === "loading") chrome.action.setBadgeText({ tabId, text: "" }).catch(() => {});
  if (info.status === "complete") scheduleBadge(tabId);
});

chrome.tabs.onActivated.addListener(({ tabId }) => scheduleBadge(tabId, 100));

chrome.runtime.onMessage.addListener((message, sender) => {
  if (sender.id === chrome.runtime.id && message?.type === "WEBMCP_TOOLS_CHANGED" && sender.tab?.id != null) {
    scheduleBadge(sender.tab.id);
  }
  return false;
});

// A closed tab never stays paused, and a pause or resume redraws that tab's badge.
chrome.tabs.onRemoved.addListener((tabId) => pauses.forget(tabId).catch(() => {}));
let lastPaused = new Set();
pausesReady.then((loaded) => { if (loaded) lastPaused = new Set(loaded); });
pauses.onChanged((now) => {
  for (const id of new Set([...now, ...lastPaused])) scheduleBadge(id, 0);
  lastPaused = now;
});
