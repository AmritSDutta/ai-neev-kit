// Turns candidate topics and the page text into an ontology record. All of the work that has to be right happens here, in
// plain deterministic code: grounding against the page, counting, scoring, choosing 5 to 10 topics, the glossary, and the
// relations. The model's only contribution is the candidate list. Pure: no network, no DOM, no clock, no randomness.

import { ONTOLOGY_LIMITS, KEEP_RULE, RELATION_TYPES, OntologyError } from "./common.js";
import {
  normalizeForMatch, splitSentences, clipText, countOccurrences, countVariants, firstOccurrence, occurrenceSpans, variantsOf, slugKey, wordCount,
} from "./text.js";
import { urlKey, RECORD_VERSION } from "./model.js";

/* ---------- the page, prepared once ---------- */

const MAX_SENTENCES = 5000;

/**
 * The page as sentences. Each sentence knows its `block` (the line of the page text it came from: a paragraph, a list item, a
 * heading) and its `section` (a number that goes up at each heading line, so everything under one heading shares it).
 */
function preparePage(snapshot) {
  const text = typeof snapshot?.text === "string" ? snapshot.text : "";
  const headings = (Array.isArray(snapshot?.headings) ? snapshot.headings : []).map(normalizeForMatch).filter(Boolean);
  const headingSet = new Set(headings);
  const sentences = [];
  let block = 0;
  let section = 0;
  for (const line of text.split(/\r?\n/)) {
    const parts = splitSentences(line);
    if (!parts.length) continue;
    if (headingSet.has(normalizeForMatch(line))) section += 1;
    for (const original of parts) {
      if (sentences.length < MAX_SENTENCES) sentences.push({ original, folded: normalizeForMatch(original), block, section });
    }
    block += 1;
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

/* ---------- candidates built by code ---------- */

const STOPWORDS = new Set((
  "a about above after again all also am an and any are as at be because been before being below between both but by can could did do does doing down during " +
  "each few for from further had has have having he her here hers him his how i if in into is it its just may me might more most must my no nor not of off on once " +
  "only or other our out over own same shall she should so some such than that the their them then there these they this those through to too under until up " +
  "very was we were what when where which while who whom why will with would you your yours"
).split(" "));
const TOKEN = /[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu;
const ARTICLES = new Set(["a", "an", "the"]);

/** A title or heading as a topic: kept whole when it is one to three words and does not start or end with a common word. */
function shortPhrase(text) {
  const words = String(text ?? "").replace(/^[\s\d.)(:-]+/u, "").match(TOKEN) ?? [];
  const folded = words.map(normalizeForMatch);
  const start = ARTICLES.has(folded[0]) ? 1 : 0;
  const kept = words.slice(start);
  const f = folded.slice(start);
  if (kept.length < 1 || kept.length > 3 || STOPWORDS.has(f[0]) || STOPWORDS.has(f[f.length - 1])) return "";
  return kept.join(" ");
}

/**
 * Candidate topics built without a model: the most frequent one- to three-word phrases that do not start or end with a
 * common English word, then the title and the headings when they are one to three words long. A long heading is not cut
 * down to a fragment: it still counts through the phrases in it. Deterministic.
 */
export function codeCandidates(snapshot, { max = ONTOLOGY_LIMITS.maxCandidates } = {}) {
  const out = [];
  const seen = new Set();
  const add = (label) => {
    const clean = String(label ?? "").replace(/\s+/g, " ").trim();
    const key = normalizeForMatch(clean);
    if (!key || seen.has(key) || clean.length > ONTOLOGY_LIMITS.maxLabelChars || wordCount(clean) > 4 || !/[\p{L}]/u.test(clean)) return;
    seen.add(key);
    out.push(clean);
  };
  // frequent phrases, counted inside sentences only
  const counts = new Map(); // folded -> { n, words, surfaces: Map }
  for (const sentence of splitSentences(typeof snapshot?.text === "string" ? snapshot.text : "")) {
    const tokens = sentence.match(TOKEN) ?? [];
    const folded = tokens.map(normalizeForMatch);
    for (let n = 1; n <= 3; n++) {
      for (let i = 0; i + n <= tokens.length; i++) {
        const first = folded[i];
        const last = folded[i + n - 1];
        if (STOPWORDS.has(first) || STOPWORDS.has(last) || /^[\p{N}'’-]+$/u.test(first) || /^[\p{N}'’-]+$/u.test(last)) continue;
        if (n === 1 && first.length < 4) continue;
        const key = folded.slice(i, i + n).join(" ");
        const surface = tokens.slice(i, i + n).join(" ");
        const entry = counts.get(key) ?? { n: 0, words: n, surfaces: new Map() };
        entry.n += 1;
        entry.surfaces.set(surface, (entry.surfaces.get(surface) ?? 0) + 1);
        counts.set(key, entry);
      }
    }
  }
  const frequent = [...counts.entries()].filter(([, e]) => e.n >= KEEP_RULE.minCodeCount);
  const dominated = (key, e) => frequent.some(([other, o]) => other !== key && o.words > e.words && o.n >= e.n && ` ${other} `.includes(` ${key} `));
  const ranked = frequent
    .filter(([key, e]) => !dominated(key, e))
    .map(([key, e]) => ({ key, e, weight: e.n * (1 + 0.5 * (e.words - 1)) }))
    .sort((a, b) => b.weight - a.weight || (a.key < b.key ? -1 : 1));
  for (const { e } of ranked) {
    const surface = [...e.surfaces.entries()].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))[0][0];
    add(surface);
    if (out.length >= max) break;
  }
  for (const segment of String(snapshot?.title ?? "").split(/\s[|–—-]\s|:\s/)) add(shortPhrase(segment));
  for (const heading of Array.isArray(snapshot?.headings) ? snapshot.headings : []) add(shortPhrase(heading));
  return out.slice(0, max);
}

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
  ["uses", false, ["uses", "using", "based on", "relies on", "requires", "depends on"]],
  ["uses", true, ["used by"]],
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
 * Relations between the kept topics, by how close together they appear. Every nearby pair gets one relation, at the strongest
 * level it has (`level` in the result):
 *   1. in one sentence: typed by the cue words between them, and `weight` is the number of such sentences;
 *   2. in one paragraph, but in different sentences: `related-to`, and `weight` is the number of such paragraphs;
 *   3. in neighbouring paragraphs (a heading line between them breaks it): `related-to`, `weight` the number of such neighbours;
 *   4. under the same heading, but not nearer: `related-to`, and `weight` is the number of such sections.
 * The evidence is the sentence (level 1), or the two sentences that mention the topics with "…" between (levels 2 to 4). Titles and
 * headings never relate anything. The reader decides how many levels to draw; this function keeps them all.
 */
function buildRelations(terms, page) {
  const titles = new Set([page.title, ...page.headings].filter(Boolean));
  const related = (i, j) => contains(terms[i], terms[j]) || contains(terms[j], terms[i]);
  const keyOf = (i, j) => (i < j ? `${i}|${j}` : `${j}|${i}`);
  const level1 = new Map(); // pair -> { weight, kinds: Map, blocks: Set }
  const blocks = new Map(); // block -> Map(term index -> { sentenceIndex, sentence }) the first sentence of the block that mentions it
  const sections = new Map(); // section -> the same

  page.sentences.forEach((s, sentenceIndex) => {
    if (titles.has(s.folded)) return; // a title or a heading names things, it does not relate them
    const mentions = mentionsIn(s.folded, terms).sort((x, y) => x.start - y.start || x.end - y.end);
    const first = new Map();
    for (const m of mentions) if (!first.has(m.index)) first.set(m.index, m);
    const present = [...first.values()].sort((x, y) => x.start - y.start);
    const inBlock = blocks.get(s.block) ?? new Map();
    const inSection = sections.get(s.section) ?? new Map();
    for (const m of present) {
      const where = { sentenceIndex, sentence: s };
      if (!inBlock.has(m.index)) inBlock.set(m.index, where);
      if (!inSection.has(m.index)) inSection.set(m.index, where);
    }
    if (present.length) {
      blocks.set(s.block, inBlock);
      sections.set(s.section, inSection);
    }

    for (let i = 0; i < present.length; i++) {
      for (let j = i + 1; j < present.length; j++) {
        const earlier = present[i];
        const later = present[j];
        if (related(earlier.index, later.index)) continue;
        const key = keyOf(earlier.index, later.index);
        const pair = level1.get(key) ?? { weight: 0, kinds: new Map(), blocks: new Set() };
        pair.weight += 1;
        pair.blocks.add(s.block);
        const cue = later.start >= earlier.end ? findCue(s.folded, earlier.end, later.start) : null;
        const type = cue ? cue.type : "related-to";
        const from = cue && cue.reverse ? later.index : earlier.index;
        const to = cue && cue.reverse ? earlier.index : later.index;
        const kind = `${type}:${from}>${to}`;
        const known = pair.kinds.get(kind);
        if (known) known.count += 1;
        else pair.kinds.set(kind, { type, from, to, count: 1, order: cue ? cue.order : 99, evidence: s.original });
        level1.set(key, pair);
      }
    }
  });

  // levels 2, 3 and 4: the two sentences that mention the topics, the earlier one first
  const level2 = new Map();
  const level3 = new Map();
  const level4 = new Map();
  const note = (map, i, j, x, y) => {
    const key = keyOf(i, j);
    const known = map.get(key);
    if (known) {
      known.weight += 1;
      return;
    }
    const [a, b] = x.sentenceIndex <= y.sentenceIndex ? [x, y] : [y, x];
    const aIsI = a === x ? i : j;
    map.set(key, { weight: 1, from: aIsI, to: aIsI === i ? j : i, evidence: `${a.sentence.original} … ${b.sentence.original}` });
  };
  const order = [...blocks.keys()].sort((x, y) => x - y);
  for (const b of order) {
    const here = [...blocks.get(b).entries()];
    for (let i = 0; i < here.length; i++) {
      for (let j = i + 1; j < here.length; j++) {
        const [ti, xi] = here[i];
        const [tj, xj] = here[j];
        if (related(ti, tj) || level1.get(keyOf(ti, tj))?.blocks.has(b)) continue; // already linked inside one sentence of this paragraph
        note(level2, ti, tj, xi, xj);
      }
    }
    const next = blocks.get(b + 1);
    if (!next) continue; // not a neighbour: a heading or a gap lies between
    for (const [ti, xi] of blocks.get(b)) {
      for (const [tj, xj] of next) {
        if (ti === tj || related(ti, tj)) continue;
        note(level3, ti, tj, xi, xj);
      }
    }
  }
  for (const here of sections.values()) {
    const list = [...here.entries()];
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        const [ti, xi] = list[i];
        const [tj, xj] = list[j];
        if (related(ti, tj)) continue;
        note(level4, ti, tj, xi, xj);
      }
    }
  }

  const edges = [];
  const keys = new Set([...level1.keys(), ...level2.keys(), ...level3.keys(), ...level4.keys()]);
  for (const key of keys) {
    const one = level1.get(key);
    if (one) {
      const kinds = [...one.kinds.values()];
      const typed = kinds.filter((k) => k.type !== "related-to");
      const pool = typed.length ? typed : kinds;
      pool.sort((x, y) => y.count - x.count || x.order - y.order || x.from - y.from || x.to - y.to);
      const c = pool[0];
      edges.push({ level: 1, from: c.from, to: c.to, type: c.type, evidence: clipText(c.evidence, ONTOLOGY_LIMITS.maxEvidenceChars), weight: one.weight });
      continue;
    }
    const level = level2.has(key) ? 2 : level3.has(key) ? 3 : 4;
    const e = (level === 2 ? level2 : level === 3 ? level3 : level4).get(key);
    edges.push({ level, from: e.from, to: e.to, type: "related-to", evidence: clipText(e.evidence, ONTOLOGY_LIMITS.maxEvidenceChars), weight: e.weight });
  }
  const name = (e) => terms[e.from].label + terms[e.to].label;
  edges.sort((x, y) => x.level - y.level || y.weight - x.weight || (name(x) < name(y) ? -1 : name(x) > name(y) ? 1 : 0));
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
 * @param {string[]} args.candidates Topic labels, most important first (from the model, or from `codeCandidates`).
 * @param {object} args.snapshot The page: `{ title, url, headings, text }`.
 * @param {"model"|"code"} [args.mode] Where the candidates came from.
 * @param {object} args.meta `{ id, analyzedAt, provider, model, truncated, analyzedChars }`.
 * @returns the record. Throws `OntologyError` when the page has no topic at all.
 */
export function buildRecord({ candidates, snapshot, mode = "model", meta = {} }) {
  const page = preparePage(snapshot);
  const { minTerms, maxTerms } = ONTOLOGY_LIMITS;
  const list = (Array.isArray(candidates) ? candidates : []).slice(0, ONTOLOGY_LIMITS.maxCandidates);

  let grounded = dropContained(groundCandidates(list, page));
  let kept = scoreEntries(grounded).filter(passesKeepRule).sort(byScore).slice(0, maxTerms);

  // fewer than the minimum: add grounded topics the code finds itself, best first, never anything off the page
  if (kept.length < minTerms) {
    const extra = dropContained(groundCandidates(codeCandidates(snapshot), page))
      .filter((e) => !kept.some((k) => k.variants.some((v) => e.variants.includes(v)) || contains(k, e)));
    scoreEntries(extra);
    extra.sort(byScore);
    for (const e of extra) {
      if (kept.length >= minTerms) break;
      kept.push(e);
    }
    kept = scoreEntries(kept.map((e) => ({ ...e }))).sort(byScore).slice(0, maxTerms);
  }
  if (!kept.length) throw new OntologyError("No topics could be found on this page.");

  const keys = uniqueKeys(kept.map((e) => e.label));
  const relations = buildRelations(kept, page).map((r) => ({ from: keys[r.from], to: keys[r.to], type: RELATION_TYPES.includes(r.type) ? r.type : "related-to", evidence: r.evidence, weight: r.weight, level: r.level }));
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
      mode: mode === "code" ? "code" : "model",
      short: terms.length < minTerms,
    },
    terms,
    relations,
    dropped: Math.max(0, list.length - terms.length),
  };
}
