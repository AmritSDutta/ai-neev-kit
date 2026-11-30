// Service worker: opens the side panel when the toolbar icon is clicked, and grants page access for that tab.
//
// Chrome does not grant activeTab when the panel opens through setPanelBehavior({ openPanelOnActionClick: true })
// (https://issues.chromium.org/issues/336592430, closed as intended). A click handled by action.onClicked does grant
// it, so the reader turns the automatic behavior off and opens the panel itself.

function handleClicksHere() {
  chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: false }).catch(() => {});
}

chrome.runtime.onInstalled.addListener(handleClicksHere);
chrome.runtime.onStartup?.addListener(handleClicksHere);

chrome.action.onClicked.addListener((tab) => {
  // Must run in the click itself, before any await, or Chrome rejects it as not started by the user.
  chrome.sidePanel.open({ windowId: tab.windowId }).catch(() => {});
  // A panel that is already open re-reads the tab now that it may. No open panel means nobody listens; that is fine.
  chrome.runtime.sendMessage({ type: "READER_ACCESS_GRANTED", tabId: tab.id }).catch(() => {});
});
