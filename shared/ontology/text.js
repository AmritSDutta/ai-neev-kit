// Text helpers for the ontology engine. Pure and deterministic: no randomness, no clock.

import { ONTOLOGY_LIMITS } from "./common.js";

const LETTER_OR_DIGIT = /[\p{L}\p{N}]/u;
const CJK = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u;

/** One character folded to its match form: "" (dropped), " ", or one character. Always one character or none. */
function foldChar(ch) {
  if (ch === "\u00ad" || ch === "\u200b" || ch === "\u200c" || ch === "\u200d" || ch === "\ufeff") return "";
  if (/\s/u.test(ch)) return " ";
  if (ch === "\u2018" || ch === "\u2019" || ch === "\u02bc" || ch === "\u2032") return "'";
  if (ch === "\u201c" || ch === "\u201d" || ch === "\u2033") return '"';
  if (ch === "\u2010" || ch === "\u2011" || ch === "\u2012" || ch === "\u2013" || ch === "\u2014" || ch === "\u2212") return "-";
  const lower = ch.toLowerCase();
  return lower.length === ch.length ? lower : ch;
}

/**
 * The one folding function. Lowercases, collapses whitespace, folds curly quotes and dashes to plain ones, and drops
 * soft hyphens and zero-width characters. Works one UTF-16 code unit at a time, as the reader's highlight finder does,
 * so the two agree on what matches.
 */
export function normalizeForMatch(text) {
  const input = String(text ?? "");
  let out = "";
  for (let i = 0; i < input.length; i++) {
    const f = foldChar(input[i]);
    if (!f) continue;
    if (f === " " && (!out.length || out[out.length - 1] === " ")) continue;
    out += f;
  }
  return out.endsWith(" ") ? out.slice(0, -1) : out;
}

const isWordChar = (ch) => ch !== undefined && ch !== "" && LETTER_OR_DIGIT.test(ch);

/** True when the folded phrase can sit inside other letters (scripts written without spaces). */
const unspaced = (phrase) => CJK.test(phrase);

/** Number of whole-word occurrences of `phrase` in `text`. Both are already folded. */
export function countOccurrences(text, phrase) {
  if (!phrase || !text) return 0;
  const loose = unspaced(phrase);
  let count = 0;
  let from = 0;
  for (;;) {
    const at = text.indexOf(phrase, from);
    if (at < 0) return count;
    if (loose || (!isWordChar(text[at - 1]) && !isWordChar(text[at + phrase.length]))) {
      count += 1;
      from = at + phrase.length;
    } else {
      from = at + 1;
    }
  }
}

/** Position of the first whole-word occurrence, or -1. */
export function firstOccurrence(text, phrase) {
  if (!phrase || !text) return -1;
  const loose = unspaced(phrase);
  let from = 0;
  for (;;) {
    const at = text.indexOf(phrase, from);
    if (at < 0) return -1;
    if (loose || (!isWordChar(text[at - 1]) && !isWordChar(text[at + phrase.length]))) return at;
    from = at + 1;
  }
}

/** All whole-word occurrences as `[start, end)` pairs. */
export function occurrenceSpans(text, phrase) {
  const spans = [];
  if (!phrase || !text) return spans;
  const loose = unspaced(phrase);
  let from = 0;
  for (;;) {
    const at = text.indexOf(phrase, from);
    if (at < 0) return spans;
    if (loose || (!isWordChar(text[at - 1]) && !isWordChar(text[at + phrase.length]))) {
      spans.push([at, at + phrase.length]);
      from = at + phrase.length;
    } else {
      from = at + 1;
    }
  }
}

/**
 * The forms a folded phrase can take on the page: itself, with a plural `s` or `es` added to its last word, and
 * with a trailing plural removed. Only the last word changes. Deterministic.
 */
export function variantsOf(folded) {
  const set = new Set([folded]);
  if (!folded || unspaced(folded)) return [...set];
  set.add(`${folded}s`);
  set.add(`${folded}es`);
  if (folded.length > 3 && folded.endsWith("s") && !folded.endsWith("ss")) set.add(folded.slice(0, -1));
  if (folded.length > 4 && folded.endsWith("es")) set.add(folded.slice(0, -2));
  if (folded.length > 4 && folded.endsWith("ies")) set.add(`${folded.slice(0, -3)}y`);
  if (folded.length > 3 && folded.endsWith("y") && !/[aeiou]y$/.test(folded)) set.add(`${folded.slice(0, -1)}ies`);
  return [...set];
}

/** Counts occurrences of any variant of a phrase in a folded text. Variants never overlap, because of the word boundaries. */
export function countVariants(text, variants) {
  let n = 0;
  for (const v of variants) n += countOccurrences(text, v);
  return n;
}

/** The first whole-word occurrence of any variant: `{ start, end }`, or null. */
export function firstVariantSpan(text, variants) {
  let best = null;
  for (const v of variants) {
    const at = firstOccurrence(text, v);
    if (at >= 0 && (!best || at < best.start || (at === best.start && v.length > best.end - best.start))) best = { start: at, end: at + v.length };
  }
  return best;
}

/** A lowercase slug of a label: letters and digits from any script, other characters to `-`. Never empty. */
export function slugKey(label, max = ONTOLOGY_LIMITS.maxKeyChars) {
  const slug = String(label ?? "").normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-+|-+$/g, "").slice(0, max).replace(/-+$/g, "");
  return slug || "topic";
}

const ABBREVIATIONS = new Set(["e.g.", "i.e.", "etc.", "vs.", "dr.", "mr.", "mrs.", "ms.", "prof.", "inc.", "ltd.", "fig.", "no.", "approx.", "cf.", "st."]);

/**
 * Splits page text into sentences. The text is blocks separated by newlines (as `extractPage` makes it). A block
 * ends a sentence. Inside a block a sentence ends at `.`, `!`, `?` followed by a space, or after `。！？`. A few common
 * abbreviations do not end one. Fragments under 2 characters are dropped. At most `max` sentences are returned.
 */
export function splitSentences(text, max = 5000) {
  const out = [];
  for (const block of String(text ?? "").split(/\r?\n/)) {
    const trimmed = block.replace(/\s+/g, " ").trim().replace(/^(?:[-*•·]|\d+[.)])\s+/u, "");
    if (!trimmed) continue;
    let start = 0;
    const re = /[.!?…]+["')\]”’]*\s+|[。！？]+/gu;
    let m;
    while ((m = re.exec(trimmed)) !== null) {
      const end = m.index + m[0].length;
      const piece = trimmed.slice(start, end).trim();
      const lastWord = piece.split(" ").pop().toLowerCase();
      if (ABBREVIATIONS.has(lastWord) || /^[a-z]\.$/i.test(lastWord)) continue; // not a sentence end
      if (piece.length >= 2) out.push(piece);
      start = end;
      if (out.length >= max) return out;
    }
    const rest = trimmed.slice(start).trim();
    if (rest.length >= 2) out.push(rest);
    if (out.length >= max) return out.slice(0, max);
  }
  return out;
}

/** Cuts `text` to at most `max` characters at a word boundary, adding `…` when it was cut. The result is never longer than `max`. */
export function clipText(text, max) {
  const t = String(text ?? "").replace(/\s+/g, " ").trim();
  if (t.length <= max) return t;
  const room = Math.max(1, max - 1);
  let cut = t.lastIndexOf(" ", room);
  if (cut < room / 2) cut = room;
  return `${t.slice(0, cut).replace(/[\s,;:.\-–—]+$/u, "")}…`;
}

export const wordCount = (text) => String(text ?? "").trim().split(/\s+/).filter(Boolean).length;
