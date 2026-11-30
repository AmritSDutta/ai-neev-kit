// Gemini adapter: structured output only.

import { requestJson } from "../web/http.js";
import { toGeminiSchema } from "../llm/schema.js";
import { buildAnswerSchema, buildPrompt, normalizeLlmAnswer, parseJsonText } from "./common.js";

const ENDPOINT = "https://generativelanguage.googleapis.com/v1beta/models";
const LABEL = "Gemini";

export async function decideWithGemini({ settings, state, question }) {
  const key = settings.geminiApiKey;
  const model = settings.decisionGeminiModel;
  const data = await requestJson({
    provider: LABEL,
    url: `${ENDPOINT}/${encodeURIComponent(model)}:generateContent`,
    method: "POST",
    headers: { "x-goog-api-key": key },
    body: {
      contents: [{ role: "user", parts: [{ text: buildPrompt({ state, question }) }] }],
      generationConfig: {
        responseMimeType: "application/json",
        responseSchema: toGeminiSchema(buildAnswerSchema(question)),
        temperature: 0,
      },
    },
    secrets: [key],
  });
  const parts = data?.candidates?.[0]?.content?.parts;
  const text = (Array.isArray(parts) ? parts : []).filter((p) => typeof p.text === "string" && !p.thought).map((p) => p.text).join("");
  if (!text.trim()) throw new Error(`${LABEL}: the response had no content.`);
  return { model, ...normalizeLlmAnswer(question, parseJsonText(text, LABEL), LABEL) };
}
