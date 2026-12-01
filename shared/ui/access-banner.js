// The orange banner at the top of a side panel that says the app can see the current tab. DOM only, text via textContent.

const APPS = {
  reader: {
    name: "The Reader",
    detail: "Its text is sent to your AI provider each time you ask.",
  },
  agent: {
    name: "The Agent",
    detail: "It can list this page's tools and, with your approval, use them to change the page.",
  },
};

/** A short name for where the tab is: the host for web pages, "a local file" for file:, else "this page". */
export function siteLabel(url) {
  try {
    const u = new URL(String(url));
    if (u.protocol === "file:") return "a local file";
    if ((u.protocol === "http:" || u.protocol === "https:") && u.hostname) return u.hostname;
  } catch {
    // not a URL
  }
  return "this page";
}

/** `{ title, detail }` for the banner. `app` is "reader" or "agent". */
export function accessBannerText({ app, url }) {
  const entry = APPS[app] ?? APPS.reader;
  return { title: `👁 ${entry.name} can see this tab (${siteLabel(url)})`, detail: entry.detail };
}

/** Shows the banner with `info` (`{ app, url }`), or hides and empties it when `info` is null. */
export function updateAccessBanner(node, info) {
  if (!node) return;
  if (!info) {
    node.hidden = true;
    node.replaceChildren();
    return;
  }
  const doc = node.ownerDocument || globalThis.document;
  const { title, detail } = accessBannerText(info);
  const strong = doc.createElement("strong");
  strong.className = "access-banner-title";
  strong.textContent = title;
  const span = doc.createElement("span");
  span.className = "access-banner-detail";
  span.textContent = detail;
  node.replaceChildren(strong, span);
  node.hidden = false;
}
