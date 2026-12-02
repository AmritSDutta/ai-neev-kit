// Stored names: every value an app keeps in extension storage starts with its storage name and an underscore, so each app owns
// its keys by name (the Reader stores as "reader", the Agent, WebMCP Explorer, as "explorer"). Each extension's storage is
// already private to it; this is a naming rule, not extra protection. Pure: no extension API.

export const STORAGE_APPS = Object.freeze(["reader", "explorer"]);

function check(app, name) {
  if (!STORAGE_APPS.includes(app)) throw new Error(`Unknown storage app: ${String(app)}`);
  if (typeof name !== "string" || !name) throw new Error("A stored name needs a setting name.");
}

/** `storedName("explorer", "geminiApiKey")` is `"explorer_geminiApiKey"`. */
export function storedName(app, name) {
  check(app, name);
  return `${app}_${name}`;
}

/** The setting name inside a stored name of this app, or null when the stored name belongs to something else. */
export function settingName(app, stored) {
  check(app, "x");
  const prefix = `${app}_`;
  return typeof stored === "string" && stored.startsWith(prefix) && stored.length > prefix.length ? stored.slice(prefix.length) : null;
}
