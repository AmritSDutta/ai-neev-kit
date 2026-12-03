// builtin_webmcp_standard: a small, dated copy of basic WebMCP rules, for the tool check's reviewer only.
// It is a fallback for when the live pages cannot be read (web search off, or a page that blocks the fetch). It never
// replaces them: the result says so, and where the two differ the live pages win. No network, no page data, no setting.
//
// Refreshing: re-read the spec (https://webmachinelearning.github.io/webmcp/ and its repository), edit RULES, and update
// SPEC_COMMIT, SAVED_ON and RULES_REVISION together. Keep a rule only if its wording is confirmed in the spec text.
// Left out on purpose: untrustedContentHint and debugging, because the reviewer is not given those fields.

import { READ_ONLY_ANNOTATIONS } from "../../shared/web/result.js";

export const STANDARD_TOOL_NAME = "builtin_webmcp_standard";
/** The latest commit of the spec repository (webmachinelearning/webmcp) when the rules were saved. */
export const SPEC_COMMIT = "7567116";
export const SAVED_ON = "2026-12-03";
export const RULES_REVISION = 1;
export const MAX_RULE_CHARS = 160;

const BEST_PRACTICES = "spec README, Best Practices";
const ANNOTATIONS = "spec, ToolAnnotations";

export const RULES = Object.freeze([
  { id: "one-job", rule: "Each tool does one job. Do not register tools that overlap.", source: BEST_PRACTICES },
  { id: "precise-name", rule: "Name a tool with a precise verb that says what happens, for example create-event or start-event-creation.", source: BEST_PRACTICES },
  { id: "clear-description", rule: "Say what the tool does and when to use it, in positive wording, not a list of prohibitions.", source: BEST_PRACTICES },
  { id: "param-docs", rule: "Describe every input parameter. Use plain words in enums, not internal IDs.", source: BEST_PRACTICES },
  { id: "raw-input", rule: "Accept raw user input where reasonable, so the model does not compute or convert values.", source: BEST_PRACTICES },
  { id: "validate-in-code", rule: "Keep the schema loose, check strictly in execute, and return clear errors the agent can act on.", source: BEST_PRACTICES },
  { id: "few-tools", rule: "Keep the tool count small and register tools for the current page state.", source: BEST_PRACTICES },
  { id: "re-register", rule: "When the name, description or input schema change, unregister the tool and register it again.", source: BEST_PRACTICES },
  { id: "read-only-hint", rule: "Set readOnlyHint to true only for a tool that changes no state.", source: ANNOTATIONS },
  { id: "consequential-hint", rule: "Set consequentialHint to true for a tool whose action is significant, real-world or not reversible.", source: ANNOTATIONS },
].map((rule) => Object.freeze(rule)));

/** The live sources. They decide when they differ from the rules above. */
export const LINKS = Object.freeze([
  "https://webmachinelearning.github.io/webmcp/",
  "https://developer.chrome.com/docs/ai/webmcp",
  "https://developer.chrome.com/docs/ai/webmcp/best-practices",
  "https://developer.chrome.com/docs/ai/webmcp/secure-tools",
]);

const STANDARD = "WebMCP, a Draft Community Group Report of the W3C Web Machine Learning Community Group (no version number)";
const NOTE = "These are saved baseline rules, not the current standard. Where a live page differs, the live page decides.";

const DEFINITION = {
  name: STANDARD_TOOL_NAME,
  description: "Returns a saved, dated set of basic WebMCP rules and links to the live standard.",
  inputSchema: { type: "object", properties: {} },
};

export function getStandardTools() {
  return [{ ...DEFINITION, annotations: { ...READ_ONLY_ANNOTATIONS } }];
}

export function isStandardTool(name) {
  return name === STANDARD_TOOL_NAME;
}

/** The same result on every call. */
export function executeStandardTool(name) {
  if (!isStandardTool(name)) throw new Error(`Unknown tool: ${name}`);
  return { standard: STANDARD, specCommit: SPEC_COMMIT, savedOn: SAVED_ON, rulesRevision: RULES_REVISION, rules: RULES, links: LINKS, note: NOTE };
}
