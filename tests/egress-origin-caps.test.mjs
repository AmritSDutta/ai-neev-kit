// Spec fix-egress-origin-caps: a new site in the same tab clears the agent's conversation, and page schemas and tool
// results are capped in the content script.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createTabSession } from "../agent/tab-session.js";
import { sanitizeTool, capPageResult, MAX_PAGE_SCHEMA_CHARS, MAX_PAGE_RESULT_CHARS } from "../shared/webmcp/protocol.js";

const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), "utf8").replace(/\r\n/g, "\n");

/* ---------- another site in the same tab ---------- */

test("a new top origin in the same tab clears the history and the Always allow grants", () => {
  const s = createTabSession();
  s.activate(7);
  assert.equal(s.changeOrigin("https://a.example"), false, "the first origin of a tab is not a change");
  s.addTurn("my secret question", "an answer");
  s.allowedOrigins.add("https://a.example");
  assert.equal(s.changeOrigin("https://a.example"), false, "a reload of the same site keeps the chat");
  assert.equal(s.history.length, 2);
  assert.equal(s.changeOrigin("https://b.example"), true);
  assert.deepEqual(s.history, []);
  assert.equal(s.allowedOrigins.size, 0);
  assert.equal(s.tabId, 7, "it is still the same tab");
});

test("an unknown origin (a failed or empty scan) is not a change and clears nothing", () => {
  const s = createTabSession();
  s.activate(1);
  s.changeOrigin("https://a.example");
  s.addTurn("q", "a");
  for (const unknown of [null, undefined, ""]) assert.equal(s.changeOrigin(unknown), false);
  assert.equal(s.history.length, 2);
  assert.equal(s.changeOrigin("https://a.example"), false, "the last known origin is kept across an unknown scan");
});

test("a tab switch starts with no known origin, and keeps the page address for the fetch check", () => {
  const s = createTabSession();
  s.activate(1);
  s.changeOrigin("https://a.example");
  s.setTopUrl("https://a.example/search?q=tents");
  assert.equal(s.topUrl, "https://a.example/search?q=tents");
  s.activate(2);
  assert.equal(s.topUrl, null);
  assert.equal(s.changeOrigin("https://b.example"), false, "the first origin of the new tab is not a change");
});

test("the side panel clears the turn, the approval, and the chat when the site changes, and says so", () => {
  const panel = read("agent/sidebar.js");
  assert.match(panel, /const moved = session\.changeOrigin\(top\);\s*if \(moved\) \{\s*gate\.cancel\(\);[^\n]*\n\s*approval\.cancelAll\(\);[^\n]*\n\s*chat\.clear\(\);\s*chat\.hideThinking\(\);\s*chat\.setSendEnabled\(true\);/);
  assert.match(panel, /New site in this tab: the conversation was cleared\./);
  assert.match(panel, /session\.setTopUrl\(frames\.find\(\(f\) => f\.frameId === 0\)\?\.url\);/);
  assert.match(panel, /allowedUrls: \(\) => \[session\.topUrl, \.\.\.messageUrls\]\.filter\(Boolean\),/);
  assert.match(read("reader/sidebar.js"), /allowedUrls: \(\) => \[paused \? null : current\?\.url, \.\.\.urlsInText\(text\)\]\.filter\(Boolean\),/);
});

/* ---------- caps at the source ---------- */

test("a tool schema over the cap is replaced by an open object schema; one within it is kept", () => {
  const big = { type: "object", properties: { x: { type: "string", description: "y".repeat(MAX_PAGE_SCHEMA_CHARS) } } };
  assert.deepEqual(sanitizeTool({ name: "t", inputSchema: big }).inputSchema, { type: "object", properties: {} });
  const small = { type: "object", properties: { q: { type: "string" } }, required: ["q"] };
  assert.deepEqual(sanitizeTool({ name: "t", inputSchema: small }).inputSchema, small);
  assert.equal(MAX_PAGE_SCHEMA_CHARS, 8000);
});

test("a tool result over the cap is cut with a marker; a smaller one passes unchanged", () => {
  assert.equal(MAX_PAGE_RESULT_CHARS, 32000);
  const long = "z".repeat(MAX_PAGE_RESULT_CHARS + 50);
  assert.equal(capPageResult(long), `${"z".repeat(MAX_PAGE_RESULT_CHARS)}[truncated 50 chars]`);
  const obj = { items: ["a".repeat(MAX_PAGE_RESULT_CHARS)] };
  const cut = capPageResult(obj);
  assert.equal(typeof cut, "string");
  assert.ok(cut.startsWith('{"items":["aaa'));
  assert.match(cut, /\[truncated \d+ chars\]$/);
  const fine = { ok: true, n: 3 };
  assert.equal(capPageResult(fine), fine);
  assert.equal(capPageResult(null), null);
});

test("the caps run in the content script, which the page cannot change, not in the page runtime", () => {
  const client = read("shared/webmcp/content-client.js");
  assert.match(client, /request\(MESSAGE_TYPES\.EXECUTE_TOOL, payload, executeTimeoutMs, "execute"\)\.then\(capPageResult\)/);
  assert.match(client, /result\.map\(sanitizeTool\)/);
  assert.doesNotMatch(read("shared/webmcp/page-runtime.js"), /capPageResult/);
});
