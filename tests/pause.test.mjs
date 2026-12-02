// "Pause this tab" in both apps, and the compact header controls.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createPauseStore, pauseKey, mountPauseButton, renderPausedNotice } from "../shared/ui/pause.js";
import { buildSystemInstruction, PAUSED_CONTEXT } from "../reader/prompt.js";
import { renderContextPanel } from "../reader/context-panel.js";
import { PAUSED_BADGE } from "../agent/tools.js";
import { FakeDocument, byClass, findAll } from "./dom-fake.mjs";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
/** The text of `function name(...) { ... }` in a source file, by brace matching. */
function body(src, name) {
  const start = src.search(new RegExp(`(async )?function ${name}\\(`));
  assert.ok(start >= 0, `${name} not found`);
  let i = src.indexOf("{", start), depth = 0;
  for (let j = i; j < src.length; j++) {
    if (src[j] === "{") depth++;
    else if (src[j] === "}" && --depth === 0) return src.slice(start, j + 1);
  }
  throw new Error(`${name} has no end`);
}

/* ---------- store ---------- */

function sessionArea(initial = {}) {
  const data = { ...initial };
  const listeners = new Set();
  return {
    data,
    changes: { addListener: (fn) => listeners.add(fn) },
    get: async (keys) => Object.fromEntries(keys.filter((k) => k in data).map((k) => [k, data[k]])),
    set: async (items) => {
      const delta = {};
      for (const [k, v] of Object.entries(items)) { delta[k] = { oldValue: data[k], newValue: v }; data[k] = v; }
      for (const fn of listeners) fn(delta, "session");
    },
  };
}

test("pause store: per tab and per app, kept in storage.session, read back by a new store", async () => {
  const area = sessionArea();
  const reader = createPauseStore({ area, app: "reader" });
  const agent = createPauseStore({ area, app: "explorer" });
  await reader.load(); await agent.load();
  assert.equal(reader.isPaused(5), false);
  await reader.setPaused(5, true);
  assert.equal(reader.isPaused(5), true);
  assert.equal(reader.isPaused(6), false, "other tabs are not paused");
  assert.equal(agent.isPaused(5), false, "pausing the Reader does not pause the Agent");
  assert.deepEqual(area.data[pauseKey("reader")], [5]);
  assert.equal(pauseKey("reader"), "reader_pausedTabs");
  assert.equal(pauseKey("explorer"), "explorer_pausedTabs");
  const reopened = createPauseStore({ area, app: "reader" });
  await reopened.load();
  assert.equal(reopened.isPaused(5), true, "survives closing and reopening the panel");
  await reader.setPaused(5, false);
  assert.equal(reader.isPaused(5), false);
  assert.equal(reader.isPaused(null), false);
});

test("pause store: forget drops a closed tab; changes from elsewhere are followed; junk is ignored", async () => {
  const area = sessionArea({ reader_pausedTabs: [3, "x", -1, 4.5, 8] });
  const a = createPauseStore({ area, app: "reader", changes: area.changes });
  const b = createPauseStore({ area, app: "reader", changes: area.changes });
  await a.load(); await b.load();
  assert.equal(a.isPaused(3), true);
  assert.equal(a.isPaused(8), true);
  const seen = [];
  b.onChanged((set) => seen.push([...set]));
  await a.forget(3);
  assert.equal(b.isPaused(3), false, "another panel follows the change");
  assert.deepEqual(seen.at(-1), [8]);
  await a.setPaused(9, true);
  assert.equal(b.isPaused(9), true);
  assert.equal(await a.setPaused("nope", true), false);
});

/* ---------- button and notice ---------- */

test("pause button: ⏸ with a Pause label when running, ▶ with a Resume label when paused, aria-pressed to match", () => {
  const doc = new FakeDocument();
  const button = doc.createElement("button");
  const asked = [];
  const ui = mountPauseButton({ button, appName: "the Reader", onToggle: (next) => asked.push(next) });
  assert.equal(button.textContent, "⏸");
  assert.equal(button.getAttribute("aria-pressed"), "false");
  assert.equal(button.getAttribute("title"), "Pause: stop the Reader seeing this tab");
  assert.equal(button.getAttribute("aria-label"), "Pause: stop the Reader seeing this tab");
  button.click();
  assert.deepEqual(asked, [true]);
  ui.set(true);
  assert.equal(button.textContent, "▶");
  assert.equal(button.getAttribute("aria-pressed"), "true");
  assert.equal(button.getAttribute("title"), "Resume: let the Reader see this tab");
  button.click();
  assert.deepEqual(asked, [true, false]);
  ui.setEnabled(false);
  button.click();
  assert.deepEqual(asked, [true, false], "disabled without a tab");
});

test("paused notice: one line naming the app, the honest caveat, and Clear chat; hidden when running", () => {
  const doc = new FakeDocument();
  const node = doc.createElement("div");
  let cleared = 0;
  renderPausedNotice({ node, appName: "the Agent", paused: true, onClearChat: () => cleared++ });
  assert.equal(node.hidden, false);
  assert.match(node.textContent, /^⏸ Paused: the Agent can't see this tab\. Earlier messages may still contain page content\.Clear chat$/);
  const clear = findAll(node, (n) => n.tagName === "BUTTON")[0];
  assert.equal(clear.className, "link-button");
  clear.click();
  assert.equal(cleared, 1);
  renderPausedNotice({ node, appName: "the Agent", paused: false });
  assert.equal(node.hidden, true);
  assert.equal(node.children.length, 0);
});

/* ---------- reader ---------- */

test("reader prompt when paused: no page content, no routing hint, and the model is told to say the tab is paused", () => {
  const snapshot = { title: "Secret", url: "https://bank.example", text: "balance 1234", headings: [] };
  const p = buildSystemInstruction({ snapshot, routing: { value: "page" }, paused: true });
  assert.ok(p.includes(PAUSED_CONTEXT));
  assert.ok(!p.includes("balance 1234") && !p.includes("Secret") && !p.includes("bank.example"), "no page data at all");
  assert.ok(!/Routing hint/.test(p));
  assert.ok(buildSystemInstruction({ snapshot, paused: false }).includes("balance 1234"), "unchanged when not paused");
});

test("reader page context when paused: the Paused message and no Refresh button", () => {
  const doc = new FakeDocument();
  const container = doc.createElement("div");
  const args = { container, snapshot: null, message: "Paused", settings: { includeSelection: true, decisionRouting: false }, onToggle() {}, onRefresh() {} };
  renderContextPanel({ ...args, paused: true });
  assert.equal(byClass(container, "context-message")[0].textContent, "Paused");
  assert.equal(findAll(container, (n) => n.tagName === "BUTTON" && n.textContent === "Refresh").length, 0);
  renderContextPanel({ ...args, paused: false });
  assert.equal(findAll(container, (n) => n.tagName === "BUTTON" && n.textContent === "Refresh").length, 1);
});

test("reader: a paused tab is never read, by any path, and a question sends nothing about the page", () => {
  const src = read("reader/sidebar.js");
  const refresh = body(src, "refreshSnapshot");
  assert.ok(refresh.indexOf("isPaused()") >= 0 && refresh.indexOf("isPaused()") < refresh.indexOf("takeSnapshot("), "the pause check comes before any page read");
  // Every read goes through refreshSnapshot: opening, a question, page load, Refresh, and the icon-click message.
  assert.equal((src.match(/takeSnapshot\(/g) || []).length, 2, "one definition and one call, inside refreshSnapshot");
  const turn = body(src, "runTurn");
  assert.match(turn, /const current = paused \? null : \(await refreshSnapshot\(\)\) \?\? snapshot;/);
  assert.match(turn, /const routing = paused \? null : await routeWithDecision/);
  assert.match(turn, /allowedHosts: \(\) => \[paused \? null : hostOfUrl\(current\?\.url\)/, "the page host is not pre-approved while paused");
  assert.match(turn, /buildSystemInstruction\(\{ snapshot: current, routing, paused, canHighlight \}\)/);
});

test("reader: pausing cancels the reply and approvals, drops the page copy and the banner; resuming reads again", () => {
  const src = read("reader/sidebar.js");
  const toggle = body(src, "setPausedTab");
  for (const step of ["pauses.setPaused(tabId, on)", "gate.cancel()", "approval.cancelAll()", "snapshot = null", "refreshSnapshot()"]) assert.ok(toggle.includes(step), step);
  assert.match(src, /createPauseStore\(\{ area: chrome\.storage\.session, app: "reader", changes: chrome\.storage\.onChanged \}\)/);
  assert.match(src, /pauses\.forget\(id\)/, "a closed tab is forgotten");
  assert.match(body(src, "setTab"), /showPause\(\)/);
});

/* ---------- agent ---------- */

test("agent: a paused tab is not scanned, offers no page tools, and refuses page tool calls, manual ones too", () => {
  const src = read("agent/sidebar.js");
  const refresh = body(src, "refreshTools");
  assert.ok(refresh.indexOf("isPaused()") < refresh.indexOf("listFrameTools("), "the pause check comes before the scan");
  assert.match(refresh, /session\.setTools\(\[\]\);\s*session\.setTopHost\(null\);\s*showTools\(\{ tools: \[\], hidden: 0, notice: PAUSED_TOOLS_NOTICE \}\)/);
  assert.match(src, /const PAUSED_TOOLS_NOTICE = "Paused\. Resume to see this page's tools\.";/);
  assert.match(src, /buildToolsWithReport\(\{ pageTools: paused \? \[\] : session\.tools, settings, canReadPage: canReadPage && !paused \}\)/);
  assert.match(src, /if \(isPaused\(\)\) throw new Error\(PAUSED_TOOL_ERROR\);\s*return executeInFrame/, "manual Execute");
  assert.match(body(src, "runTurn"), /if \(isPaused\(\)\) throw new Error\(PAUSED_TOOL_ERROR\);/, "model tool calls");
  const toggle = body(src, "setPausedTab");
  for (const step of ["pauses.setPaused(tabId, on)", "gate.cancel()", "approval.cancelAll()", "refreshTools()"]) assert.ok(toggle.includes(step), step);
});

test("agent badge: ⏸ on a paused tab, which is not scanned, and redrawn when the pause changes", () => {
  assert.equal(PAUSED_BADGE, "⏸");
  const bg = read("agent/background.js");
  const update = body(bg, "updateBadge");
  assert.ok(update.indexOf("pauses.isPaused(tabId)") < update.indexOf("listFrameTools("), "no scan for a paused tab");
  assert.match(update, /setBadgeText\(\{ tabId, text: PAUSED_BADGE \}\)/);
  assert.match(bg, /createPauseStore\(\{ area: chrome\.storage\.session, app: "explorer", changes: chrome\.storage\.onChanged \}\)/);
  assert.match(bg, /pauses\.onChanged\(/);
  assert.match(bg, /chrome\.tabs\.onRemoved\.addListener\(\(tabId\) => pauses\.forget\(tabId\)/);
});

test("no new permissions: storage.session comes with the storage permission both apps already have", () => {
  for (const app of ["reader", "agent"]) {
    const m = JSON.parse(read(`${app}/manifest.json`));
    assert.ok(m.permissions.includes("storage"));
    assert.deepEqual(m.permissions.filter((p) => !["sidePanel", "scripting", "storage", "activeTab"].includes(p)), []);
  }
});
