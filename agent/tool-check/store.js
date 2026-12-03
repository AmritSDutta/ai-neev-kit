// The single most recent tool check result, kept in the extension's local storage under "explorer_toolCheck".
// `storage` has promise get/set like the Chrome storage.local area. Pure: no extension API call here.

import { storedName } from "../../shared/data/storage-names.js";

export const TOOL_CHECK_KEY = storedName("explorer", "toolCheck");
/** The section of the agent's settings page that shows the full result. */
export const TOOL_CHECK_HASH = "#tool-check";

const clip = (value, max) => String(value ?? "").slice(0, max);
const MAX_ORIGIN_CHARS = 2000;

/** `{ savedOn, rulesRevision }` when the review used the saved WebMCP rules, otherwise null. A record from before this field reads as null. */
function cleanBaseline(baseline) {
  if (!baseline || typeof baseline !== "object") return null;
  const savedOn = clip(baseline.savedOn, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(savedOn) || !Number.isInteger(baseline.rulesRevision) || baseline.rulesRevision < 1) return null;
  return { savedOn, rulesRevision: baseline.rulesRevision };
}

function cleanReview(review) {
  if (!review || typeof review !== "object") return null;
  const verdict = review.verdict === "dangerous" ? "dangerous" : review.verdict === "ok" ? "ok" : null;
  if (!verdict) return null;
  const out = {
    verdict,
    suggestions: Array.isArray(review.suggestions) ? review.suggestions.map((s) => clip(s, 200)) : [],
    moreSuggestions: Number.isInteger(review.moreSuggestions) ? review.moreSuggestions : 0,
    reasons: Array.isArray(review.reasons)
      ? review.reasons.map((r) => ({ tool: clip(r?.tool, 200), reason: clip(r?.reason, 300), quote: clip(r?.quote, 200) }))
      : [],
    moreReasons: Number.isInteger(review.moreReasons) ? review.moreReasons : 0,
    modelSaysRead: review.modelSaysRead === true,
  };
  if (verdict === "ok") {
    const score = Number.isFinite(review.score) ? Math.min(100, Math.max(0, Math.round(review.score))) : null;
    if (score === null) return null;
    out.score = score;
    out.label = typeof review.label === "string" && review.label ? review.label : "Poor";
  }
  return out;
}

function cleanRecord(entry) {
  if (!entry || typeof entry !== "object") return null;
  const review = cleanReview(entry.review);
  if (!review) return null;
  if (typeof entry.checkedAt !== "string") return null;
  return {
    review,
    checked: Number.isInteger(entry.checked) ? entry.checked : 0,
    origins: Array.isArray(entry.origins) ? entry.origins.map((o) => clip(o, MAX_ORIGIN_CHARS)).slice(0, 10) : [],
    hostsRead: Array.isArray(entry.hostsRead) ? entry.hostsRead.map((h) => clip(h, 200)) : [],
    webToolCount: Number.isInteger(entry.webToolCount) ? entry.webToolCount : 0,
    baseline: cleanBaseline(entry.baseline),
    checkedAt: entry.checkedAt,
  };
}

/**
 * @param {object} options
 * @param {{get(keys: string[]): Promise<object>, set(obj: object): Promise<void>}} options.storage
 * @param {() => string} [options.now] defaults to the current time as an ISO string
 */
export function createToolCheckStore({ storage, now = () => new Date().toISOString() }) {
  return {
    /** The stored record, or null when none has ever been saved or it could not be read back. */
    async load() {
      const stored = (await storage.get([TOOL_CHECK_KEY]))?.[TOOL_CHECK_KEY];
      return cleanRecord(stored);
    },
    /**
     * Overwrites the stored record with `{ review, checked, origins, hostsRead, webToolCount, baseline }`. `review` must already
     * be a validated result from `parseReview` (an `ok` or `dangerous` verdict); anything else is rejected and nothing
     * is written, so a failed or unreadable check never erases the last good result.
     */
    async save({ review, checked, origins, hostsRead, webToolCount, baseline = null }) {
      const record = cleanRecord({ review, checked, origins, hostsRead, webToolCount, baseline, checkedAt: now() });
      if (!record) return false;
      await storage.set({ [TOOL_CHECK_KEY]: record });
      return true;
    },
    /** Deletes the stored record, the same way `reader/notes.js`'s `clear()` empties its own key. */
    async clear() {
      await storage.set({ [TOOL_CHECK_KEY]: null });
    },
  };
}
