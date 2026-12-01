// The one-line banner at the top of a side panel that says the app can see the current tab. DOM only, text via textContent.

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

/** The banner's one line. `app` is "reader" or "agent". */
export function accessBannerText({ app, url }) {
  const entry = APPS[app] ?? APPS.reader;
  return `👁 ${entry.name} can see this tab (${siteLabel(url)}). ${entry.detail}`;
}

/** Shows the banner with `info` (`{ app, url }`), or hides and empties it when `info` is null. */
export function updateAccessBanner(node, info) {
  if (!node) return;
  if (!info) {
    node.hidden = true;
    node.textContent = "";
    node.removeAttribute?.("title");
    return;
  }
  const line = accessBannerText(info);
  node.textContent = line;
  node.setAttribute("title", line); // the line is cut with "…" in a narrow panel
  node.hidden = false;
}
