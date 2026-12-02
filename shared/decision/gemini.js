// Gemini adapter: Google's Decisions API, POST https://generativelanguage.googleapis.com/v1beta/decisions.
// gemini-decision-1 does not support :generateContent at all (confirmed live, 2026-12-01: a 404 "is not found
// ... or is not supported for generateContent"). It only answers through the dedicated Decisions endpoint,
// a typed, zero-output-token request/response shape unrelated to normal chat completion.
//
// Request body: { model, input, questions: { <key>: <typed question> } }. Response body:
// { answers: { <same keys> }, usage: {...} }.
//
// Confirmed live (owner-provided example, 2026-12-01) for a "noul" (yes/no) question:
//   request  questions.<key>  = { type: "noul", instructions: "..." }
//   response answers.<key>    = { type: "noul", noul: 0.99, confidence: 0.99 }
// "choice" and "score" question/answer shapes below are not independently confirmed against Gemini's own
// Decisions API docs. They follow this project's existing convention for the same three question types
// (TypeSafe's Jev adapter, `./jev.js`, and OpenAI's own Decisions API, `./openai.js`, which both use
// "choice"/"score" keys and a "probabilities" map the same way). If Gemini's actual choice/score shape
// differs, only those two branches need correcting; noul/yes_no is confirmed end-to-end.

import { requestJson } from "../web/http.js";
import { legendFor, validateState, MAX_JEV_STATE_CHARS } from "./common.js";

const DECISIONS_URL = "https://generativelanguage.googleapis.com/v1beta/decisions";
const LABEL = "Gemini";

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
    // Indexed from 0, matching the Jev/TypeSafe convention this project already uses for "score"; this app counts tiers from 1.
    const top = question.tiers.length - 1;
    if (!isNumber(answer.score) || answer.score < 0 || answer.score > top) throw bad(`"score" must be a number from 0 to ${top}.`);
    out.value = answer.score + 1;
    out.legend = legendFor(question);
  }
  if (isNumber(answer.confidence)) out.confidence = answer.confidence;
  return out;
}

export async function decideWithGemini({ settings, state, question }) {
  const key = settings.geminiApiKey;
  validateState(state, MAX_JEV_STATE_CHARS);
  const model = settings.decisionGeminiModel;
  const data = await requestJson({
    provider: LABEL,
    url: DECISIONS_URL,
    method: "POST",
    headers: { "x-goog-api-key": key },
    body: { model, input: state, questions: { decision: mapQuestion(question) } },
    secrets: [key],
  });
  return { model, ...parseAnswer(question, data?.answers?.decision) };
}

/**
 * Several questions about one state in ONE request (`questions: { q0, q1, ... }`). Resolves to `{ model, results }`, one result
 * per question in order: `{ ok: true, value, ... }`, or `{ ok: false, error }` when that answer is missing or unreadable.
 * A failed request throws.
 */
export async function decideManyGemini({ settings, state, questions }) {
  validateState(state, MAX_JEV_STATE_CHARS);
  const key = settings.geminiApiKey;
  const model = settings.decisionGeminiModel;
  const data = await requestJson({
    provider: LABEL,
    url: DECISIONS_URL,
    method: "POST",
    headers: { "x-goog-api-key": key },
    body: { model, input: state, questions: Object.fromEntries(questions.map((q, i) => [`q${i}`, mapQuestion(q)])) },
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
