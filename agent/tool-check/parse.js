// Reads the model's review. The reply is data: only the fields below are kept, each is limited, and anything else is dropped.

export const MAX_SUGGESTIONS = 10;
export const MAX_REASONS = 10;
export const MAX_SUGGESTION_CHARS = 110;
export const MAX_QUOTE_CHARS = 80;
export const MAX_RAW_CHARS = 1000;

const MAX_TOOL_CHARS = 80;
const MAX_REASON_CHARS = 160;
const MAX_JSON_ATTEMPTS = 5;

/** 90 and up Good, 70 and up Fair, 50 and up Weak, otherwise Poor. The label always follows the score. */
export function labelFor(score) {
  if (score >= 90) return "Good";
  if (score >= 70) return "Fair";
  if (score >= 50) return "Weak";
  return "Poor";
}

const clean = (value, max) => {
  if (typeof value !== "string") return "";
  const text = value.replace(/\s+/g, " ").trim();
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
};

/** The text of each balanced `{ ... }` in `text`, in order, skipping braces inside strings. */
function* objectCandidates(text) {
  for (let start = text.indexOf("{"); start !== -1; start = text.indexOf("{", start + 1)) {
    let depth = 0;
    let inString = false;
    let escaped = false;
    for (let i = start; i < text.length; i++) {
      const ch = text[i];
      if (inString) {
        if (escaped) escaped = false;
        else if (ch === "\\") escaped = true;
        else if (ch === "\"") inString = false;
      } else if (ch === "\"") inString = true;
      else if (ch === "{") depth += 1;
      else if (ch === "}") {
        depth -= 1;
        if (depth === 0) {
          yield text.slice(start, i + 1);
          break;
        }
      }
    }
  }
}

function findObject(text) {
  let attempts = 0;
  for (const candidate of objectCandidates(text)) {
    if (attempts++ >= MAX_JSON_ATTEMPTS) return null;
    try {
      const value = JSON.parse(candidate);
      if (value && typeof value === "object" && !Array.isArray(value)) return value;
    } catch {
      // try the next one
    }
  }
  return null;
}

/**
 * Returns `{ verdict, score?, label?, suggestions, moreSuggestions, reasons, moreReasons, modelSaysRead }`, or `null`
 * when the reply has no usable review.
 */
export function parseReview(text) {
  if (typeof text !== "string") return null;
  const raw = findObject(text);
  if (!raw) return null;
  const verdict = typeof raw.verdict === "string" ? raw.verdict.trim().toLowerCase() : "";
  if (verdict !== "ok" && verdict !== "dangerous") return null;

  const out = { verdict, suggestions: [], moreSuggestions: 0, reasons: [], moreReasons: 0, modelSaysRead: raw.readStandard === true };

  if (verdict === "ok") {
    const score = typeof raw.score === "number" ? raw.score : Number.NaN;
    if (!Number.isFinite(score)) return null;
    out.score = Math.min(100, Math.max(0, Math.round(score)));
    out.label = labelFor(out.score);
    const all = (Array.isArray(raw.suggestions) ? raw.suggestions : []).map((s) => clean(s, MAX_SUGGESTION_CHARS)).filter(Boolean);
    out.suggestions = all.slice(0, MAX_SUGGESTIONS);
    out.moreSuggestions = Math.max(0, all.length - MAX_SUGGESTIONS);
    return out;
  }

  const all = (Array.isArray(raw.reasons) ? raw.reasons : [])
    .filter((r) => r && typeof r === "object")
    .map((r) => ({ tool: clean(r.tool, MAX_TOOL_CHARS), reason: clean(r.reason, MAX_REASON_CHARS), quote: clean(r.quote, MAX_QUOTE_CHARS) }))
    .filter((r) => r.reason || r.quote);
  out.reasons = all.slice(0, MAX_REASONS);
  out.moreReasons = Math.max(0, all.length - MAX_REASONS);
  return out;
}
