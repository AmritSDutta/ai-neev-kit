// The Tool check section on the agent settings page: empty state, full result, Clear with confirmation, refresh.
// Fake DOM, fake store: no chrome.* and no network.
import test from "node:test";
import assert from "node:assert/strict";
import { mountToolCheckSection } from "../agent/tool-check/settings-section.js";
import { createToolCheckStore } from "../agent/tool-check/store.js";
import { OPEN_FULL_LABEL, SEE_FULL_LABEL } from "../agent/tool-check/view.js";
import { FakeDocument, byTag, findAll } from "./dom-fake.mjs";

function fakeStorage(initial = {}) {
  const data = { ...initial };
  return { data, async get(keys) { const out = {}; for (const k of keys) if (k in data) out[k] = data[k]; return out; }, async set(obj) { Object.assign(data, obj); } };
}

const okReview = (extra = {}) => ({ verdict: "ok", score: 82, label: "Fair", suggestions: ["search_catalog: describe each parameter."], moreSuggestions: 0, reasons: [], moreReasons: 0, modelSaysRead: false, ...extra });

function setup({ confirmAnswer = true } = {}) {
  const doc = new FakeDocument();
  const container = doc.createElement("section");
  const store = createToolCheckStore({ storage: fakeStorage(), now: () => "2026-12-01T12:00:00.000Z" });
  const confirmCalls = [];
  const section = mountToolCheckSection({ container, store, confirm: (message) => { confirmCalls.push(message); return confirmAnswer; } });
  return { container, store, section, confirmCalls };
}

test("before any check, the section says so and shows no result", async () => {
  const { container, section } = setup();
  await section.refresh();
  assert.match(container.textContent, /No tool check has been run yet\./);
  assert.equal(byTag(container, "ol").length + byTag(container, "ul").length, 0);
  const clear = findAll(container, (n) => n.tagName === "BUTTON" && n.textContent === "Clear")[0];
  assert.equal(clear.disabled, true);
});

test("a stored review shows in full: origins, tool count, when it ran, the verdict, and every suggestion", async () => {
  const { container, store, section } = setup();
  const many = Array.from({ length: 4 }, (_, i) => `tool_${i}: suggestion ${i}`);
  await store.save({ review: okReview({ suggestions: many }), checked: 6, origins: ["https://shop.example"], hostsRead: ["developer.chrome.com"], webToolCount: 2 });
  await section.refresh();
  assert.match(container.textContent, /Last checked/);
  assert.match(container.textContent, /Checked 6 tools from https:\/\/shop\.example\./);
  assert.match(container.textContent, /Score 82\/100 · Fair/);
  assert.equal(byTag(container, "li").length, 4, "not capped to 2, unlike the side panel's short card");
  assert.ok(!container.textContent.includes("more suggestion"));
  assert.match(container.textContent, /Read the current standard from developer\.chrome\.com only/);
  const clear = findAll(container, (n) => n.tagName === "BUTTON" && n.textContent === "Clear")[0];
  assert.equal(clear.disabled, false);
});

test("a stored dangerous review shows every reason, uncapped", async () => {
  const { container, store, section } = setup();
  const five = Array.from({ length: 5 }, (_, i) => ({ tool: `t${i}`, reason: "bad", quote: "q" }));
  await store.save({ review: { verdict: "dangerous", suggestions: [], moreSuggestions: 0, reasons: five, moreReasons: 0, modelSaysRead: false }, checked: 5, origins: ["https://shop.example"], hostsRead: [], webToolCount: 0 });
  await section.refresh();
  assert.ok(container.textContent.includes("Dangerous"));
  assert.equal(byTag(container, "li").length, 5);
});

test("the embedded card has no Close button; the section's own Clear is the only control", async () => {
  const { container, store, section } = setup();
  await store.save({ review: okReview(), checked: 1, origins: [], hostsRead: [], webToolCount: 0 });
  await section.refresh();
  assert.equal(findAll(container, (n) => n.tagName === "BUTTON" && n.textContent === "Close").length, 0);
});

test("the embedded card has no Open the full analysis link; it is already the full page", async () => {
  const { container, store, section } = setup();
  await store.save({ review: okReview(), checked: 1, origins: [], hostsRead: [], webToolCount: 0 });
  await section.refresh();
  assert.equal(findAll(container, (n) => n.tagName === "BUTTON" && (n.textContent === OPEN_FULL_LABEL || n.textContent === SEE_FULL_LABEL)).length, 0);
});

test("Clear asks for confirmation; declining keeps the result, accepting deletes it", async () => {
  const kept = setup({ confirmAnswer: false });
  await kept.store.save({ review: okReview(), checked: 1, origins: [], hostsRead: [], webToolCount: 0 });
  await kept.section.refresh();
  findAll(kept.container, (n) => n.tagName === "BUTTON" && n.textContent === "Clear")[0].click();
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(kept.confirmCalls.length, 1);
  assert.match(kept.container.textContent, /Score 82\/100/, "declined: the result stays");

  const cleared = setup({ confirmAnswer: true });
  await cleared.store.save({ review: okReview(), checked: 1, origins: [], hostsRead: [], webToolCount: 0 });
  await cleared.section.refresh();
  findAll(cleared.container, (n) => n.tagName === "BUTTON" && n.textContent === "Clear")[0].click();
  await new Promise((r) => setTimeout(r, 0));
  assert.match(cleared.container.textContent, /No tool check has been run yet\./);
  assert.equal(await cleared.store.load(), null);
});

test("Clear does nothing when there is no stored review", async () => {
  const { container, section, confirmCalls } = setup();
  await section.refresh();
  findAll(container, (n) => n.tagName === "BUTTON" && n.textContent === "Clear")[0].click();
  assert.equal(confirmCalls.length, 0, "a disabled button should not even prompt");
});

test("refresh() reflects a change made elsewhere through the same store", async () => {
  const { container, store, section } = setup();
  await section.refresh();
  assert.match(container.textContent, /No tool check has been run yet\./);
  await store.save({ review: okReview(), checked: 3, origins: ["https://a.example"], hostsRead: [], webToolCount: 0 });
  await section.refresh();
  assert.match(container.textContent, /Checked 3 tools from https:\/\/a\.example\./);
});

test("hostile text in the review stays text, and creates no new elements", async () => {
  const { container, store, section } = setup();
  const evil = "<img src=x onerror=alert(1)><script>alert(2)</script>";
  await store.save({ review: okReview({ suggestions: [evil] }), checked: 1, origins: [evil], hostsRead: [], webToolCount: 0 });
  await section.refresh();
  assert.ok(container.textContent.includes(evil));
  const doc = container.ownerDocument;
  for (const tag of ["IMG", "SCRIPT", "IFRAME"]) assert.equal(doc.created.filter((e) => e.tagName === tag).length, 0, tag);
});

test("the settings section shows the saved-rules line only for a review that used them", async () => {
  const { container, store, section } = setup();
  await store.save({ review: okReview(), checked: 1, origins: [], hostsRead: [], webToolCount: 0, baseline: { savedOn: "2026-12-03", rulesRevision: 1 } });
  await section.refresh();
  assert.match(container.textContent, /Also used the saved WebMCP rules from 2026-12-03 \(revision 1\)/);
  await store.save({ review: okReview(), checked: 1, origins: [], hostsRead: [], webToolCount: 0 });
  await section.refresh();
  assert.ok(!/saved WebMCP rules/.test(container.textContent));
});
