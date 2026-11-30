// Tools, decision routing, and source chips for the reader. Pure functions: no chrome.* here.
// The reader never declares or runs page tools.

import { capTools } from "../shared/llm/schema.js";
import { getWebTools, isWebTool, executeWebTool } from "../shared/web/registry.js";
import { getDecisionTools, isDecisionTool, executeDecisionTool, decisionReady, decide as realDecide } from "../shared/decision/index.js";

/** The active web provider's tools and the optional decision tool, capped. No page tools. */
export function buildReaderTools(settings) {
  return capTools([...getWebTools(settings), ...getDecisionTools(settings)]);
}

/**
 * Runs a web or decision tool. Web tools go through `egress` when it is given: a fetch or scrape of an address the
 * user did not choose asks for approval first. Page tools do not exist here, so any other name is refused.
 */
export async function executeReaderTool({ tool, args, settings, runWeb = executeWebTool, runDecision = executeDecisionTool, egress }) {
  if (isWebTool(tool?.name)) {
    const run = () => runWeb(tool.name, args, settings);
    return egress ? egress.run(tool.name, args, run) : run();
  }
  if (isDecisionTool(tool?.name)) return runDecision(tool.name, args, settings);
  throw new Error(`Unknown tool: ${tool?.name}`);
}

export const ROUTING_QUESTION = Object.freeze({
  type: "choice",
  instructions: "Where is the best place to look for the answer to the user's message: the page they are reading, the web, or both?",
  options: [
    { value: "page", description: "The answer is probably in the page the user is reading." },
    { value: "web", description: "The answer needs information from outside the page." },
    { value: "both", description: "The answer needs the page and information from outside it." },
  ],
});

const MAX_ROUTING_MESSAGE = 3000;

export function buildRoutingState({ message, snapshot }) {
  return `Page title: ${snapshot?.title || "(unknown)"}\nUser message: ${String(message).slice(0, MAX_ROUTING_MESSAGE)}`;
}

/**
 * Optional first step. Returns null when it does not apply (routing off, or no decision provider ready),
 * `{ value, confidence?, provider }` on success, and `{ error }` when the decision call fails.
 */
export async function routeWithDecision({ settings, message, snapshot, decide = realDecide }) {
  if (settings?.decisionRouting !== true || !decisionReady(settings)) return null;
  try {
    const result = await decide({
      settings,
      state: buildRoutingState({ message, snapshot }),
      question: { ...ROUTING_QUESTION, options: ROUTING_QUESTION.options.map((o) => ({ ...o })) },
    });
    return { value: result.value, confidence: result.confidence, provider: result.provider };
  } catch (err) {
    return { error: String(err?.message || err) };
  }
}

/** URLs found in a web tool result (`url` and `results[].url`), http and https only. */
export function extractUrls(result) {
  const urls = [];
  const add = (u) => {
    if (typeof u === "string" && /^https?:\/\//i.test(u)) urls.push(u);
  };
  if (result && typeof result === "object") {
    add(result.url);
    for (const r of Array.isArray(result.results) ? result.results : []) add(r?.url);
  }
  return urls;
}

function hostOf(url) {
  try {
    return new URL(url).hostname;
  } catch {
    return url;
  }
}

/** Short labels shown above an answer. `webUrls` are the URLs the web tools returned this turn. */
export function buildSourceChips({ routing, snapshot, webUrls = [] }) {
  const chips = [];
  if (routing?.error) chips.push("Routing: unavailable");
  else if (routing?.value) {
    const pct = typeof routing.confidence === "number" ? ` (${Math.round(routing.confidence * 100)}%)` : "";
    chips.push(`Routing: ${routing.value}${pct}`);
  }
  if (snapshot?.text) chips.push(`Page: ${snapshot.title || snapshot.url || "this page"}`.slice(0, 120));
  const hosts = [...new Set(webUrls.map(hostOf))].slice(0, 5);
  for (const host of hosts) chips.push(`Web: ${host}`);
  return chips;
}
