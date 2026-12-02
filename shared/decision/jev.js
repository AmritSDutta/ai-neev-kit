// Jev adapter: TypeSafe's official System One API, POST https://api.typesafe.ai/v1/systemone.
// Confirmed against TypeSafe's JavaScript SDK v0.7.0 (DEFAULT_BASE_URL, "/v1/systemone", Bearer auth).
// Keys come from console.typesafe.ai. Third-party Jev hosts (for example jev-ai.org) issue their own keys and reject TypeSafe keys.

import { requestJson } from "../web/http.js";
import { MAX_JEV_STATE_CHARS, legendFor, validateState } from "./common.js";

export const JEV_URL = "https://api.typesafe.ai/v1/systemone";
const LABEL = "Jev";

function mapQuestion(question) {
  const instructions = question.instructions;
  if (question.type === "yes_no") return { type: "noul", ...(instructions ? { instructions } : {}) };
  if (question.type === "choice") {
    return {
      type: "choice",
      ...(instructions ? { instructions } : {}),
      criteria: Object.fromEntries(question.options.map((o) => [o.value, o.description])),
    };
  }
  return { type: "score", ...(instructions ? { instructions } : {}), criteria: question.tiers };
}

const isNumber = (n) => typeof n === "number" && Number.isFinite(n);
const bad = (reason) => new Error(`${LABEL}: ${reason}`);

function parseAnswer(question, answer) {
  if (!answer || typeof answer !== "object") throw bad("the response has no decision answer.");
  const out = {};
  if (question.type === "yes_no") {
    if (!isNumber(answer.noul) || answer.noul < 0 || answer.noul > 1) throw bad('"noul" must be a number from 0 to 1.');
    out.value = answer.noul >= 0.5;
  } else if (question.type === "choice") {
    if (typeof answer.choice !== "string" || !question.options.some((o) => o.value === answer.choice)) throw bad('"choice" is not one of the options.');
    out.value = answer.choice;
    if (answer.probabilities && typeof answer.probabilities === "object") {
      const probs = {};
      for (const o of question.options) if (isNumber(answer.probabilities[o.value])) probs[o.value] = answer.probabilities[o.value];
      if (Object.keys(probs).length) out.probabilities = probs;
    }
  } else {
    // TypeSafe indexes score levels from 0 (SDK types: "descriptions indexed by score from zero").
    // This app counts tiers from 1, so tier = score + 1. The decimal expected value is never rounded.
    const top = question.tiers.length - 1;
    if (!isNumber(answer.score) || answer.score < 0 || answer.score > top) throw bad(`"score" must be a number from 0 to ${top}.`);
    out.value = answer.score + 1;
    out.legend = legendFor(question);
  }
  if (isNumber(answer.confidence)) out.confidence = answer.confidence;
  return out;
}

export async function decideWithJev({ settings, state, question }) {
  // Key formats change; the server decides validity. No format, prefix or length check.
  const key = String(settings.jevApiKey ?? "").trim();
  validateState(state, MAX_JEV_STATE_CHARS);
  // Jev has one model. A stored jevDecisionModel from an older version is ignored.
  const model = "jev-latest";
  const data = await requestJson({
    provider: LABEL,
    url: JEV_URL,
    method: "POST",
    headers: { Authorization: `Bearer ${key}` },
    body: { model, state, questions: { decision: mapQuestion(question) } },
    secrets: [key],
  });
  return { model, ...parseAnswer(question, data?.answers?.decision) };
}

/**
 * Several questions about one state in ONE request (`questions: { q0, q1, ... }`). Resolves to `{ model, results }`, one result
 * per question in order: `{ ok: true, value, ... }`, or `{ ok: false, error }` when that answer is missing or unreadable.
 * A failed request throws.
 */
export async function decideManyJev({ settings, state, questions }) {
  validateState(state, MAX_JEV_STATE_CHARS);
  const key = String(settings.jevApiKey ?? "").trim();
  const model = "jev-latest";
  const data = await requestJson({
    provider: LABEL,
    url: JEV_URL,
    method: "POST",
    headers: { Authorization: `Bearer ${key}` },
    body: { model, state, questions: Object.fromEntries(questions.map((q, i) => [`q${i}`, mapQuestion(q)])) },
    secrets: [key],
  });
  const results = questions.map((q, i) => {
    try {
      return { ok: true, ...parseAnswer(q, data?.answers?.[`q${i}`]) };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  });
  return { model, results };
}
