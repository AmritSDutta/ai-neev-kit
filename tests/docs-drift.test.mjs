// Keeps the documents from drifting away from the code in mechanical ways: numbers, names, paths, and pages.
// It cannot check meaning. The page-by-page audit in .kiro/specs/docs-accuracy/audit.md does that.
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

const ROOT = new URL("../", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1");
const read = (path) => readFileSync(join(ROOT, path), "utf8");

function walk(dir, out = []) {
  for (const name of readdirSync(join(ROOT, dir))) {
    const rel = `${dir}/${name}`;
    if (statSync(join(ROOT, rel)).isDirectory()) walk(rel, out);
    else out.push(rel);
  }
  return out;
}

// Tracked files, plus new files that are not ignored yet, so the test works before the first commit.
const trackedFiles = new Set(
  execFileSync("git", ["ls-files", "--cached", "--others", "--exclude-standard"], { cwd: ROOT, encoding: "utf8" }).split("\n").filter(Boolean),
);
const docPages = walk("docs").filter((f) => f.endsWith(".mdx"));
const COVERED = [...docPages, "README.md", "USER_MANUAL_AGENT.md", "USER_MANUAL_READER.md", "DISCLOSURE.md"];
const sourceFiles = ["shared", "agent", "reader"].flatMap((d) => walk(d)).filter((f) => f.endsWith(".js") && !f.includes("/dist/"));
const allCode = sourceFiles.map(read).join("\n");

/* ---------- 1. limits ---------- */

/** [source file, symbol as written in docs/limits.mdx, pattern with one capture group for the number] */
const LIMITS = [
  ["shared/llm/schema.js", "TOOL_LIMITS.maxDescriptionChars", /maxDescriptionChars:\s*(\d+)/],
  ["shared/llm/schema.js", "TOOL_LIMITS.maxSchemaChars", /maxSchemaChars:\s*(\d+)/],
  ["shared/webmcp/protocol.js", "MAX_PAGE_SCHEMA_CHARS", /MAX_PAGE_SCHEMA_CHARS\s*=\s*(\d+)/],
  ["shared/webmcp/protocol.js", "MAX_PAGE_RESULT_CHARS", /MAX_PAGE_RESULT_CHARS\s*=\s*(\d+)/],
  ["shared/llm/schema.js", "TOOL_BUDGETS.page.maxTools", /page:\s*Object\.freeze\(\{\s*maxTools:\s*(\d+)/],
  ["shared/llm/schema.js", "TOOL_BUDGETS.page.maxTotalChars", /page:\s*Object\.freeze\(\{[^}]*maxTotalChars:\s*(\d+)/],
  ["shared/llm/schema.js", "TOOL_BUDGETS.builtin.maxTools", /builtin:\s*Object\.freeze\(\{\s*maxTools:\s*(\d+)/],
  ["shared/llm/schema.js", "TOOL_BUDGETS.builtin.maxTotalChars", /builtin:\s*Object\.freeze\(\{[^}]*maxTotalChars:\s*(\d+)/],
  ["agent/tools.js", "MAX_LLM_NAME", /MAX_LLM_NAME\s*=\s*(\d+)/],
  ["shared/llm/providers.js", "MAX_TOOL_STEPS", /MAX_TOOL_STEPS\s*=\s*(\d+)/],
  ["shared/llm/providers.js", "MAX_TOOL_CALLS_PER_STEP", /MAX_TOOL_CALLS_PER_STEP\s*=\s*(\d+)/],
  ["shared/llm/providers.js", "MAX_TOOL_RESULT_CHARS", /MAX_TOOL_RESULT_CHARS\s*=\s*(\d+)/],
  ["shared/llm/providers.js", "ERROR_BODY_CHARS", /ERROR_BODY_CHARS\s*=\s*(\d+)/],
  ["shared/llm/providers.js", "http.timeoutMs", /http\s*=\s*\{\s*timeoutMs:\s*(\d+)/],
  ["shared/web/http.js", "webHttp.timeoutMs", /webHttp\s*=\s*\{\s*timeoutMs:\s*(\d+)/],
  ["shared/web/registry.js", "WEB_BUDGET.maxCalls", /WEB_BUDGET\s*=\s*Object\.freeze\(\{\s*maxCalls:\s*(\d+)/],
  ["shared/web/registry.js", "WEB_BUDGET.maxChars", /WEB_BUDGET\s*=\s*Object\.freeze\(\{[^}]*maxChars:\s*(\d+)/],
  ["shared/decision/tool.js", "DECISION_BUDGET.maxCalls", /DECISION_BUDGET\s*=\s*Object\.freeze\(\{\s*maxCalls:\s*(\d+)/],
  ["shared/dictionary/index.js", "DICTIONARY_BUDGET.maxCalls", /DICTIONARY_BUDGET\s*=\s*Object\.freeze\(\{\s*maxCalls:\s*(\d+)/],
  ["shared/math/index.js", "MATH_BUDGET.maxCalls", /MATH_BUDGET\s*=\s*Object\.freeze\(\{\s*maxCalls:\s*(\d+)/],
  ["agent/budget.js", "PAGE_READ_BUDGET", /PAGE_READ_BUDGET\s*=\s*(\d+)/],
  ["agent/budget.js", "PAGE_TOOL_BUDGET", /PAGE_TOOL_BUDGET\s*=\s*(\d+)/],
  ["shared/web/result.js", "DEFAULT_MAX_RESULTS", /DEFAULT_MAX_RESULTS\s*=\s*(\d+)/],
  ["shared/web/result.js", "MAX_RESULTS_LIMIT", /MAX_RESULTS_LIMIT\s*=\s*(\d+)/],
  ["shared/web/result.js", "MAX_FIELD_CHARS", /MAX_FIELD_CHARS\s*=\s*(\d+)/],
  ["shared/web/result.js", "MAX_RESULT_CHARS", /MAX_RESULT_CHARS\s*=\s*(\d+)/],
  ["agent/page-read.js", "PAGE_READ_CHUNK", /PAGE_READ_CHUNK\s*=\s*(\d+)/],
  ["shared/decision/common.js", "MAX_JEV_STATE_CHARS", /MAX_JEV_STATE_CHARS\s*=\s*(\d+)/],
  ["shared/decision/common.js", "MAX_TOOL_STATE_CHARS", /MAX_TOOL_STATE_CHARS\s*=\s*(\d+)/],
  ["shared/decision/common.js", "MAX_INSTRUCTIONS", /MAX_INSTRUCTIONS\s*=\s*(\d+)/],
  ["shared/decision/common.js", "MAX_OPTION_VALUE", /MAX_OPTION_VALUE\s*=\s*(\d+)/],
  ["shared/decision/common.js", "MAX_OPTION_DESCRIPTION", /MAX_OPTION_DESCRIPTION\s*=\s*(\d+)/],
  ["shared/decision/common.js", "MAX_TIER", /MAX_TIER\s*=\s*(\d+)/],
  ["reader/tools.js", "MAX_ROUTING_MESSAGE", /MAX_ROUTING_MESSAGE\s*=\s*(\d+)/],
  ["reader/tools.js", "MAX_ROUTING_PAGE_CHARS", /MAX_ROUTING_PAGE_CHARS\s*=\s*(\d+)/],
  ["shared/math/index.js", "MATH_LIMITS.maxExpressions", /maxExpressions:\s*(\d+)/],
  ["shared/math/index.js", "MATH_LIMITS.maxExpression", /maxExpression:\s*(\d+)/],
  ["shared/math/index.js", "MATH_LIMITS.maxResult", /maxResult:\s*(\d+)/],
  ["shared/math/index.js", "MATH_LIMITS.maxPrecision", /maxPrecision:\s*(\d+)/],
  ["shared/math/index.js", "MATH_LIMITS.timeoutMs", /timeoutMs:\s*(\d+)/],
  ["shared/dictionary/index.js", "DICTIONARY_LIMITS.maxWord", /maxWord:\s*(\d+)/],
  ["shared/dictionary/index.js", "DICTIONARY_LIMITS.maxMeanings", /maxMeanings:\s*(\d+)/],
  ["shared/dictionary/index.js", "DICTIONARY_LIMITS.maxDefinitions", /maxDefinitions:\s*(\d+)/],
  ["shared/dictionary/index.js", "DICTIONARY_LIMITS.maxRelated", /maxRelated:\s*(\d+)/],
  ["shared/dictionary/index.js", "DICTIONARY_LIMITS.maxText", /maxText:\s*(\d+)/],
  ["agent/tool-check/prompt.js", "MAX_REVIEWED_TOOLS", /MAX_REVIEWED_TOOLS\s*=\s*(\d+)/],
  ["agent/tool-check/prompt.js", "MAX_DATA_CHARS", /MAX_DATA_CHARS\s*=\s*(\d+)/],
  ["agent/tool-check/parse.js", "MAX_SUGGESTIONS", /MAX_SUGGESTIONS\s*=\s*(\d+)/],
  ["agent/tool-check/parse.js", "MAX_REASONS", /MAX_REASONS\s*=\s*(\d+)/],
  ["agent/tool-check/parse.js", "MAX_SUGGESTION_CHARS", /MAX_SUGGESTION_CHARS\s*=\s*(\d+)/],
  ["agent/tool-check/parse.js", "MAX_QUOTE_CHARS", /MAX_QUOTE_CHARS\s*=\s*(\d+)/],
  ["agent/tool-check/parse.js", "MAX_RAW_CHARS", /MAX_RAW_CHARS\s*=\s*(\d+)/],
  ["agent/tool-check/run.js", "MIN_READ_CHARS", /MIN_READ_CHARS\s*=\s*(\d+)/],
  ["agent/tool-check/view.js", "SHORT_CARD_MAX_ITEMS", /SHORT_CARD_MAX_ITEMS\s*=\s*(\d+)/],
  ["agent/frames.js", "MAX_FRAMES", /MAX_FRAMES\s*=\s*(\d+)/],
  ["agent/frames.js", "MAX_TOOLS_PER_FRAME", /MAX_TOOLS_PER_FRAME\s*=\s*(\d+)/],
  ["agent/frames.js", "listFrameTools.timeoutMs", /listFrameTools\([^)]*timeoutMs\s*=\s*(\d+)/],
  ["agent/frames.js", "frameOrigins.timeoutMs", /frameOrigins\([^)]*timeoutMs\s*=\s*(\d+)/],
  ["agent/frames.js", "executeInFrame.timeoutMs", /executeInFrame\([^)]*timeoutMs\s*=\s*(\d+)/],
  ["agent/tab-session.js", "MAX_HISTORY_ENTRIES", /MAX_HISTORY_ENTRIES\s*=\s*(\d+)/],
  ["reader/sidebar.js", "MAX_HISTORY_ENTRIES", /MAX_HISTORY_ENTRIES\s*=\s*(\d+)/],
  ["agent/rescan.js", "RESCAN_MIN_GAP_MS", /RESCAN_MIN_GAP_MS\s*=\s*(\d+)/],
  ["agent/rescan.js", "RESCAN_DEBOUNCE_MS", /RESCAN_DEBOUNCE_MS\s*=\s*(\d+)/],
  ["shared/page/extract.js", "MAX_TEXT", /MAX_TEXT\s*=\s*(\d+)/],
  ["shared/page/extract.js", "MAX_SELECTION", /MAX_SELECTION\s*=\s*(\d+)/],
  ["shared/page/extract.js", "MAX_SCAN", /MAX_SCAN\s*=\s*(\d+)/],
  ["shared/page/extract.js", "MAX_HEADINGS", /MAX_HEADINGS\s*=\s*(\d+)/],
  ["reader/prompt.js", "SECTION_CHARS", /SECTION_CHARS\s*=\s*(\d+)/],
  ["reader/notes.js", "MAX_STORED_NOTES", /MAX_STORED_NOTES\s*=\s*(\d+)/],
  ["reader/notes-view.js", "PREVIEW_CHARS", /PREVIEW_CHARS\s*=\s*(\d+)/],
  ["shared/ui/chat.js", "MAX_CARD_CHARS", /MAX_CARD_CHARS\s*=\s*(\d+)/],
  ["shared/ui/chat.js", "FOOTER_LABEL_CHARS", /FOOTER_LABEL_CHARS\s*=\s*(\d+)/],
  ["shared/ui/markdown.js", "MAX_DEPTH", /MAX_DEPTH\s*=\s*(\d+)/],
  ["shared/web/firecrawl.js", "SCRAPE_TIMEOUT_MS", /SCRAPE_TIMEOUT_MS\s*=\s*(\d+)/],
  ["shared/webmcp/content-client.js", "LIST_TIMEOUT_MS", /LIST_TIMEOUT_MS\s*=\s*(\d+)/],
  ["shared/webmcp/content-client.js", "EXECUTE_TIMEOUT_MS", /EXECUTE_TIMEOUT_MS\s*=\s*(\d+)/],
  ["shared/approval/ask.js", "APPROVAL_TIMEOUT_MS", /APPROVAL_TIMEOUT_MS\s*=\s*(\d+)/],
  ["shared/ui/page-banner.js", "BANNER_RENEW_MS", /BANNER_RENEW_MS\s*=\s*(\d+)/],
  ["shared/ui/page-banner.js", "BANNER_TTL_MS", /BANNER_TTL_MS\s*=\s*(\d+)/],
  ["reader/ontology/store.js", "MAX_SAVED_GRAPHS", /MAX_SAVED_GRAPHS\s*=\s*(\d+)/],
  ["shared/ontology/common.js", "ONTOLOGY_LIMITS.minTerms", /minTerms:\s*(\d+)/],
  ["shared/ontology/common.js", "ONTOLOGY_LIMITS.maxTerms", /maxTerms:\s*(\d+)/],
  ["shared/ontology/common.js", "ONTOLOGY_LIMITS.maxCandidates", /maxCandidates:\s*(\d+)/],
  ["shared/ontology/common.js", "ONTOLOGY_LIMITS.maxRelations", /maxRelations:\s*(\d+)/],
  ["shared/ontology/common.js", "ONTOLOGY_LIMITS.maxInputChars", /maxInputChars:\s*(\d+)/],
  ["shared/ontology/common.js", "ONTOLOGY_LIMITS.maxDefinitionChars", /maxDefinitionChars:\s*(\d+)/],
  ["shared/ontology/common.js", "ONTOLOGY_LIMITS.maxEvidenceChars", /maxEvidenceChars:\s*(\d+)/],
  ["shared/ontology/common.js", "KEEP_RULE.minCount", /minCount:\s*(\d+)/],
  ["shared/ontology/common.js", "KEEP_RULE.trustedRank", /trustedRank:\s*(\d+)/],
  ["shared/ontology/study.js", "STUDY_LIMITS.maxSelected", /maxSelected:\s*(\d+)/],
  ["shared/ontology/study.js", "STUDY_LIMITS.maxQuestions", /maxQuestions:\s*(\d+)/],
  ["shared/ontology/study.js", "STUDY_LIMITS.maxQueries", /maxQueries:\s*(\d+)/],
  ["shared/ontology/study.js", "STUDY_LIMITS.maxLinksPerQuery", /maxLinksPerQuery:\s*(\d+)/],
  ["shared/ontology/study.js", "STUDY_LIMITS.maxRelationLines", /maxRelationLines:\s*(\d+)/],
  ["shared/ontology/common.js", "ANNOTATION_LIMITS.maxPerTopic", /maxPerTopic:\s*(\d+)/],
  ["shared/ontology/common.js", "ANNOTATION_LIMITS.maxChars", /maxChars:\s*(\d+)/],
];

/** The ways a number can be written on the page: 12000, 12,000, 15 s or 15 seconds, 1,500 ms. */
function spellings(n) {
  const out = new Set([String(n), n.toLocaleString("en-US")]);
  if (n >= 1000 && n % 1000 === 0) {
    out.add(`${n / 1000} s`);
    out.add(`${n / 1000} seconds`);
    out.add(`${n / 1000} second`);
  }
  out.add(`${n.toLocaleString("en-US")} ms`);
  return [...out];
}

test("docs/limits.mdx lists every limit constant with its current value", () => {
  const page = read("docs/limits.mdx");
  const rows = page.split("\n").filter((l) => l.startsWith("|"));
  const problems = [];
  for (const [file, symbol, pattern] of LIMITS) {
    const match = pattern.exec(read(file));
    if (!match) { problems.push(`${file}: could not find ${symbol}; update tests/docs-drift.test.mjs`); continue; }
    const value = Number(match[1]);
    const row = rows.find((r) => r.includes(`\`${symbol}\``));
    if (!row) { problems.push(`docs/limits.mdx has no row for \`${symbol}\` (${file}, value ${value})`); continue; }
    if (!spellings(value).some((s) => row.includes(s))) problems.push(`docs/limits.mdx row for \`${symbol}\` does not show ${value}: ${row.slice(0, 100)}`);
  }
  assert.deepEqual(problems, []);
});

/* ---------- 2. tools ---------- */

test("every built-in tool name in the code is in docs/shared-library.mdx, the one page that lists them", () => {
  const names = [...new Set(allCode.match(/\bbuiltin_[a-z_]+\b/g))].sort();
  assert.ok(names.length >= 8, "found the built-in tool names");
  const library = read("docs/shared-library.mdx");
  assert.deepEqual(names.filter((name) => !library.includes(name)).map((name) => `docs/shared-library.mdx does not name ${name}`), []);
  // The README points there instead of repeating the table.
  assert.ok(read("README.md").includes("docs/shared-library.mdx"), "the README links to docs/shared-library.mdx");
});

/* ---------- 3. settings ---------- */

test("every setting key is in docs/settings.mdx", () => {
  const source = read("shared/data/settings.js");
  const start = source.indexOf("SHARED_DEFAULTS = Object.freeze({");
  const block = source.slice(start, source.indexOf("});", start));
  const keys = [...block.matchAll(/^\s{2}([a-zA-Z]+):/gm)].map((m) => m[1]);
  keys.push(...[...read("agent/store.js").matchAll(/AGENT_DEFAULTS = Object\.freeze\(\{([^}]*)\}/g)].flatMap((m) => [...m[1].matchAll(/([a-zA-Z]+):/g)].map((k) => k[1])));
  assert.ok(keys.length > 20, "found the setting keys");
  const page = read("docs/settings.mdx");
  assert.deepEqual(keys.filter((k) => !page.includes(`\`${k}\``)).map((k) => `docs/settings.mdx does not name \`${k}\``), []);
});

/* ---------- 4. references ---------- */

test("every repository path, npm script, and docs page a document names exists", () => {
  const scripts = JSON.parse(read("package.json")).scripts;
  const problems = [];
  const pathPattern = /`((?:[A-Za-z0-9_.-]+\/)+[A-Za-z0-9_.-]+\.(?:js|mjs|json|mdx|md|css|html|py|yml))`/g;
  // docs/PLAN.md and docs/DECISIONS.md are history: they may name files that no longer exist.
  for (const file of [...COVERED, "KIRO_USAGE.md", "SUBMISSION.md"]) {
    const text = read(file);
    for (const m of text.matchAll(pathPattern)) {
      const path = m[1];
      if (path.startsWith("..") || path.includes("dist/") || path.includes("*")) continue;
      if (!trackedFiles.has(path) && !trackedFiles.has(`docs/${path}`)) problems.push(`${file} names ${path}, which does not exist`);
    }
    for (const m of text.matchAll(/npm run ([a-z:-]+)/g)) {
      if (!scripts[m[1]]) problems.push(`${file} names npm run ${m[1]}, which is not in package.json`);
    }
  }
  assert.deepEqual(problems, []);
});

/* ---------- 5. permissions ---------- */

test("every manifest permission and host is on that app's permissions page", () => {
  const problems = [];
  for (const app of ["agent", "reader"]) {
    const manifest = JSON.parse(read(`${app}/manifest.json`));
    const page = read(`docs/${app}/permissions.mdx`);
    for (const p of manifest.permissions) if (!page.includes(`\`${p}\``)) problems.push(`docs/${app}/permissions.mdx does not name permission ${p}`);
    for (const h of [...(manifest.host_permissions ?? []), ...(manifest.optional_host_permissions ?? [])]) {
      if (!page.includes(h) && !page.includes(h.replace(/\/\*$/, ""))) problems.push(`docs/${app}/permissions.mdx does not name host ${h}`);
    }
  }
  assert.deepEqual(problems, []);
});

/* ---------- 6. navigation ---------- */

test("docs/docs.json lists every page, and every listed page exists", () => {
  const nav = JSON.parse(read("docs/docs.json")).navigation;
  const listed = new Set();
  const collect = (pages) => { for (const p of pages) { if (typeof p === "string") listed.add(p); else collect(p.pages ?? []); } };
  for (const group of nav.groups) collect(group.pages);
  const existing = new Set(docPages.map((f) => f.replace(/^docs\//, "").replace(/\.mdx$/, "")));
  assert.deepEqual([...existing].filter((p) => !listed.has(p)).map((p) => `${p} is not in docs.json`), []);
  assert.deepEqual([...listed].filter((p) => !existing.has(p)).map((p) => `docs.json lists ${p}, which does not exist`), []);
});

/* ---------- 7. sources ---------- */

test("every docs page except the index names code files as its source", () => {
  const problems = [];
  for (const file of docPages) {
    if (file === "docs/index.mdx") continue;
    const line = read(file).split("\n").find((l) => l.startsWith("Source:"));
    if (!line) { problems.push(`${file} has no Source line`); continue; }
    if (!/`(?:shared|agent|reader|scripts|tests|public|\.github|\.kiro)\/[^`]*`|`(?:server\.js|package\.json)`/.test(line)) problems.push(`${file}: the Source line names no code file`);
  }
  assert.deepEqual(problems, []);
});
