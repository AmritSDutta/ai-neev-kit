// OpenAI adapter.
// Every question type uses OpenAI's Decisions API: POST <base URL>/decisions with { model, input, questions: [predicate | choice | score] }.
// Reference: https://developers.openai.com/api/reference/resources/decisions/methods/create
// A host with no /decisions route (HTTP 404 or 405) is retried on chat completions with structured output.

import { requestJson } from "../web/http.js";
import { assertSecureBaseUrl } from "../llm/providers.js";
import { buildAnswerSchema, buildPrompt, legendFor, normalizeLlmAnswer, parseJsonText } from "./common.js";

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

const DEFAULT_INSTRUCTIONS = {
  yes_no: "Is the condition described in the input true?",
  choice: "Which option best fits the input?",
  score: "Rate the input on the supplied levels.",
};
const isProb = (n) => typeof n === "number" && Number.isFinite(n) && n >= 0 && n <= 1;

/** Our question as one Decisions API question. Levels are indexed from 0 by the API, so our tier 1 is its level 0. */
function toDecisionQuestion(question) {
  const base = { name: "decision", instructions: question.instructions || DEFAULT_INSTRUCTIONS[question.type] };
  if (question.type === "yes_no") return { type: "predicate", ...base };
  if (question.type === "choice") return { type: "choice", ...base, choices: question.options.map((o) => ({ value: o.value, description: o.description })) };
  return { type: "score", ...base, levels: question.tiers.map((t) => ({ label: t })) };
}

/** Decisions API: one typed answer per question. See the reference linked at the top of this file. */
async function decideWithDecisionsApi({ base, key, model, state, question }) {
  const data = await requestJson({
    provider: LABEL,
    url: `${base}/decisions`,
    method: "POST",
    headers: { Authorization: `Bearer ${key}` },
    body: { model, input: state, questions: [toDecisionQuestion(question)] },
    secrets: [key],
  });
  const answer = data?.answers?.[0];
  const bad = (reason) => new Error(`${LABEL}: ${reason}`);
  if (answer?.type === "refusal") throw bad("the model refused to answer.");
  if (question.type === "yes_no") {
    if (answer?.type !== "predicate" || !isProb(answer.probability)) throw bad("the response has no predicate probability from 0 to 1.");
    return { model, value: answer.probability >= 0.5 }; // same 0.5 cut-off as Jev yes_no
  }
  const out = { model };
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

export async function decideWithOpenAI({ settings, state, question }) {
  const key = settings.openaiApiKey;
  const model = settings.decisionOpenaiModel;
  const base = assertSecureBaseUrl(settings.openaiBaseUrl);
  try {
    return await decideWithDecisionsApi({ base, key, model, state, question });
  } catch (err) {
    if (err?.status !== 404 && err?.status !== 405) throw err; // this host has no /decisions route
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
