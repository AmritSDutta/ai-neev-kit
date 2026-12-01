// OpenAI adapter.
// yes_no questions use OpenAI's Decisions API: POST <base URL>/decisions with { model, input, questions: [{ type: "predicate", ... }] },
// which answers with a probability. Reference: https://developers.openai.com/api/reference/resources/decisions/methods/create
// choice and score questions, and hosts that have no /decisions route (404 or 405), use chat completions with structured output.

import { requestJson } from "../web/http.js";
import { assertSecureBaseUrl } from "../llm/providers.js";
import { buildAnswerSchema, buildPrompt, normalizeLlmAnswer, parseJsonText } from "./common.js";

const LABEL = "OpenAI";

async function post({ url, key, model, content, responseFormat }) {
  return requestJson({
    provider: LABEL,
    url,
    method: "POST",
    headers: { Authorization: `Bearer ${key}` },
    body: { model, messages: [{ role: "user", content }], response_format: responseFormat, temperature: 0 },
    secrets: [key],
  });
}

const DEFAULT_PREDICATE = "Is the condition described in the input true?";

/** Decisions API predicate: the answer is a probability from 0 to 1 that the condition is true. */
async function decideWithPredicate({ base, key, model, state, question }) {
  const data = await requestJson({
    provider: LABEL,
    url: `${base}/decisions`,
    method: "POST",
    headers: { Authorization: `Bearer ${key}` },
    body: { model, input: state, questions: [{ type: "predicate", name: "decision", instructions: question.instructions || DEFAULT_PREDICATE }] },
    secrets: [key],
  });
  const answer = data?.answers?.[0];
  if (answer?.type === "refusal") throw new Error(`${LABEL}: the model refused to answer.`);
  const p = answer?.probability;
  if (answer?.type !== "predicate" || typeof p !== "number" || !Number.isFinite(p) || p < 0 || p > 1) {
    throw new Error(`${LABEL}: the response has no predicate probability from 0 to 1.`);
  }
  return { model, value: p >= 0.5 }; // same 0.5 cut-off as Jev yes_no
}

export async function decideWithOpenAI({ settings, state, question }) {
  const key = settings.openaiApiKey;
  const model = settings.decisionOpenaiModel;
  const base = assertSecureBaseUrl(settings.openaiBaseUrl);
  if (question.type === "yes_no") {
    try {
      return await decideWithPredicate({ base, key, model, state, question });
    } catch (err) {
      if (err?.status !== 404 && err?.status !== 405) throw err; // this host has no /decisions route
    }
  }
  const url = `${base}/chat/completions`;
  const schema = buildAnswerSchema(question);
  const prompt = buildPrompt({ state, question });

  let data;
  try {
    data = await post({ url, key, model, content: prompt, responseFormat: { type: "json_schema", json_schema: { name: "decision", strict: true, schema } } });
  } catch (err) {
    if (err?.status !== 400) throw err;
    // The endpoint rejected json_schema. Retry once in JSON-object mode with the schema in the prompt.
    const content = `${prompt}\n\nReturn a single JSON object that matches this JSON Schema, and nothing else:\n${JSON.stringify(schema)}`;
    data = await post({ url, key, model, content, responseFormat: { type: "json_object" } });
  }
  const message = data?.choices?.[0]?.message;
  if (message?.refusal) throw new Error(`${LABEL}: the model refused to answer.`);
  const text = typeof message?.content === "string" ? message.content : "";
  if (!text.trim()) throw new Error(`${LABEL}: the response had no content.`);
  return { model, ...normalizeLlmAnswer(question, parseJsonText(text, LABEL), LABEL) };
}
