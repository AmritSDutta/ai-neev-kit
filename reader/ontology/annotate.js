// Annotate on the Topics page: one model call for the whole graph. Nothing is fetched and no tool is offered.

import { sendChat } from "../../shared/llm/providers.js";
import { buildAnnotatePrompt, parseAnnotations, withAnnotations } from "../../shared/ontology/annotate.js";

export const NO_ANNOTATIONS_MESSAGE = "The model did not suggest any usable details. Try again.";

/** Resolves to `{ record, count }`: the record with the new annotations and how many topics got some. Throws on a failed call or an empty reply. */
export async function runAnnotate({ record, settings, signal, send = sendChat }) {
  const prompt = buildAnnotatePrompt(record);
  const reply = await send({ settings, message: prompt.message, history: [], tools: [], systemInstruction: prompt.systemInstruction, signal });
  const annotations = parseAnnotations(reply?.text, record);
  const count = Object.keys(annotations).length;
  if (!count) throw new Error(NO_ANNOTATIONS_MESSAGE);
  return { record: withAnnotations(record, annotations), count };
}
