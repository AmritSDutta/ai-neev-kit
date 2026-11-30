// Service worker: opens the side panel when the toolbar action is clicked.
// The click also grants activeTab for that tab, which is how the reader gets page access.

function enablePanelOnClick() {
  chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => {});
}

chrome.runtime.onInstalled.addListener(enablePanelOnClick);
chrome.runtime.onStartup?.addListener(enablePanelOnClick);
