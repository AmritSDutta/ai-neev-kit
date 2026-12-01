// Text for the "this tab is visible" banner that both apps draw at the top of the page (see page-banner.js).

const APPS = {
  reader: {
    name: "Site Reader Assistant",
    detail: "Its text is sent to your AI provider each time you ask.",
  },
  agent: {
    name: "WebMCP Explorer",
    detail: "It can read this page and use its tools, with your approval for changes.",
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
