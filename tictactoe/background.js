// Service worker: opens the side panel when the toolbar icon is clicked. The app reads no page, so it needs nothing else.

function handleClicksHere() {
  chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: false }).catch(() => {});
}

chrome.runtime.onInstalled.addListener(handleClicksHere);
chrome.runtime.onStartup?.addListener(handleClicksHere);

chrome.action.onClicked.addListener((tab) => {
  // Must run in the click itself, before any await, or Chrome rejects it as not started by the user.
  chrome.sidePanel.open({ windowId: tab.windowId }).catch(() => {});
});
