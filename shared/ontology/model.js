// The ontology record: how to check one, how to name its page, and how to turn it into view-ready data.
// Version 1 is the only version. Nothing has been released, so no older shape is read.
// Pure: no storage, no DOM. Apps decide where a record is kept.

import { ONTOLOGY_LIMITS, RELATION_TYPES, ANNOTATION_LIMITS } from "./common.js";
import { wordCount } from "./text.js";

export const RECORD_VERSION = 1;
export const RELATION_ORIGINS = Object.freeze(["page", "general"]);

const RECORD_KEYS = ["version", "id", "source", "terms", "relations", "dropped", "annotations"];
const SOURCE_KEYS = ["url", "title", "analyzedAt", "provider", "model", "truncated", "analyzedChars", "short"];
const TERM_KEYS = ["key", "label", "count", "score", "inTitle", "definition", "definitionFrom"];
const RELATION_KEYS = ["from", "to", "type", "origin", "evidence", "weight"];

const isObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const sameKeys = (obj, keys) => Object.keys(obj).length === keys.length && keys.every((k) => k in obj);
const isInt = (v, min = 0) => Number.isInteger(v) && v >= min;
const isText = (v, max, min = 0) => typeof v === "string" && v.length >= min && v.length <= max;

/**
 * The address a page is saved under: the URL without its `#hash`. Two visits to the same page give the same key.
 * An address that cannot be parsed is returned trimmed and cut, so a caller always gets a string.
 */
export function urlKey(url) {
  const raw = String(url ?? "").trim();
  try {
    const u = new URL(raw);
    u.hash = "";
    return u.href.slice(0, 2000);
  } catch {
    return raw.slice(0, 2000);
  }
}

/** True only for a version 1 record with exactly its fields and every limit respected. */
export function validateRecord(value) {
  const L = ONTOLOGY_LIMITS;
  if (!isObject(value) || !sameKeys(value, RECORD_KEYS) || value.version !== RECORD_VERSION) return false;
  if (!isText(value.id, 200) || !isInt(value.dropped)) return false;

  const s = value.source;
  if (!isObject(s) || !sameKeys(s, SOURCE_KEYS)) return false;
  if (!isText(s.url, 2000) || !isText(s.title, 300) || !isText(s.analyzedAt, 40) || !isText(s.provider, 100) || !isText(s.model, 200)) return false;
  if (typeof s.truncated !== "boolean" || typeof s.short !== "boolean" || !isInt(s.analyzedChars)) return false;

  if (!Array.isArray(value.terms) || value.terms.length < 1 || value.terms.length > L.maxTerms) return false;
  if (s.short !== value.terms.length < L.minTerms) return false;
  const keys = new Set();
  for (const t of value.terms) {
    if (!isObject(t) || !sameKeys(t, TERM_KEYS)) return false;
    if (typeof t.key !== "string" || !/^[\p{L}\p{N}-]{1,64}$/u.test(t.key) || keys.has(t.key)) return false;
    keys.add(t.key);
    if (!isText(t.label, L.maxLabelChars, 1) || wordCount(t.label) > L.maxLabelWords) return false;
    if (!isInt(t.count, 1) || typeof t.score !== "number" || !(t.score >= 0 && t.score <= 1) || typeof t.inTitle !== "boolean") return false;
    if (!isText(t.definition, L.maxDefinitionChars, 1) || (t.definitionFrom !== "page" && t.definitionFrom !== "model")) return false;
  }

  if (!Array.isArray(value.relations) || value.relations.length > L.maxRelations) return false;
  const pairs = new Set();
  for (const r of value.relations) {
    if (!isObject(r) || !sameKeys(r, RELATION_KEYS)) return false;
    if (!keys.has(r.from) || !keys.has(r.to) || r.from === r.to || !RELATION_TYPES.includes(r.type) || !RELATION_ORIGINS.includes(r.origin)) return false;
    // a page relation rests on a sentence of the page; a general one has none
    if (r.origin === "page" ? !isText(r.evidence, L.maxEvidenceChars, 1) || !isInt(r.weight, 1) : r.evidence !== "" || r.weight !== 0) return false;
    const pair = [r.from, r.to].sort().join("|");
    if (pairs.has(pair)) return false;
    pairs.add(pair);
  }
  // annotations: topic key -> 1 to 3 short strings, only for topics in the record
  const a = value.annotations;
  if (!isObject(a)) return false;
  for (const [key, items] of Object.entries(a)) {
    if (!keys.has(key) || !Array.isArray(items) || items.length < 1 || items.length > ANNOTATION_LIMITS.maxPerTopic) return false;
    if (!items.every((item) => isText(item, ANNOTATION_LIMITS.maxChars, 1))) return false;
  }
  return true;
}

/**
 * View-ready data for a valid record. Views read this and never the record's raw arrays.
 * `nodes`: one per topic (`degree` is how many relations touch it, `top` marks the five best scored).
 * `edges`: one per relation, with its `origin`. `termByKey`: a Map from key to term.
 */
export function buildGraph(record) {
  const terms = Array.isArray(record?.terms) ? record.terms : [];
  const relations = Array.isArray(record?.relations) ? record.relations : [];
  const degree = new Map(terms.map((t) => [t.key, 0]));
  for (const r of relations) {
    if (degree.has(r.from)) degree.set(r.from, degree.get(r.from) + 1);
    if (degree.has(r.to)) degree.set(r.to, degree.get(r.to) + 1);
  }
  const top = new Set(
    [...terms].sort((a, b) => b.score - a.score || b.count - a.count || (a.label < b.label ? -1 : 1)).slice(0, 5).map((t) => t.key),
  );
  return {
    nodes: terms.map((t) => ({ key: t.key, label: t.label, count: t.count, degree: degree.get(t.key) ?? 0, top: top.has(t.key) })),
    edges: relations.map((r) => ({ from: r.from, to: r.to, type: r.type, evidence: r.evidence, weight: r.weight, origin: r.origin })),
    termByKey: new Map(terms.map((t) => [t.key, t])),
  };
}
