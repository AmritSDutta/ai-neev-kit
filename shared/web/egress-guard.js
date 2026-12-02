// A model-chosen fetch or scrape can carry the conversation to any host, so it needs the user's approval
// unless every address is on the page the user is reading, or in the message the user just typed.
// An address on such a host that carries data after "?" also asks, unless it is exactly the page's address or one
// the user typed: a query string is where text from the conversation would be put.
// Search tools are not gated: their query goes to the search vendor, and the attacker cannot read it.
//
// Hosts that came back in search results never count as allowed. An injection usually arrives through a result,
// so the attacker's host would already be on that list.

import { askWithTimeout, APPROVAL_CHOICES, APPROVAL_TIMEOUT_MS } from "../approval/ask.js";
import { normalizeHost } from "./url-guard.js";

/** Tool name -> how to read its addresses from the arguments. */
const GATED = {
  builtin_firecrawl_scrape: (args) => [args?.url],
  builtin_tinyfish_fetch: (args) => (Array.isArray(args?.urls) ? args.urls : []),
};

/** True for a tool the guard checks. */
export function isEgressTool(toolName) {
  return Object.hasOwn(GATED, toolName);
}

/**
 * The addresses a gated tool call would fetch (strings only), or `null` when the tool is not gated.
 * Missing or malformed arguments give an empty list; the tool itself rejects them.
 */
export function urlsFor(toolName, args) {
  if (!isEgressTool(toolName)) return null;
  return GATED[toolName](args).filter((u) => typeof u === "string" && u.trim() !== "").map((u) => u.trim());
}

/** The normalized host of an http or https address, or `null` for anything else (the tool will refuse those). */
export function hostOfUrl(value) {
  let url;
  try {
    url = new URL(String(value));
  } catch {
    return null;
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return null;
  const host = normalizeHost(url.hostname);
  return host || null;
}

const URL_IN_TEXT = /https?:\/\/[^\s<>"'`)\]}]+/gi;
const DOMAIN_IN_TEXT = /(?<![\w@.-])((?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24})(?![\w-])/gi;
const IPV4_IN_TEXT = /(?<![\w.])(\d{1,3}(?:\.\d{1,3}){3})(?!\w|\.\w)/g;

/** The address in a canonical form (`new URL(...).href`), or `null` when it is not an http or https address. */
function canonicalUrl(value) {
  try {
    const url = new URL(String(value).trim());
    return url.protocol === "http:" || url.protocol === "https:" ? url.href : null;
  } catch {
    return null;
  }
}

const hasQuery = (value) => {
  try {
    return new URL(String(value).trim()).search.length > 1;
  } catch {
    return false;
  }
};

/** Full http(s) addresses the user typed in a message, in canonical form. */
export function urlsInText(message) {
  const urls = new Set();
  for (const match of String(message ?? "").matchAll(URL_IN_TEXT)) {
    const url = canonicalUrl(match[0].replace(/[.,;:!?]+$/, ""));
    if (url) urls.add(url);
  }
  return urls;
}

/** Hosts the user typed in a message: full http(s) addresses, bare domains such as `example.com/page`, and IPv4 addresses. */
export function hostsInText(message) {
  const hosts = new Set();
  const text = String(message ?? "");
  const add = (candidate) => {
    const host = hostOfUrl(`http://${candidate}`);
    if (host) hosts.add(host);
  };
  for (const match of text.matchAll(URL_IN_TEXT)) {
    const host = hostOfUrl(match[0].replace(/[.,;:!?]+$/, ""));
    if (host) hosts.add(host);
  }
  for (const match of text.matchAll(DOMAIN_IN_TEXT)) add(match[1]);
  for (const match of text.matchAll(IPV4_IN_TEXT)) add(match[1]);
  return hosts;
}

/**
 * @param {object} options
 * @param {Iterable<string> | (() => Iterable<string>)} options.allowedHosts hosts that need no approval (the active tab's host plus the hosts in the user's message)
 * @param {Iterable<string> | (() => Iterable<string>)} [options.allowedUrls] exact addresses that need no approval even with a query string (the page's own address and the addresses in the user's message)
 * @param {(request: object) => Promise<string>} options.requestApproval shows the approval bar
 * @param {number} [options.timeoutMs] defaults to 60,000
 */
export function createEgressGuard({ allowedHosts, allowedUrls = [], requestApproval, timeoutMs = APPROVAL_TIMEOUT_MS }) {
  const allowed = () => {
    const list = typeof allowedHosts === "function" ? allowedHosts() : allowedHosts;
    return new Set([...(list ?? [])].map(normalizeHost).filter(Boolean));
  };
  const exact = () => {
    const list = typeof allowedUrls === "function" ? allowedUrls() : allowedUrls;
    return new Set([...(list ?? [])].map(canonicalUrl).filter(Boolean));
  };

  return {
    /**
     * Runs `execute()` for the tool call, asking first when the call would fetch a host that is not allowed.
     * A denial (or no answer within 60 seconds) throws before `execute` runs, so nothing is sent and the caller's
     * web budget is not used.
     */
    async run(toolName, args, execute) {
      const urls = urlsFor(toolName, args);
      if (urls === null) return execute();
      const known = allowed();
      const typed = exact();
      const outside = [...new Set(urls.map(hostOfUrl).filter((h) => h !== null && !known.has(h)))];
      // on an allowed host, an address with a query string asks too, unless it is exactly one the page or the user gave
      const carrying = urls.filter((u) => {
        const host = hostOfUrl(u);
        return host !== null && known.has(host) && hasQuery(u) && !typed.has(canonicalUrl(u));
      });
      if (!outside.length && !carrying.length) return execute();

      const hostList = [...new Set([...outside, ...carrying.map(hostOfUrl)])].join(", ");
      const reason = outside.length
        ? (outside.length === 1
          ? `${outside.join(", ")} is not the page you are on, and you did not type it in your message.`
          : `${outside.join(", ")} are not the page you are on, and you did not type them in your message.`)
        : "The address carries data after \"?\", and it is not the page's address or one you typed.";
      const { choice, timedOut } = await askWithTimeout({
        requestApproval,
        request: { kind: "egress", tool: { name: toolName }, urls, reason },
        timeoutMs,
      });
      if (choice !== APPROVAL_CHOICES.ONCE) {
        throw new Error(`The user did not allow fetching ${hostList}.${timedOut ? " No answer within 60 seconds." : ""}`);
      }
      return execute();
    },
  };
}
