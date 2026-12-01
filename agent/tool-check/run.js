// Runs the review: one model request that may read the two standard pages, and nothing else.

import { sendChat } from "../../shared/llm/providers.js";
import { executeWebTool, getWebTools, resetWebToolBudget } from "../../shared/web/registry.js";
import { createEgressGuard, hostOfUrl } from "../../shared/web/egress-guard.js";
import { REVIEWER_INSTRUCTION, STANDARD_HOSTS, buildReviewMessage } from "./prompt.js";
import { parseReview } from "./parse.js";

/** A fetched page counts as read only when real text came back, not an error page. */
const MIN_READ_CHARS = 500;

/** The standard hosts that `result` (a fetch or scrape result) holds real page text for. */
export function hostsRead(result) {
  const items = [result, ...(Array.isArray(result?.results) ? result.results : [])];
  const hosts = new Set();
  for (const item of items) {
    if (!item || typeof item !== "object" || typeof item.url !== "string" || typeof item.content !== "string") continue;
    if (item.content.length < MIN_READ_CHARS) continue;
    const host = hostOfUrl(item.url);
    if (host && STANDARD_HOSTS.includes(host)) hosts.add(host);
  }
  return hosts;
}

/**
 * Reviews `tools` with the selected model. The model gets the active web provider's tools and no page tool.
 * A fetch of the two standard hosts runs freely; any other address asks first, as in chat.
 * Resolves to `{ review, raw, hostsRead, webToolCount }`: `review` is null when the reply could not be read, and
 * `hostsRead` lists the standard hosts a fetch actually returned text for (what the model says does not count).
 * Throws what `sendChat` throws, including a cancelled turn (`error.cancelled`).
 */
export async function runToolCheck({ settings, tools, requestApproval, signal, deps = {} }) {
  const d = { sendChat, getWebTools, executeWebTool, resetWebToolBudget, createEgressGuard, ...deps };
  const read = new Set();
  d.resetWebToolBudget();
  const egress = d.createEgressGuard({ allowedHosts: STANDARD_HOSTS, requestApproval });
  const webTools = d.getWebTools(settings);

  const reply = await d.sendChat({
    settings,
    message: buildReviewMessage(tools),
    history: [],
    tools: webTools,
    systemInstruction: REVIEWER_INSTRUCTION,
    signal,
    executeTool: async (tool, args) => {
      const result = await egress.run(tool.name, args, () => d.executeWebTool(tool.name, args, settings));
      for (const host of hostsRead(result)) read.add(host);
      return result;
    },
  });

  const raw = typeof reply?.text === "string" ? reply.text : "";
  return { review: parseReview(raw), raw, hostsRead: [...read].sort(), webToolCount: webTools.length };
}
