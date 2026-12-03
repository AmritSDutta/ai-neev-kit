// Reads a model's reply tolerantly. Models differ a lot, so this accepts any reasonable shape and needs no particular
// key names. It returns plain strings only. Pure: no network, no DOM.

import { ONTOLOGY_LIMITS } from "./common.js";
import { normalizeForMatch, wordCount } from "./text.js";

const MAX_REPLY_CHARS = 200000;
const LIST_KEYS = ["topics", "topic", "terms", "keywords", "concepts", "questions", "items", "list", "results", "answer"];
const TEXT_KEYS = ["term", "topic", "name", "label", "title", "question", "phrase", "keyword", "concept", "text", "value"];

function stripFences(text) {
  return text.replace(/```[A-Za-z0-9_-]*[ \t]*\r?\n?/g, "");
}

function parseJson(text) {
  const attempt = (s) => {
    try {
      return { value: JSON.parse(s) };
    } catch {
      try {
        return { value: JSON.parse(s.replace(/,\s*([}\]])/g, "$1")) };
      } catch {
        return null;
      }
    }
  };
  const whole = attempt(text.trim());
  if (whole) return whole.value;
  const o1 = text.indexOf("{");
  const o2 = text.lastIndexOf("}");
  const a1 = text.indexOf("[");
  const a2 = text.lastIndexOf("]");
  // try the outermost bracket pair that starts first
  const spans = [];
  if (o1 >= 0 && o2 > o1) spans.push([o1, o2]);
  if (a1 >= 0 && a2 > a1) spans.push([a1, a2]);
  spans.sort((a, b) => a[0] - b[0]);
  for (const [from, to] of spans) {
    const found = attempt(text.slice(from, to + 1));
    if (found) return found.value;
  }
  return undefined;
}

/** The first string field of an object, preferring the usual names. */
function textOf(item) {
  if (typeof item === "string") return item;
  if (typeof item === "number") return String(item);
  if (!item || typeof item !== "object" || Array.isArray(item)) return null;
  for (const key of TEXT_KEYS) if (typeof item[key] === "string") return item[key];
  for (const value of Object.values(item)) if (typeof value === "string") return value;
  return null;
}

/** Finds the list in a parsed value: a bare array, a well-known key, or the first array property (two levels deep). */
function findList(value, depth = 0) {
  if (Array.isArray(value)) return value;
  if (!value || typeof value !== "object" || depth > 2) return null;
  for (const key of LIST_KEYS) if (Array.isArray(value[key])) return value[key];
  for (const v of Object.values(value)) {
    if (Array.isArray(v)) return v;
  }
  for (const v of Object.values(value)) {
    const nested = findList(v, depth + 1);
    if (nested) return nested;
  }
  return null;
}

/** One line of a plain list, without its bullet, number, or wrapping quotes. */
function cleanLine(line) {
  return line
    .replace(/^\s*(?:[-*•·–—]|\d+\s*[.):])\s+/u, "")
    .replace(/^[\s"'“‘`[({]+|["'”’`,;.\]})\s]+$/gu, "")
    .replace(/\*\*|__/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** A plain sentence (ends with . ! or ? and has several words) is chatter, not an item. */
const isProse = (line) => /[.!?]["')\]]*\s*$/.test(line.trim()) && wordCount(line) >= 4;

function fromLines(text, allowProse) {
  const lines = text.split(/\r?\n/).filter((l) => l.trim());
  // one line: either "topics: a, b, c" or a bare comma list
  if (lines.length === 1) {
    const only = lines[0];
    const colon = only.indexOf(":");
    if (colon < 0 && !allowProse && isProse(only)) return [];
    return (colon >= 0 ? only.slice(colon + 1) : only).split(/[,;]/).map(cleanLine);
  }
  return lines.filter((l) => !/:\s*$/.test(l.trim()) && (allowProse || !isProse(l))).map(cleanLine);
}

/** Every string a reply offers, in order, from JSON in any reasonable shape or from a plain list. */
export function readStrings(reply, { allowProse = false } = {}) {
  const text = stripFences(String(reply ?? "").slice(0, MAX_REPLY_CHARS));
  const parsed = parseJson(text);
  if (parsed !== undefined) {
    const list = findList(parsed);
    if (list) return list.map(textOf).filter((s) => typeof s === "string");
    const single = textOf(parsed);
    if (typeof single === "string" && parsed && typeof parsed === "object") return [single];
    if (typeof parsed === "string") return fromLines(parsed, allowProse);
  }
  return fromLines(text, allowProse);
}

const dedupe = (items) => {
  const seen = new Set();
  const out = [];
  for (const item of items) {
    const key = normalizeForMatch(item);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(item);
  }
  return out;
};

/**
 * The topics in a reply, at most `maxCandidates`. Drops empty items, items over 80 characters or over six words, and
 * duplicates. Never throws. An empty array means nothing usable was found.
 */
export function readTopics(reply) {
  const limits = ONTOLOGY_LIMITS;
  const items = readStrings(reply)
    .map((s) => cleanLine(String(s)))
    .filter((s) => s && s.length <= limits.maxLabelChars && wordCount(s) <= limits.maxLabelWords && /[\p{L}\p{N}]/u.test(s));
  return dedupe(items).slice(0, limits.maxCandidates);
}

/** The questions in a reply (plain strings, not yet checked). Never throws. */
export function readQuestions(reply) {
  const items = readStrings(reply, { allowProse: true }).map((s) => String(s).replace(/\s+/g, " ").trim()).filter(Boolean);
  return dedupe(items).slice(0, 50);
}

const RELATION_LIST_KEYS = ["relations", "relationships", "links", "edges", "connections"];
const END_KEYS = [["from", "source", "a", "subject", "head"], ["to", "target", "b", "object", "tail"]];
const TYPE_KEYS = ["type", "relation", "kind", "label", "predicate"];

const firstString = (item, keys) => {
  for (const key of keys) if (typeof item[key] === "string" && item[key].trim()) return item[key];
  return "";
};

/**
 * The relations a reply proposes, as `{ from, to, type }` with topic labels (not yet checked against the topics). Accepts the
 * list under `relations` (or a similar key) with common names for the two ends and the type. Never throws. An empty array means
 * none were found. At most `maxRelations` are returned.
 */
export function readRelations(reply) {
  const parsed = parseJson(stripFences(String(reply ?? "").slice(0, MAX_REPLY_CHARS)));
  if (!parsed || typeof parsed !== "object") return [];
  const list = Array.isArray(parsed) ? null : RELATION_LIST_KEYS.map((k) => parsed[k]).find(Array.isArray);
  if (!list) return [];
  const out = [];
  for (const item of list) {
    if (!item || typeof item !== "object" || Array.isArray(item)) continue;
    const from = cleanLine(firstString(item, END_KEYS[0]));
    const to = cleanLine(firstString(item, END_KEYS[1]));
    if (!from || !to || from.length > ONTOLOGY_LIMITS.maxLabelChars || to.length > ONTOLOGY_LIMITS.maxLabelChars) continue;
    out.push({ from, to, type: cleanLine(firstString(item, TYPE_KEYS)).toLowerCase().replace(/[\s_]+/g, "-") });
    if (out.length >= ONTOLOGY_LIMITS.maxRelations) break;
  }
  return out;
}

/**
 * The annotations a reply proposes, as `[{ topic, items }]` (strings, not yet checked against the topics). Accepts
 * `{"annotations": [{"topic": "...", "items": [...]}]}`, a list of such objects, or an object from topic name to a list.
 * Never throws. An empty array means none were found.
 */
export function readAnnotations(reply) {
  const parsed = parseJson(stripFences(String(reply ?? "").slice(0, MAX_REPLY_CHARS)));
  if (!parsed || typeof parsed !== "object") return [];
  const body = !Array.isArray(parsed) && parsed.annotations !== undefined ? parsed.annotations : parsed;
  const strings = (v) => (Array.isArray(v) ? v : typeof v === "string" ? [v] : []).filter((s) => typeof s === "string").map((s) => s.replace(/\s+/g, " ").trim()).filter(Boolean);
  const out = [];
  if (Array.isArray(body)) {
    for (const item of body) {
      if (!item || typeof item !== "object" || Array.isArray(item)) continue;
      const topic = ["topic", "term", "name", "label"].map((k) => item[k]).find((v) => typeof v === "string" && v.trim());
      const items = strings(item.items ?? item.annotations ?? item.details ?? item.attributes ?? item.examples);
      if (topic && items.length) out.push({ topic: topic.trim(), items });
    }
  } else if (body && typeof body === "object") {
    for (const [topic, v] of Object.entries(body)) {
      const items = strings(v);
      if (topic.trim() && items.length) out.push({ topic: topic.trim(), items });
    }
  }
  return out.slice(0, 50);
}
