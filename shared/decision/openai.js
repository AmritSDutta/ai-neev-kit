// OpenAI-compatible adapter: structured output only.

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

export async function decideWithOpenAI({ settings, state, question }) {
  const key = settings.openaiApiKey;
  const model = settings.decisionOpenaiModel;
  const url = `${assertSecureBaseUrl(settings.openaiBaseUrl)}/chat/completions`;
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
