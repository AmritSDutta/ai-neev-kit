// Service worker: toolbar badge, side panel behavior, and bridge injection into open tabs.

import { listFrameTools } from "./frames.js";
import { badgeText } from "./tools.js";

const api = {
  getAllFrames: (tabId) => chrome.webNavigation.getAllFrames({ tabId }),
  sendMessage: (tabId, frameId, message) => chrome.tabs.sendMessage(tabId, message, { frameId }),
};

const timers = new Map();

async function updateBadge(tabId) {
  try {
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
  if (info.status === "complete") scheduleBadge(tabId);
});

chrome.tabs.onActivated.addListener(({ tabId }) => scheduleBadge(tabId, 100));

chrome.webNavigation.onBeforeNavigate.addListener((details) => {
  if (details.frameId === 0) chrome.action.setBadgeText({ tabId: details.tabId, text: "" }).catch(() => {});
});

chrome.runtime.onMessage.addListener((message, sender) => {
  if (sender.id === chrome.runtime.id && message?.type === "WEBMCP_TOOLS_CHANGED" && sender.tab?.id != null) {
    scheduleBadge(sender.tab.id);
  }
  return false;
});
