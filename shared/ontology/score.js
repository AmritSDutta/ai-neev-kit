// Rating with a decision model, in one request each time: the suggested Study questions, and the quality of an analysis.
// The state sent to the decision provider is graph data only (topics, their definitions from the page, relations); it never
// carries the page text. Pure: no network, no DOM. The request itself is made by the caller through `decideMany`.

import { DATE_LINE, fillDate } from "../llm/date-suffix.js";
import { MAX_JEV_STATE_CHARS } from "../decision/common.js";
import { clipText } from "./text.js";

/** Four levels for a Study question, lowest first. Each describes a situation, because the model judges a level only by its words. */
export const SCORE_TIERS = Object.freeze([
  "Off topic, unclear, or not answerable from these topics",
  "Related to the topics but vague or too broad",
  "Relevant and clear, a useful question for studying these topics",
  "Highly relevant, specific, and clear; it would deepen understanding of these topics",
]);
export const TIER_NAMES = Object.freeze(["poor", "fair", "good", "excellent"]);

/** The tier a decimal value (1 to 4, as the decision API returns it plus one) is nearest to. */
export const tierNumber = (value) => Math.min(TIER_NAMES.length, Math.max(1, Math.round(value)));
export const tierName = (value) => TIER_NAMES[tierNumber(value) - 1];

const label = (record) => new Map((record?.terms ?? []).map((t) => [t.key, t.label]));

/**
 * The graph as text for a decision request: the topics with their definitions, the relations among them (`general` ones say so),
 * and the month and year line. Pass `keys` to limit it to some topics.
 */
export function buildGraphState(record, keys = null, date = new Date()) {
  const wanted = keys ? new Set(keys) : null;
  const terms = (record?.terms ?? []).filter((t) => !wanted || wanted.has(t.key));
  const names = label(record);
  const chosen = new Set(terms.map((t) => t.key));
  const lines = ["Topics:", ...terms.map((t) => `- ${t.label}: ${clipText(t.definition, 200)}`)];
  const relations = (record?.relations ?? []).filter((r) => chosen.has(r.from) && chosen.has(r.to));
  if (relations.length) {
    lines.push("", "Relations:");
    for (const r of relations) lines.push(`- ${names.get(r.from)} ${r.type} ${names.get(r.to)}${r.origin === "page" ? `: ${clipText(r.evidence, 200)}` : " (general knowledge)"}`);
  }
  lines.push("", fillDate(DATE_LINE, date));
  return lines.join("\n").slice(0, MAX_JEV_STATE_CHARS);
}

/** One score question per suggested question, to go in ONE request. The question text is in the question, not in the state. */
export function buildQuestionScoring(items) {
  return items.map((item) => ({
    type: "score",
    instructions: `Rate how relevant and clear this question is for studying the topics in the state: ${item.question}`,
    tiers: [...SCORE_TIERS],
  }));
}

/**
 * The questions with their scores, best first. `results` is the `results` of `decideMany`, in the same order as `items`.
 * Each item gets `score: { value, tier, name, outOf } | null`. A tie keeps the original order, and an unscored question goes last.
 */
export function rankQuestions(items, results) {
  const ranked = items.map((item, index) => {
    const r = Array.isArray(results) ? results[index] : null;
    const score = r?.ok && typeof r.value === "number" ? { value: r.value, tier: tierNumber(r.value), name: tierName(r.value), outOf: TIER_NAMES.length } : null;
    return { ...item, score, index };
  });
  ranked.sort((a, b) => (a.score ? 0 : 1) - (b.score ? 0 : 1) || (a.score && b.score ? b.score.value - a.score.value : 0) || a.index - b.index);
  return ranked.map(({ index, ...item }) => item);
}

/* ---------- the quality of an analysis ---------- */

/** An analysis is asked for again when any quality score is below this tier (3 is "good"). */
export const RETRY_BELOW = 3;

const TOPIC_TIERS = Object.freeze([
  "Mostly page furniture (menus, navigation, tables of contents) or generic words, not subjects of a page",
  "Some real subjects, mixed with furniture or generic words",
  "Mostly real subjects of a page",
  "All real, distinct subjects of a page",
]);
const RELATION_TIERS = Object.freeze([
  "Mostly wrong or meaningless",
  "Several are wrong, vague, or have the wrong type",
  "Mostly correct and meaningful",
  "All correct and meaningful, with fitting types",
]);

/** The quality questions for a record: one about the topics, and one about the relations when there are any. */
export function buildQualityQuestions(record) {
  const questions = [{
    type: "score",
    instructions: "Rate the topics listed in the state. Are they the main subjects of one page, rather than menus, navigation, tables of contents, or other page furniture?",
    tiers: [...TOPIC_TIERS],
  }];
  if ((record?.relations ?? []).length) {
    questions.push({
      type: "score",
      instructions: "Rate the relations listed in the state. Does each hold between its two concepts in general knowledge, with a fitting type?",
      tiers: [...RELATION_TIERS],
    });
  }
  return questions;
}

/** True when a quality check found something below `RETRY_BELOW`. A result that is not ok is not a verdict and is ignored. */
export function needsRetry(results) {
  return (Array.isArray(results) ? results : []).some((r) => r?.ok && typeof r.value === "number" && tierNumber(r.value) < RETRY_BELOW);
}
