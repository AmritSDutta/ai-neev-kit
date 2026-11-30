// Host access for custom endpoints. The manifest lists the standard API hosts. A user-chosen base URL
// (OpenAI-compatible or a changed OpenAI URL) needs permission for that host, requested when settings are saved.

export const STANDARD_HOSTS = Object.freeze(["https://api.openai.com"]);

/** Origin patterns (`https://host/*`) that the saved settings need beyond the manifest's host list. */
export function hostPatternsFor(settings) {
  const patterns = new Set();
  for (const key of ["openaiBaseUrl", "customBaseUrl"]) {
    const text = String(settings?.[key] || "").trim();
    if (!text) continue;
    let url;
    try {
      url = new URL(text);
    } catch {
      continue;
    }
    if (url.protocol !== "https:" && url.protocol !== "http:") continue;
    if (STANDARD_HOSTS.includes(url.origin)) continue;
    patterns.add(`${url.protocol}//${url.hostname}/*`);
  }
  return [...patterns];
}
