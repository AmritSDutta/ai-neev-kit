// Code review fixes: the "no WebMCP" message, tooling notes, and documentation that must match the code.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { NO_MODEL_CONTEXT } from "../shared/webmcp/page-runtime.js";
import { renderToolList } from "../agent/tool-list.js";
import { FakeDocument, findAll } from "./dom-fake.mjs";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

/* ---------- 6. the "no WebMCP" message ---------- */

test("the no-WebMCP message names the Chrome version and the flag, not only the page", () => {
  assert.match(NO_MODEL_CONTEXT, /^WebMCP is not available on this page/);
  assert.match(NO_MODEL_CONTEXT, /Chrome 146 or later/);
  assert.match(NO_MODEL_CONTEXT, /#enable-webmcp-testing/);
});

test("the agent still installs on Chrome 116, because it works without WebMCP", () => {
  assert.equal(JSON.parse(read("agent/manifest.json")).minimum_chrome_version, "116");
});

/* ---------- 7. tooling notes ---------- */

test("package.json asks for Node 21 or later, which the test glob needs", () => {
  assert.equal(JSON.parse(read("package.json")).engines.node, ">=21");
});

test("confirmToolCalls is explained where it is defined, and still exists", () => {
  const text = read("agent/store.js");
  const comment = text.slice(0, text.indexOf("export const AGENT_DEFAULTS"));
  assert.match(comment, /confirmToolCalls/);
  assert.match(comment, /nothing reads it/i);
  assert.match(text, /confirmToolCalls: true/);
});

/* ---------- 8. documentation that must match the code ---------- */

test("a read-only badge says it is the page's claim; the text stays the same", () => {
  const doc = new FakeDocument();
  const container = doc.createElement("div");
  const tool = { name: "t", description: "d", origin: "https://a.com", frameId: 0, inputSchema: { type: "object" }, annotations: { readOnlyHint: true, consequentialHint: false } };
  renderToolList({ container, tools: [tool], onExecute: async () => ({}) });
  const badge = findAll(container, (n) => n.textContent === "read-only")[0];
  assert.ok(badge);
  assert.equal(badge.getAttribute("title"), "The page says this tool is read-only");
});

test("the four places that listed the model IDs as unverified now say they were tested by hand", () => {
  for (const f of ["docs/DECISIONS.md", "docs/settings.mdx", "docs/troubleshooting.mdx", "shared/data/settings.js"]) {
    const text = read(f);
    assert.match(text, /tested by hand by the maintainer \(reported 2026-12-01\)/, f);
  }
  assert.ok(!/are not checked against live docs/.test(read("docs/settings.mdx")));
});

test("both settings notices keep the tested sentence and name the dictionary and math services", () => {
  const sentence = "Page text, your questions, and tool results are sent to the model provider you select.";
  for (const f of ["agent/options.js", "reader/options.js"]) {
    const notice = /legalNotice:\s*"([^"]+)"/.exec(read(f))[1];
    assert.ok(notice.includes(sentence), f);
    assert.ok(notice.includes("api.mathjs.org") && notice.includes("api.dictionaryapi.dev"), f);
  }
});

test("DISCLOSURE, the README, and the security page name the services that need no key", () => {
  assert.ok(/api\.mathjs\.org/.test(read("DISCLOSURE.md")) && /api\.dictionaryapi\.dev/.test(read("DISCLOSURE.md")));
  const readme = read("README.md");
  const safety = readme.slice(readme.indexOf("## How it stays safe"), readme.indexOf("## Repository layout"));
  assert.ok(safety.includes("api.mathjs.org") && safety.includes("api.dictionaryapi.dev"));
  const security = read("docs/security.mdx");
  assert.ok(security.includes("api.mathjs.org") && security.includes("api.dictionaryapi.dev"));
  assert.ok(!/Requests go only to the provider endpoints you configure/.test(security));
  assert.ok(!/No call is made by default/.test(read("DISCLOSURE.md")));
  assert.match(read("DISCLOSURE.md"), /need no key and have no setting/);
});

test("the security page describes approval as covering tools the page marks as mutating", () => {
  const security = read("docs/security.mdx");
  assert.match(security, /through a tool the page marks as mutating/);
  assert.match(security, /read-only[^.]*the page's own claim/i);
  assert.match(security, /best-effort/);
});

test("PLAN.md and the main spec point from the old Jev address to the current one", () => {
  for (const f of ["docs/PLAN.md", ".kiro/specs/ai-neev-kit/requirements.md"]) {
    const lines = read(f).split("\n").filter((l) => l.includes("jev-ai.org/api/v1/systemone"));
    assert.ok(lines.length >= 1, f);
    for (const line of lines) assert.match(line, /superseded: `https:\/\/api\.typesafe\.ai\/v1\/systemone`/, `${f}: ${line.slice(0, 60)}`);
  }
});
