// Decision models: typed answers from exactly one active provider.

import { validateQuestion, validateState, MAX_JEV_STATE_CHARS, MAX_TOOL_STATE_CHARS } from "./common.js";
import { decideWithJev } from "./jev.js";
import { decideWithGemini } from "./gemini.js";
import { decideWithOpenAI } from "./openai.js";

export const DECISION_PROVIDERS = ["none", "jev", "gemini", "openai"];

const KEY_FIELD = { jev: "jevApiKey", gemini: "geminiApiKey", openai: "openaiApiKey" };
const ADAPTERS = { jev: decideWithJev, gemini: decideWithGemini, openai: decideWithOpenAI };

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

export { getDecisionTools, isDecisionTool, executeDecisionTool, resetDecisionToolBudget, DECISION_BUDGET } from "./tool.js";
export { MAX_TOOL_STATE_CHARS };
