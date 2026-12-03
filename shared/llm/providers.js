// Chat providers (Gemini and OpenAI-compatible) and the tool loop.

import { PROVIDERS, OPENAI_BASE_URL } from "../data/settings.js";
import { fetchText, cancelledError } from "../web/http.js";
import { DATE_LINE, fillDate } from "./date-suffix.js";
import { capTools, originalTool, toOpenAITools, toGeminiDeclarations } from "./schema.js";

export const MAX_TOOL_STEPS = 8;
/** Calls beyond this in one step are answered with an error and not run. */
export const MAX_TOOL_CALLS_PER_STEP = 16;
export const MAX_TOOL_RESULT_CHARS = 32000;
const ERROR_BODY_CHARS = 300;
const GEMINI_ENDPOINT = "https://generativelanguage.googleapis.com/v1beta/models";

/** Mutable so tests can shorten waits. */
export const http = { timeoutMs: 30000, retryDelayMs: 1000 };

const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

/** Returns the base URL without a trailing slash. Throws unless it is https, or http on loopback. */
export function assertSecureBaseUrl(value) {
  let url;
  try {
    url = new URL(String(value ?? "").trim());
  } catch {
    throw new Error("Base URL is not a valid URL.");
  }
  if (url.username || url.password) throw new Error("Base URL must not contain credentials.");
  if (url.protocol === "https:") return url.href.replace(/\/+$/, "");
  if (url.protocol === "http:" && LOOPBACK_HOSTS.has(url.hostname)) return url.href.replace(/\/+$/, "");
  throw new Error("Base URL must use https (http is allowed only for localhost, 127.0.0.1, or [::1]).");
}

function redact(text, secrets) {
  let out = String(text);
  for (const secret of secrets) {
    if (secret) out = out.split(secret).join("[redacted]");
  }
  return out;
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Throws when the caller has cancelled the turn (for example, because the tab changed). */
function throwIfCancelled(signal) {
  if (signal?.aborted) throw cancelledError("The turn was cancelled.");
}

/** POSTs JSON with a timeout that covers the body, and one retry on 429 or 503. Returns parsed JSON. */
async function postJson({ label, url, headers, body, secrets, signal }) {
  const init = { method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify(body) };
  let response;
  try {
    response = await fetchText(url, init, http.timeoutMs, signal);
    if (response.status === 429 || response.status === 503) {
      await sleep(http.retryDelayMs);
      response = await fetchText(url, init, http.timeoutMs, signal);
    }
  } catch (err) {
    if (err?.cancelled || signal?.aborted) throw cancelledError("The turn was cancelled.");
    if (err?.name === "AbortError") throw new Error(`${label} request timed out after ${http.timeoutMs / 1000} s.`);
    throw new Error(`${label} request failed: ${redact(err?.message || err, secrets)}`);
  }
  if (!response.ok) {
    const detail = redact(response.text, secrets).slice(0, ERROR_BODY_CHARS);
    throw new Error(`${label} ${response.status} ${response.statusText}: ${detail}`);
  }
  try {
    return JSON.parse(response.text);
  } catch {
    throw new Error(`${label} returned a response that is not valid JSON.`);
  }
}

/** Serializes a tool result and applies the 32,000-character cap. */
export function capToolResult(result) {
  let text;
  if (typeof result === "string") text = result;
  else {
    try {
      text = JSON.stringify(result);
    } catch {
      text = String(result);
    }
    if (text === undefined) text = "null";
  }
  if (text.length <= MAX_TOOL_RESULT_CHARS) return { text, truncated: false, original: result };
  const removed = text.length - MAX_TOOL_RESULT_CHARS;
  return { text: `${text.slice(0, MAX_TOOL_RESULT_CHARS)}[truncated ${removed} chars]`, truncated: true, original: result };
}

function messageText(entry) {
  return String(entry?.text ?? entry?.content ?? "");
}

function addUsage(total, step) {
  total.promptTokens += step.promptTokens || 0;
  total.completionTokens += step.completionTokens || 0;
  total.totalTokens += step.totalTokens || 0;
  if (typeof step.cachedTokens === "number") total.cachedTokens = (total.cachedTokens || 0) + step.cachedTokens;
}

function emptyUsage() {
  return { promptTokens: 0, completionTokens: 0, totalTokens: 0 };
}

function describeProvider(settings) {
  const id = settings?.llmProvider;
  const entry = PROVIDERS.find((p) => p.id === id);
  if (!entry) throw new Error("LLM provider is not configured.");
  const apiKey = String(settings[entry.needsKey] || "").trim();
  if (!apiKey) throw new Error("LLM provider is not configured.");
  if (id === "gemini") return { id, label: "Gemini", apiKey, model: settings.geminiModel };
  if (id === "openai") {
    return { id, label: "OpenAI", apiKey, model: settings.openaiModel, baseUrl: OPENAI_BASE_URL };
  }
  if (!String(settings.customBaseUrl || "").trim()) throw new Error("LLM provider is not configured.");
  return { id, label: "OpenAI-compatible", apiKey, model: settings.customModel, baseUrl: assertSecureBaseUrl(settings.customBaseUrl) };
}

function buildToolIndex(tools, nameOf) {
  const declared = capTools(tools, { nameOf });
  const byName = new Map();
  for (const tool of declared) byName.set(nameOf(tool), originalTool(tool));
  return { declared, byName };
}

async function runTool({ name, args, byName, executeTool, log }) {
  const tool = byName.get(name);
  if (!tool) return { value: { error: `Unknown tool: ${name}` }, ok: false };
  log?.({ kind: "tool_call", name, tool, args });
  try {
    const result = await executeTool(tool, args);
    const capped = capToolResult(result);
    log?.({ kind: "tool_result", name, tool, result });
    return { value: capped.truncated ? capped.text : capped.original, text: capped.text, ok: true };
  } catch (err) {
    const message = String(err?.message || err);
    log?.({ kind: "tool_error", name, tool, error: message });
    return { value: { error: message }, ok: false };
  }
}

/**
 * The answer for a call past the per-step limit. It is not run, but it still gets a response, because both
 * providers need one for every call the model made.
 */
function refuseCall({ name, byName, log }) {
  const error = `Too many tool calls in one step (the limit is ${MAX_TOOL_CALLS_PER_STEP}). This call was not run.`;
  const tool = byName.get(name);
  if (tool) log?.({ kind: "tool_error", name, tool, error });
  return { value: { error }, ok: false };
}

/* ---------------- Gemini ---------------- */

function geminiUsage(meta) {
  if (!meta) return {};
  const usage = {
    promptTokens: meta.promptTokenCount || 0,
    completionTokens: (meta.candidatesTokenCount || 0) + (meta.thoughtsTokenCount || 0),
    totalTokens: meta.totalTokenCount || 0,
  };
  if (typeof meta.cachedContentTokenCount === "number") usage.cachedTokens = meta.cachedContentTokenCount;
  return usage;
}

async function geminiRequest({ provider, body, signal }) {
  const url = `${GEMINI_ENDPOINT}/${encodeURIComponent(provider.model)}:generateContent`;
  return postJson({ label: provider.label, url, headers: { "x-goog-api-key": provider.apiKey }, body, secrets: [provider.apiKey], signal });
}

async function chatGemini({ provider, message, history, declared, byName, executeTool, log, systemInstruction, nameOf, signal }) {
  const contents = [];
  for (const entry of history) {
    const text = messageText(entry);
    if (!text) continue;
    contents.push({ role: entry.role === "assistant" || entry.role === "model" ? "model" : "user", parts: [{ text }] });
  }
  contents.push({ role: "user", parts: [{ text: message }] });

  const usage = emptyUsage();
  let lastText = "";
  let answeredBy = provider.model; // the model the response reports, else the configured one
  for (let step = 1; step <= MAX_TOOL_STEPS; step++) {
    throwIfCancelled(signal);
    const body = { contents };
    if (systemInstruction) body.systemInstruction = { parts: [{ text: systemInstruction }] };
    if (declared.length) body.tools = [{ functionDeclarations: toGeminiDeclarations(declared, { nameOf }) }];
    const data = await geminiRequest({ provider, body, signal });
    addUsage(usage, geminiUsage(data.usageMetadata));
    if (typeof data.modelVersion === "string" && data.modelVersion) answeredBy = data.modelVersion;

    const content = data.candidates?.[0]?.content;
    const parts = Array.isArray(content?.parts) ? content.parts : [];
    const text = parts.filter((p) => typeof p.text === "string" && !p.thought).map((p) => p.text).join("");
    const calls = parts.filter((p) => p.functionCall);
    if (text) lastText = text;
    if (!calls.length) return { text, usage, model: answeredBy };
    if (step === MAX_TOOL_STEPS) break;

    contents.push({ role: "model", parts }); // keep the model turn untouched (thought signatures)
    const responses = [];
    for (const [index, part] of calls.entries()) {
      throwIfCancelled(signal);
      const { name, args, id } = part.functionCall;
      const run = index >= MAX_TOOL_CALLS_PER_STEP
        ? refuseCall({ name, byName, log })
        : await runTool({ name, args: args ?? {}, byName, executeTool, log });
      const response = run.ok ? { result: run.value } : run.value;
      responses.push({ functionResponse: { ...(id ? { id } : {}), name, response } });
    }
    contents.push({ role: "user", parts: responses });
  }
  return { text: stoppedText(lastText), usage, model: answeredBy };
}

/* ---------------- OpenAI-compatible ---------------- */

function openaiUsage(u) {
  if (!u) return {};
  const usage = {
    promptTokens: u.prompt_tokens || 0,
    completionTokens: u.completion_tokens || 0,
    totalTokens: u.total_tokens || (u.prompt_tokens || 0) + (u.completion_tokens || 0),
  };
  const cached = u.prompt_tokens_details?.cached_tokens;
  if (typeof cached === "number") usage.cachedTokens = cached;
  return usage;
}

function parseArguments(raw) {
  if (raw && typeof raw === "object") return { args: raw };
  if (typeof raw !== "string" || raw.trim() === "") return { args: {} };
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? { args: parsed } : { error: "Tool arguments must be a JSON object." };
  } catch {
    return { error: "Tool arguments were not valid JSON." };
  }
}

/**
 * OpenAI (not an OpenAI-compatible endpoint) answers function tools on `/chat/completions` by its own default
 * reasoning effort, which is incompatible with tools for some models (reported: `gpt-6-luna`). Sending
 * `reasoning_effort: "none"` avoids that for the real endpoint. Custom endpoints are left alone: whether they
 * accept the field at all is unverified, and this codebase does not guess at a compatible server's behavior.
 */
async function postOpenAiChat({ provider, body, signal }) {
  const withEffort = declaresTools(body) && provider.id === "openai" ? { ...body, reasoning_effort: "none" } : body;
  try {
    return await postJson({
      label: provider.label, url: `${provider.baseUrl}/chat/completions`, headers: { Authorization: `Bearer ${provider.apiKey}` }, body: withEffort, secrets: [provider.apiKey], signal,
    });
  } catch (err) {
    // Some model families reject "none" specifically, with the same complaint. One retry, with the field gone.
    if (withEffort === body || !/reasoning_effort/i.test(String(err?.message))) throw err;
    const { reasoning_effort: _unused, ...withoutEffort } = withEffort;
    return postJson({
      label: provider.label, url: `${provider.baseUrl}/chat/completions`, headers: { Authorization: `Bearer ${provider.apiKey}` }, body: withoutEffort, secrets: [provider.apiKey], signal,
    });
  }
}

function declaresTools(body) {
  return Array.isArray(body.tools) && body.tools.length > 0;
}

async function chatOpenAI({ provider, message, history, declared, byName, executeTool, log, systemInstruction, nameOf, signal }) {
  const messages = [];
  if (systemInstruction) messages.push({ role: "system", content: systemInstruction });
  for (const entry of history) {
    const text = messageText(entry);
    if (!text) continue;
    messages.push({ role: entry.role === "assistant" || entry.role === "model" ? "assistant" : "user", content: text });
  }
  messages.push({ role: "user", content: message });

  const usage = emptyUsage();
  let lastText = "";
  let answeredBy = provider.model; // the model the response reports, else the configured one
  for (let step = 1; step <= MAX_TOOL_STEPS; step++) {
    throwIfCancelled(signal);
    const body = { model: provider.model, messages };
    if (declared.length) body.tools = toOpenAITools(declared, { nameOf });
    const data = await postOpenAiChat({ provider, body, signal });
    addUsage(usage, openaiUsage(data.usage));
    if (typeof data.model === "string" && data.model) answeredBy = data.model;

    const reply = data.choices?.[0]?.message ?? {};
    const text = typeof reply.content === "string" ? reply.content : "";
    const calls = Array.isArray(reply.tool_calls) ? reply.tool_calls : [];
    if (text) lastText = text;
    if (!calls.length) return { text, usage, model: answeredBy };
    if (step === MAX_TOOL_STEPS) break;

    messages.push({ role: "assistant", content: reply.content ?? null, tool_calls: calls });
    for (const [index, call] of calls.entries()) {
      throwIfCancelled(signal);
      const name = call.function?.name;
      const parsed = parseArguments(call.function?.arguments);
      let content;
      if (index >= MAX_TOOL_CALLS_PER_STEP) content = JSON.stringify(refuseCall({ name, byName, log }).value);
      else if (parsed.error) content = JSON.stringify({ error: parsed.error });
      else {
        const run = await runTool({ name, args: parsed.args, byName, executeTool, log });
        content = run.ok ? run.text : JSON.stringify(run.value);
      }
      messages.push({ role: "tool", tool_call_id: call.id, content });
    }
  }
  return { text: stoppedText(lastText), usage, model: answeredBy };
}

function stoppedText(lastText) {
  const note = `[Stopped after ${MAX_TOOL_STEPS} tool steps.]`;
  return lastText ? `${lastText}\n\n${note}` : note;
}

/* ---------------- Public API ---------------- */

/**
 * Runs one user turn, including the tool loop (at most 8 model steps).
 * `history` is an array of `{ role: "user" | "assistant", text }`.
 * `executeTool(tool, args)` receives the original tool object that `nameOf(tool)` resolved to.
 * `signal` (optional) cancels the turn: it is checked before each model call and before each tool, it cancels a request
 * in flight, and the thrown error has `cancelled: true`. A tool call already running is not interrupted; no later one starts.
 * Returns `{ text, usage, provider, model }`: `provider` is the provider ID (gemini, openai, custom), and `model` is the
 * model the last response reported, else the configured model.
 */
export async function sendChat({
  settings, message, history = [], tools = [], executeTool, log, systemInstruction, nameOf = (tool) => tool.name, signal,
}) {
  throwIfCancelled(signal);
  const provider = describeProvider(settings);
  const { declared, byName } = buildToolIndex(tools, nameOf);
  if (declared.length && typeof executeTool !== "function") throw new Error("executeTool is required when tools are provided.");
  const args = { provider, message: String(message ?? ""), history, declared, byName, executeTool, log, systemInstruction: systemInstruction ? fillDate(systemInstruction) : systemInstruction, nameOf, signal };
  const reply = await (provider.id === "gemini" ? chatGemini(args) : chatOpenAI(args));
  return { ...reply, provider: provider.id };
}

/** Gemini only. Returns one short suggested query, or "" when unavailable. */
export async function suggestPrompt({ settings, tools = [] }) {
  if (settings?.llmProvider !== "gemini" || !String(settings.geminiApiKey || "").trim()) return "";
  const provider = { label: "Gemini", apiKey: settings.geminiApiKey.trim(), model: settings.geminiModel };
  const list = capTools(tools).slice(0, 10).map((t) => `- ${t.name}: ${String(t.description).slice(0, 120)}`).join("\n");
  const prompt = list
    ? `These tools are available:\n${list}\n\nWrite one short request (under 15 words) a user could send to try one of them. Describe what to do in plain words, without the tool's name. Reply with the request only.`
    : "Write one short question (under 15 words) a user could ask a browser assistant. Reply with the question only.";
  try {
    const data = await geminiRequest({
      provider,
      body: { contents: [{ role: "user", parts: [{ text: fillDate(`${prompt}\n${DATE_LINE}`) }] }], generationConfig: { maxOutputTokens: 60, temperature: 0.7 } },
    });
    const parts = data.candidates?.[0]?.content?.parts ?? [];
    const text = parts.filter((p) => typeof p.text === "string" && !p.thought).map((p) => p.text).join("");
    return text.split("\n")[0].replace(/^["'\s]+|["'\s]+$/g, "").slice(0, 120);
  } catch {
    return "";
  }
}
