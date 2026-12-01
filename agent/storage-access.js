// Keeps chrome.storage.local away from content scripts. The agent's content scripts run in web pages
// and never read storage. Only extension pages and the service worker need it.

/** Resolves to true when the access level was set, false when it was not (an old Chrome, or an error). */
export async function restrictStorageAccess(chromeLike) {
  try {
    await chromeLike.storage.local.setAccessLevel({ accessLevel: "TRUSTED_CONTEXTS" });
    return true;
  } catch {
    return false;
  }
}
