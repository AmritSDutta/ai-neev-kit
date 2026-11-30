// A model-chosen fetch or scrape can carry the conversation to any host, so it needs the user's approval
// unless every address is on the page the user is reading, or in the message the user just typed.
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
 * @param {(request: object) => Promise<string>} options.requestApproval shows the approval bar
 * @param {number} [options.timeoutMs] defaults to 60,000
 */
export function createEgressGuard({ allowedHosts, requestApproval, timeoutMs = APPROVAL_TIMEOUT_MS }) {
  const allowed = () => {
    const list = typeof allowedHosts === "function" ? allowedHosts() : allowedHosts;
    return new Set([...(list ?? [])].map(normalizeHost).filter(Boolean));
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
      const outside = [...new Set(urls.map(hostOfUrl).filter((h) => h !== null && !known.has(h)))];
      if (!outside.length) return execute();

      const hostList = outside.join(", ");
      const reason = outside.length === 1
        ? `${hostList} is not the page you are on, and you did not type it in your message.`
        : `${hostList} are not the page you are on, and you did not type them in your message.`;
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
