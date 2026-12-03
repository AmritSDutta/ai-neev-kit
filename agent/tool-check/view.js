// The result card. DOM only; every value is set with textContent, and the only links are the two fixed sources.

import { el } from "../../shared/ui/dom.js";
import { STANDARD_HOSTS, STANDARD_URLS } from "./prompt.js";
import { MAX_RAW_CHARS } from "./parse.js";

export const SETUP_MESSAGE = "Set up a language model first: open Settings and add an API key.";
export const BUSY_MESSAGE = "A reply is being written. Wait for it to finish, then choose Check tools again.";
export const RUNNING_MESSAGE = "Checking the tools against the current standard…";
export const DANGER_MESSAGE = "These tools show signs of risk. Do not let the assistant use them unless you trust this site, and read each approval closely.";
export const NOTE_MESSAGE = "This is an AI review of the tool descriptions and schemas. It can be wrong, it does not run the tools, and it cannot prove they are safe. It sent the tool list to your selected model provider.";

const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;

/** One line that says whether the current standard was really read. It comes from what was fetched, not from the model. */
export function standardLine({ hostsRead = [], webToolCount = 0 }) {
  if (hostsRead.length >= STANDARD_HOSTS.length) return "Read the current standard from both sources.";
  if (hostsRead.length === 1) return `Read the current standard from ${hostsRead[0]} only. The other source could not be read.`;
  if (webToolCount > 0) return "Could not read the current standard (the fetch failed, or the model did not try). The model judged from what it already knew.";
  return "Did not read the current standard, because web search is off. The model judged from what it already knew. Turn on web search in Settings to let it read the current standard.";
}

/** One line for a review that also used the saved WebMCP rules. It never changes what `standardLine` says about the live pages. */
export function baselineLine({ savedOn, rulesRevision }) {
  return `Also used the saved WebMCP rules from ${savedOn} (revision ${rulesRevision}). The live pages are the current standard.`;
}

function sourceLinks(doc) {
  const p = el(doc, "p", "tool-check-sources", "Sources: ");
  STANDARD_URLS.forEach((url, i) => {
    if (i) p.append(" and ");
    const link = el(doc, "a", "", url);
    link.setAttribute("href", url);
    link.setAttribute("target", "_blank");
    link.setAttribute("rel", "noopener noreferrer");
    p.append(link);
  });
  return p;
}

function reviewBody(doc, state, body, { maxItems } = {}) {
  const { review, checked = 0, origins = [], hostsRead, webToolCount, baseline = null } = state;
  body.append(el(doc, "p", "tool-check-meta", `Checked ${plural(checked, "tool")}${origins.length ? ` from ${origins.join(", ")}` : ""}.`));

  if (review.verdict === "dangerous") {
    const banner = el(doc, "div", "tool-check-banner");
    banner.setAttribute("role", "alert");
    banner.append(el(doc, "strong", "tool-check-verdict", "Dangerous"), el(doc, "p", "", DANGER_MESSAGE));
    body.append(banner);
    const shown = typeof maxItems === "number" ? review.reasons.slice(0, maxItems) : review.reasons;
    const hiddenCount = review.reasons.length - shown.length + review.moreReasons;
    if (shown.length) {
      const list = el(doc, "ul", "tool-check-list");
      for (const r of shown) {
        const item = el(doc, "li", "");
        item.append(el(doc, "strong", "", r.tool || "A tool"), ` ${r.reason}`.trimEnd());
        if (r.quote) item.append(" ", el(doc, "q", "tool-check-quote", r.quote));
        list.append(item);
      }
      body.append(list);
      if (hiddenCount) body.append(el(doc, "p", "muted", `and ${plural(hiddenCount, "more reason")} not shown.`));
    } else {
      body.append(el(doc, "p", "muted", "The model gave no reason."));
    }
  } else {
    body.append(el(doc, "p", "tool-check-verdict", `Score ${review.score}/100 · ${review.label}`));
    const shown = typeof maxItems === "number" ? review.suggestions.slice(0, maxItems) : review.suggestions;
    const hiddenCount = review.suggestions.length - shown.length + review.moreSuggestions;
    if (shown.length) {
      const list = el(doc, "ol", "tool-check-list");
      for (const s of shown) list.append(el(doc, "li", "", s));
      body.append(list);
      if (hiddenCount) body.append(el(doc, "p", "muted", `and ${plural(hiddenCount, "more suggestion")} not shown.`));
    } else {
      body.append(el(doc, "p", "", "Nothing to improve was found."));
    }
  }
  body.append(el(doc, "p", "tool-check-standard", standardLine({ hostsRead, webToolCount })));
  if (baseline) body.append(el(doc, "p", "tool-check-standard", baselineLine(baseline)));
}

/** Whether `review` has more suggestions or reasons than `maxItems` fully shows. */
function hasMore(review, maxItems) {
  const items = review.verdict === "dangerous" ? review.reasons : review.suggestions;
  const more = review.verdict === "dangerous" ? review.moreReasons : review.moreSuggestions;
  return items.length > maxItems || more > 0;
}

/** Suggestions or reasons shown in the side panel's short card. The full list is on the settings page. */
export const SHORT_CARD_MAX_ITEMS = 2;
export const OPEN_FULL_LABEL = "Open the full analysis";
export const SEE_FULL_LABEL = "See this result on the settings page";

/**
 * state: { kind: "running" | "setup" | "busy" | "error" | "unreadable" | "review", ... }.
 * `onOpenFull`, when given and `state.kind === "review"`, caps the shown items to `SHORT_CARD_MAX_ITEMS` and adds a
 * trailing link that calls `onOpenFull()`: "Open the full analysis" when something was cut, otherwise a plainer
 * link to the same place. With no `onOpenFull`, the review renders in full (used by the settings page).
 * Returns `{ card, heading }`; `heading` is what keyboard focus moves to when a result appears.
 */
export function renderCheckCard(doc, state, { onClose, onOpenFull } = {}) {
  const card = el(doc, "div", "tool-check-card");
  const head = el(doc, "div", "tool-check-head");
  const heading = el(doc, "h2", "tool-check-title", "Tool check");
  heading.setAttribute("tabindex", "-1");
  head.append(heading);
  if (typeof onClose === "function") {
    const close = el(doc, "button", "tool-check-close", "Close");
    close.type = "button";
    close.setAttribute("aria-label", "Close the tool check");
    close.addEventListener("click", () => onClose());
    head.append(close);
  }

  const body = el(doc, "div", "tool-check-body");
  if (state.kind === "running") body.append(el(doc, "p", "tool-check-running", RUNNING_MESSAGE));
  else if (state.kind === "setup") body.append(el(doc, "p", "", SETUP_MESSAGE));
  else if (state.kind === "busy") body.append(el(doc, "p", "", BUSY_MESSAGE));
  else if (state.kind === "error") body.append(el(doc, "p", "tool-check-error", `The check failed: ${state.message}`));
  else if (state.kind === "unreadable") {
    body.append(el(doc, "p", "", "The model's reply could not be read as a review. Choose Check tools to try again."));
    const raw = String(state.raw ?? "").slice(0, MAX_RAW_CHARS);
    if (raw) {
      const details = el(doc, "details", "tool-check-raw");
      details.append(el(doc, "summary", "", "What the model said"), el(doc, "pre", "", raw));
      body.append(details);
    }
  } else if (state.kind === "review") {
    const capped = typeof onOpenFull === "function";
    reviewBody(doc, state, body, capped ? { maxItems: SHORT_CARD_MAX_ITEMS } : {});
    if (capped) {
      const link = el(doc, "button", "tool-check-link", hasMore(state.review, SHORT_CARD_MAX_ITEMS) ? OPEN_FULL_LABEL : SEE_FULL_LABEL);
      link.type = "button";
      link.addEventListener("click", () => onOpenFull());
      body.append(link);
    }
  }

  card.append(head, body);
  if (state.kind !== "running") card.append(el(doc, "p", "tool-check-note", NOTE_MESSAGE), sourceLinks(doc));
  return { card, heading };
}
