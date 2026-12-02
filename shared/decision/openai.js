// OpenAI adapter: OpenAI's Decisions API only, POST https://api.openai.com/v1/decisions with { model, input, questions: [predicate | choice | score] }.
// Reference: https://developers.openai.com/api/reference/resources/decisions/methods/create
// The address is fixed (see OPENAI_BASE_URL) and there is no fallback to chat completions: a host or model without the
// Decisions API is not a decision provider, and a chat model must not stand in for one. A 404 or 405 is shown as an error.

import { requestJson } from "../web/http.js";
import { OPENAI_BASE_URL } from "../data/settings.js";
import { legendFor, validateState, MAX_JEV_STATE_CHARS } from "./common.js";

const LABEL = "OpenAI";

const DEFAULT_INSTRUCTIONS = {
  yes_no: "Is the condition described in the input true?",
  choice: "Which option best fits the input?",
  score: "Rate the input on the supplied levels.",
};
const isProb = (n) => typeof n === "number" && Number.isFinite(n) && n >= 0 && n <= 1;
const bad = (reason) => new Error(`${LABEL}: ${reason}`);

/** Our question as one Decisions API question. Levels are indexed from 0 by the API, so our tier 1 is its level 0. */
function toDecisionQuestion(question, name) {
  const base = { name, instructions: question.instructions || DEFAULT_INSTRUCTIONS[question.type] };
  if (question.type === "yes_no") return { type: "predicate", ...base };
  if (question.type === "choice") return { type: "choice", ...base, choices: question.options.map((o) => ({ value: o.value, description: o.description })) };
  return { type: "score", ...base, levels: question.tiers.map((t) => ({ label: t })) };
}

function parseAnswer(question, answer) {
  if (answer?.type === "refusal") throw bad("the model refused to answer.");
  if (question.type === "yes_no") {
    if (answer?.type !== "predicate" || !isProb(answer.probability)) throw bad("the response has no predicate probability from 0 to 1.");
    return { value: answer.probability >= 0.5 }; // same 0.5 cut-off as Jev yes_no
  }
  const out = {};
  if (question.type === "choice") {
    if (answer?.type !== "choice" || typeof answer.choice !== "string" || !question.options.some((o) => o.value === answer.choice)) throw bad('the response "choice" is not one of the options.');
    out.value = answer.choice;
    const probs = {};
    for (const p of Array.isArray(answer.probabilities) ? answer.probabilities : []) {
      if (typeof p?.value === "string" && question.options.some((o) => o.value === p.value) && isProb(p.probability)) probs[p.value] = p.probability;
    }
    if (Object.keys(probs).length) out.probabilities = probs;
  } else {
    const top = question.tiers.length - 1;
    if (answer?.type !== "score" || typeof answer.score !== "number" || !Number.isFinite(answer.score) || answer.score < 0 || answer.score > top) throw bad(`the response "score" must be a number from 0 to ${top}.`);
    out.value = answer.score + 1; // the API counts levels from 0, this app from 1
    out.legend = legendFor(question);
  }
  if (isProb(answer.confidence)) out.confidence = answer.confidence;
  return out;
}

/**
 * Several questions about one state in ONE request. Resolves to `{ model, results }`, one result per question in order:
 * `{ ok: true, value, ... }`, or `{ ok: false, error }` when that answer was refused or unreadable. A failed request throws.
 */
export async function decideManyWithOpenAI({ settings, state, questions }) {
  const key = settings.openaiApiKey;
  const model = settings.decisionOpenaiModel;
  validateState(state, MAX_JEV_STATE_CHARS);
  const data = await requestJson({
    provider: LABEL,
    url: `${OPENAI_BASE_URL}/decisions`,
    method: "POST",
    headers: { Authorization: `Bearer ${key}` },
    body: { model, input: state, questions: questions.map((q, i) => toDecisionQuestion(q, `q${i}`)) },
    secrets: [key],
  });
  const answers = Array.isArray(data?.answers) ? data.answers : [];
  const results = questions.map((q, i) => {
    try {
      return { ok: true, ...parseAnswer(q, answers[i]) };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  });
  return { model, results };
}

export async function decideWithOpenAI({ settings, state, question }) {
  const { model, results } = await decideManyWithOpenAI({ settings, state, questions: [question] });
  const [one] = results;
  if (!one.ok) throw new Error(one.error);
  const { ok, ...rest } = one;
  return { model, ...rest };
}
