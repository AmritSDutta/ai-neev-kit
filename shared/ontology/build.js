// Turns the model's topics and relations and the page text into an ontology record. The checks happen here, in plain
// deterministic code: grounding against the page, counting, scoring, choosing 5 to 10 topics, the glossary, and keeping only
// relations whose ends are kept topics. The model proposes; the code never invents a topic or a relation. Pure: no network, no
// DOM, no clock, no randomness.

import { ONTOLOGY_LIMITS, KEEP_RULE, RELATION_TYPES, OntologyError } from "./common.js";
import {
  normalizeForMatch, splitSentences, clipText, countOccurrences, countVariants, firstOccurrence, occurrenceSpans, variantsOf, slugKey,
} from "./text.js";
import { urlKey, RECORD_VERSION } from "./model.js";

/* ---------- the page, prepared once ---------- */

const MAX_SENTENCES = 5000;

/** The page as sentences (`original` and `folded`), the folded title, and the folded headings. */
function preparePage(snapshot) {
  const text = typeof snapshot?.text === "string" ? snapshot.text : "";
  const headings = (Array.isArray(snapshot?.headings) ? snapshot.headings : []).map(normalizeForMatch).filter(Boolean);
  const sentences = [];
  for (const line of text.split(/\r?\n/)) {
    for (const original of splitSentences(line)) {
      if (sentences.length < MAX_SENTENCES) sentences.push({ original, folded: normalizeForMatch(original) });
    }
  }
  return { sentences, title: normalizeForMatch(snapshot?.title), headings };
}

const countInPage = (page, variants) => page.sentences.reduce((n, s) => n + countVariants(s.folded, variants), 0);

/* ---------- grouping, grounding, scoring ---------- */

/**
 * Groups candidates that are the same topic in different forms (case, singular and plural), checks each group against the
 * page, and counts its occurrences. A group with no occurrence in the page text is not grounded and is dropped.
 * `candidates` is an array of labels in the order the source listed them.
 */
function groundCandidates(candidates, page) {
  const groups = [];
  candidates.forEach((label, rank) => {
    const folded = normalizeForMatch(label);
    if (!folded) return;
    const variants = variantsOf(folded);
    const group = groups.find((g) => variants.some((v) => g.variants.has(v)));
    if (group) {
      group.surfaces.push({ label, folded, rank });
      for (const v of variants) group.variants.add(v);
    } else {
      groups.push({ surfaces: [{ label, folded, rank }], variants: new Set(variants) });
    }
  });
  const total = Math.max(1, candidates.length);
  const grounded = [];
  for (const g of groups) {
    const variants = [...g.variants];
    const count = countInPage(page, variants);
    if (count < 1) continue;
    // the label is the surface form the page uses most; ties go to the one the source listed first
    let best = null;
    for (const surface of g.surfaces) {
      const own = page.sentences.reduce((n, s) => n + countOccurrences(s.folded, surface.folded), 0);
      if (!best || own > best.own) best = { surface, own };
    }
    grounded.push({
      label: clipText(best.surface.label, ONTOLOGY_LIMITS.maxLabelChars),
      folded: best.surface.folded,
      variants,
      count,
      rank: Math.min(...g.surfaces.map((s) => s.rank)),
      total,
      inTitle: countVariants(page.title, variants) > 0,
      inHeading: page.headings.some((h) => countVariants(h, variants) > 0),
    });
  }
  return grounded;
}

const contains = (outer, inner) => outer.folded !== inner.folded && outer.variants.some((o) => inner.variants.some((i) => o !== i && firstOccurrence(o, i) >= 0));

/** Drops a topic that only ever appears inside a longer topic, unless it also stands alone at least twice. */
function dropContained(entries) {
  return entries.filter((small) => {
    const bigger = entries.filter((big) => big !== small && contains(big, small));
    if (!bigger.length) return true;
    const alone = small.count - bigger.reduce((n, big) => n + big.count, 0);
    return alone >= KEEP_RULE.minCount;
  });
}

function scoreEntries(entries) {
  const maxCount = Math.max(1, ...entries.map((e) => e.count));
  for (const e of entries) {
    const rankScore = e.total > 1 ? 1 - e.rank / e.total : 1;
    const countScore = Math.log(1 + e.count) / Math.log(1 + maxCount);
    const structure = e.inTitle ? 1 : e.inHeading ? 0.7 : 0;
    e.score = Math.round((0.5 * rankScore + 0.3 * countScore + 0.2 * structure) * 1000) / 1000;
  }
  return entries;
}

const byScore = (a, b) => b.score - a.score || b.count - a.count || (a.label < b.label ? -1 : a.label > b.label ? 1 : 0);

const passesKeepRule = (e) => e.count >= KEEP_RULE.minCount || e.inTitle || e.inHeading || e.rank < KEEP_RULE.trustedRank;

/** How many of the candidates are on the page. A reply whose topics are all off the page is as unusable as an empty one. */
export function countGrounded(candidates, snapshot) {
  return groundCandidates(Array.isArray(candidates) ? candidates : [], preparePage(snapshot)).length;
}

/* ---------- the glossary ---------- */

const DEFINITION_VERBS = "(?:is|are|was|were|means|refers to|is defined as|are defined as|can be defined as|consists of|describes)";
const escapeRegExp = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * One sentence of the page for a topic: a defining sentence if there is one, otherwise the first one that says something about
 * it. A line that is only the term (a heading) says nothing, so the sentence after it is used.
 */
function glossarySentence(entry, page) {
  const minExtra = 12;
  const patterns = entry.variants.map((v) => new RegExp(`(?:^|[^\\p{L}\\p{N}])${escapeRegExp(v)}\\s+${DEFINITION_VERBS}(?![\\p{L}\\p{N}])`, "u"));
  const says = (s) => s.folded.length >= entry.folded.length + minExtra;
  let firstMention = -1;
  let firstSaying = -1;
  for (let i = 0; i < page.sentences.length; i++) {
    const s = page.sentences[i];
    if (!entry.variants.some((v) => firstOccurrence(s.folded, v) >= 0)) continue;
    if (firstMention < 0) firstMention = i;
    if (says(s) && patterns.some((p) => p.test(s.folded))) return s;
    if (firstSaying < 0 && says(s)) firstSaying = i;
  }
  if (firstSaying >= 0) return page.sentences[firstSaying];
  if (firstMention >= 0) return page.sentences[firstMention + 1] ?? page.sentences[firstMention];
  return null;
}

/* ---------- relations ---------- */

/** Cue words for each relation type. `reverse` means the second topic is the subject ("A is caused by B": B causes A). */
export const CUE_TABLE = Object.freeze([
  ["is-a", false, ["is a", "is an", "are a", "are an", "type of", "kind of", "form of", "example of"]],
  ["part-of", false, ["part of", "component of", "belongs to"]],
  ["part-of", true, ["consists of", "includes", "contains"]],
  ["causes", false, ["causes", "leads to", "results in"]],
  ["causes", true, ["caused by", "due to", "because of", "because"]],
  ["uses", false, ["uses", "using", "based on"]],
  ["uses", true, ["used by"]],
  ["requires", false, ["requires", "relies on", "depends on"]],
  ["requires", true, ["required by", "needed by"]],
  ["contrasts-with", false, ["unlike", "in contrast to", "as opposed to", "compared with", "compared to", "versus", "vs", "differs from", "different from"]],
].map(([type, reverse, words]) => Object.freeze({ type, reverse, words: Object.freeze(words) })));

const CUES = CUE_TABLE.flatMap((group, order) => group.words.map((word) => ({ type: group.type, reverse: group.reverse, word, order })))
  .sort((a, b) => b.word.length - a.word.length || a.order - b.order);

const NEGATION = /(?:^|[^\p{L}\p{N}])(?:no|not|never|cannot|without|none|neither|nor|n't)(?![\p{L}\p{N}])/u;

/**
 * The first cue between two mentions, found in `folded[from, to)`: `{ type, reverse, order }` or null. A cue that comes
 * right after a negation ("no part of", "does not use") is ignored, because it says the opposite.
 */
function findCue(folded, from, to) {
  const span = folded.slice(from, to);
  let best = null;
  for (const cue of CUES) {
    const at = firstOccurrence(span, cue.word);
    if (at < 0) continue;
    if (NEGATION.test(folded.slice(Math.max(0, from + at - 24), from + at))) continue;
    if (!best || at < best.at || (at === best.at && cue.word.length > best.word.length)) best = { ...cue, at };
  }
  return best;
}

/** The mentions of each topic in one sentence, left to right, with mentions inside a longer topic's mention removed. */
function mentionsIn(folded, terms) {
  const all = [];
  terms.forEach((term, index) => {
    for (const v of term.variants) for (const [start, end] of occurrenceSpans(folded, v)) all.push({ index, start, end });
  });
  return all.filter((m) => !all.some((o) => o !== m && o.index !== m.index && o.start <= m.start && o.end >= m.end && (o.end - o.start) > (m.end - m.start)));
}

/**
 * The pairs of kept topics that one sentence of the page mentions together, each with the sentence, the type its cue words give
 * (`related-to` when it has none), the direction, and `weight` (how many sentences). Keyed `"i|j"` with i < j. Titles and headings
 * never relate anything. This only finds support for a relation: it never creates one.
 */
function sentencePairs(terms, page) {
  const titles = new Set([page.title, ...page.headings].filter(Boolean));
  const related = (i, j) => contains(terms[i], terms[j]) || contains(terms[j], terms[i]);
  const pairs = new Map();
  for (const s of page.sentences) {
    if (titles.has(s.folded)) continue;
    const first = new Map();
    for (const m of mentionsIn(s.folded, terms).sort((x, y) => x.start - y.start || x.end - y.end)) if (!first.has(m.index)) first.set(m.index, m);
    const present = [...first.values()].sort((x, y) => x.start - y.start);
    for (let i = 0; i < present.length; i++) {
      for (let j = i + 1; j < present.length; j++) {
        const earlier = present[i];
        const later = present[j];
        if (related(earlier.index, later.index)) continue;
        const key = earlier.index < later.index ? `${earlier.index}|${later.index}` : `${later.index}|${earlier.index}`;
        const pair = pairs.get(key) ?? { weight: 0, kinds: new Map() };
        pair.weight += 1;
        const cue = later.start >= earlier.end ? findCue(s.folded, earlier.end, later.start) : null;
        const type = cue ? cue.type : "related-to";
        const from = cue && cue.reverse ? later.index : earlier.index;
        const to = cue && cue.reverse ? earlier.index : later.index;
        const kind = `${type}:${from}>${to}`;
        const known = pair.kinds.get(kind);
        if (known) known.count += 1;
        else pair.kinds.set(kind, { type, from, to, count: 1, order: cue ? cue.order : 99, evidence: s.original });
        pairs.set(key, pair);
      }
    }
  }
  const out = new Map();
  for (const [key, pair] of pairs) {
    const kinds = [...pair.kinds.values()];
    const typed = kinds.filter((k) => k.type !== "related-to");
    const pool = typed.length ? typed : kinds;
    pool.sort((x, y) => y.count - x.count || x.order - y.order || x.from - y.from || x.to - y.to);
    const c = pool[0];
    out.set(key, { type: c.type, from: c.from, to: c.to, evidence: c.evidence, weight: pair.weight });
  }
  return out;
}

/**
 * The relations of the record. They come from the model's `proposals` (`{ from, to, type }` with topic labels) and nothing else:
 * nearness never creates one. Each proposal is kept only when both ends are kept topics, the ends differ, and the pair is new;
 * an unknown type becomes `related-to`. A proposal that one page sentence also supports is `origin: "page"`, with that sentence as
 * evidence and its cue-word type and direction when it has a cue. Any other is `origin: "general"`, with no evidence.
 */
function buildRelations(terms, page, proposals) {
  const support = sentencePairs(terms, page);
  const indexOf = (label) => {
    const folded = normalizeForMatch(label);
    if (!folded) return -1;
    return terms.findIndex((t) => t.folded === folded || t.variants.includes(folded));
  };
  const seen = new Set();
  const edges = [];
  for (const p of Array.isArray(proposals) ? proposals : []) {
    const i = indexOf(p?.from);
    const j = indexOf(p?.to);
    if (i < 0 || j < 0 || i === j || contains(terms[i], terms[j]) || contains(terms[j], terms[i])) continue;
    const key = i < j ? `${i}|${j}` : `${j}|${i}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const asked = RELATION_TYPES.includes(p.type) ? p.type : "related-to";
    const found = support.get(key);
    if (found) {
      const typed = found.type !== "related-to";
      edges.push({ origin: "page", from: typed ? found.from : i, to: typed ? found.to : j, type: typed ? found.type : asked, evidence: clipText(found.evidence, ONTOLOGY_LIMITS.maxEvidenceChars), weight: found.weight });
    } else {
      edges.push({ origin: "general", from: i, to: j, type: asked, evidence: "", weight: 0 });
    }
  }
  const name = (e) => terms[e.from].label + terms[e.to].label;
  edges.sort((x, y) => (x.origin === y.origin ? 0 : x.origin === "page" ? -1 : 1) || y.weight - x.weight || (name(x) < name(y) ? -1 : name(x) > name(y) ? 1 : 0));
  return edges.slice(0, ONTOLOGY_LIMITS.maxRelations);
}

/* ---------- the record ---------- */

function uniqueKeys(labels) {
  const used = new Set();
  return labels.map((label) => {
    const base = slugKey(label);
    let key = base;
    for (let n = 2; used.has(key); n++) key = `${base.slice(0, ONTOLOGY_LIMITS.maxKeyChars - String(n).length - 1)}-${n}`;
    used.add(key);
    return key;
  });
}

/**
 * Builds the ontology record from candidate topics and the page.
 * @param {object} args
 * @param {string[]} args.candidates Topic labels from the model, most important first.
 * @param {{ from: string, to: string, type?: string }[]} [args.relations] The model's proposed relations, by topic label.
 * @param {object} args.snapshot The page: `{ title, url, headings, text }`.
 * @param {object} args.meta `{ id, analyzedAt, provider, model, truncated, analyzedChars }`.
 * @returns the record. Throws `OntologyError` when the page has no topic at all.
 */
export function buildRecord({ candidates, relations: proposals = [], snapshot, meta = {} }) {
  const page = preparePage(snapshot);
  const { minTerms, maxTerms } = ONTOLOGY_LIMITS;
  const list = (Array.isArray(candidates) ? candidates : []).slice(0, ONTOLOGY_LIMITS.maxCandidates);

  let grounded = dropContained(groundCandidates(list, page));
  const kept = scoreEntries(grounded).filter(passesKeepRule).sort(byScore).slice(0, maxTerms);

  if (!kept.length) throw new OntologyError("No topics could be found on this page.");

  const keys = uniqueKeys(kept.map((e) => e.label));
  const relations = buildRelations(kept, page, proposals).map((r) => ({ from: keys[r.from], to: keys[r.to], type: r.type, origin: r.origin, evidence: r.evidence, weight: r.weight }));
  const terms = kept.map((e, i) => {
    const sentence = glossarySentence(e, page);
    return {
      key: keys[i],
      label: e.label,
      count: e.count,
      score: e.score,
      inTitle: e.inTitle,
      definition: clipText(sentence ? sentence.original : e.label, ONTOLOGY_LIMITS.maxDefinitionChars),
      definitionFrom: "page",
    };
  });

  return {
    version: RECORD_VERSION,
    id: String(meta.id ?? ""),
    source: {
      url: urlKey(snapshot?.url),
      title: clipText(snapshot?.title ?? "", 300),
      analyzedAt: String(meta.analyzedAt ?? ""),
      provider: String(meta.provider ?? ""),
      model: String(meta.model ?? ""),
      truncated: meta.truncated === true,
      analyzedChars: Number.isInteger(meta.analyzedChars) ? meta.analyzedChars : 0,
      short: terms.length < minTerms,
    },
    terms,
    relations,
    dropped: Math.max(0, list.length - terms.length),
    annotations: {},
  };
}
