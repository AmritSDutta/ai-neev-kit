// Decision models: typed answers from exactly one active provider.

import { validateQuestion, validateState, MAX_JEV_STATE_CHARS, MAX_TOOL_STATE_CHARS } from "./common.js";
import { decideWithJev, decideManyJev } from "./jev.js";
import { decideWithGemini, decideManyGemini } from "./gemini.js";
import { decideWithOpenAI, decideManyWithOpenAI } from "./openai.js";

export const DECISION_PROVIDERS = ["none", "jev", "gemini", "openai"];

const KEY_FIELD = { jev: "jevApiKey", gemini: "geminiApiKey", openai: "openaiApiKey" };
const ADAPTERS = { jev: decideWithJev, gemini: decideWithGemini, openai: decideWithOpenAI };
const MANY = { jev: decideManyJev, gemini: decideManyGemini, openai: decideManyWithOpenAI };

/** The most questions one request may carry. */
export const MAX_QUESTIONS_PER_REQUEST = 24;

/** True only when a provider other than `none` is selected and its own key is present. */
export function decisionReady(settings) {
  const field = KEY_FIELD[settings?.decisionProvider];
  return Boolean(field) && Boolean(String(settings[field] || "").trim());
}

/**
 * Asks the selected provider one typed question about `state`.
 * Resolves to `{ provider, model, latencyMs, type, value, confidence?, probabilities?, legend? }`.
 * The result never contains free text.
 */
export async function decide({ settings, state, question }) {
  if (!decisionReady(settings)) throw new Error("No decision provider is configured.");
  const clean = validateQuestion(question);
  validateState(state, MAX_JEV_STATE_CHARS);
  const provider = settings.decisionProvider;
  const start = Date.now();
  const answer = await ADAPTERS[provider]({ settings, state, question: clean });
  const { model, value, confidence, probabilities, legend } = answer;
  const result = { provider, model, latencyMs: Date.now() - start, type: clean.type, value };
  if (confidence !== undefined) result.confidence = confidence;
  if (probabilities) result.probabilities = probabilities;
  if (legend) result.legend = legend;
  return result;
}

/**
 * Asks the selected provider several typed questions about one `state` in ONE request.
 * Resolves to `{ provider, model, latencyMs, results }`. `results` has one entry per question, in order: `{ ok: true, value, ... }`
 * or `{ ok: false, error }` when that answer was refused or unreadable. A failed request throws. Never one request per question.
 */
export async function decideMany({ settings, state, questions }) {
  if (!decisionReady(settings)) throw new Error("No decision provider is configured.");
  if (!Array.isArray(questions) || questions.length < 1 || questions.length > MAX_QUESTIONS_PER_REQUEST) {
    throw new Error(`Decision: questions must be a list of 1 to ${MAX_QUESTIONS_PER_REQUEST}.`);
  }
  const clean = questions.map(validateQuestion);
  validateState(state, MAX_JEV_STATE_CHARS);
  const provider = settings.decisionProvider;
  const start = Date.now();
  const { model, results } = await MANY[provider]({ settings, state, questions: clean });
  return { provider, model, latencyMs: Date.now() - start, results };
}

export { getDecisionTools, isDecisionTool, executeDecisionTool, resetDecisionToolBudget, DECISION_BUDGET } from "./tool.js";
export { MAX_TOOL_STATE_CHARS };
