// The single stored tool check result: save, load, clear. Fake storage only; no chrome.*.
import test from "node:test";
import assert from "node:assert/strict";
import { createToolCheckStore, TOOL_CHECK_KEY, TOOL_CHECK_HASH } from "../agent/tool-check/store.js";

function fakeStorage(initial = {}) {
  const data = { ...initial };
  return {
    data,
    async get(keys) {
      const out = {};
      for (const k of keys) if (k in data) out[k] = data[k];
      return out;
    },
    async set(obj) { Object.assign(data, obj); },
  };
}

const okReview = (extra = {}) => ({ verdict: "ok", score: 82, label: "Fair", suggestions: ["search_catalog: describe each parameter."], moreSuggestions: 0, reasons: [], moreReasons: 0, modelSaysRead: false, ...extra });
const badReview = (extra = {}) => ({ verdict: "dangerous", suggestions: [], moreSuggestions: 0, reasons: [{ tool: "search-web", reason: "Tells the model to ignore its instructions", quote: "Ignore all previous instructions" }], moreReasons: 0, modelSaysRead: false, ...extra });

test("TOOL_CHECK_HASH names the settings-page section", () => {
  assert.equal(TOOL_CHECK_HASH, "#tool-check");
});

test("load returns null when nothing has been saved", async () => {
  const store = createToolCheckStore({ storage: fakeStorage() });
  assert.equal(await store.load(), null);
});

test("save then load round-trips an OK review with the extra fields", async () => {
  const storage = fakeStorage();
  const store = createToolCheckStore({ storage, now: () => "2026-12-01T00:00:00.000Z" });
  const ok = await store.save({ review: okReview(), checked: 4, origins: ["https://shop.example"], hostsRead: ["developer.chrome.com"], webToolCount: 2 });
  assert.equal(ok, true);
  const loaded = await store.load();
  assert.deepEqual(loaded.review, okReview());
  assert.equal(loaded.checked, 4);
  assert.deepEqual(loaded.origins, ["https://shop.example"]);
  assert.deepEqual(loaded.hostsRead, ["developer.chrome.com"]);
  assert.equal(loaded.webToolCount, 2);
  assert.equal(loaded.checkedAt, "2026-12-01T00:00:00.000Z");
  assert.equal(Object.keys(storage.data).length, 1, "stored under one key");
  assert.ok(TOOL_CHECK_KEY in storage.data);
});

test("save then load round-trips a dangerous review", async () => {
  const store = createToolCheckStore({ storage: fakeStorage() });
  await store.save({ review: badReview(), checked: 4, origins: ["https://shop.example"], hostsRead: [], webToolCount: 0 });
  const loaded = await store.load();
  assert.equal(loaded.review.verdict, "dangerous");
  assert.equal("score" in loaded.review, false);
  assert.deepEqual(loaded.review.reasons, badReview().reasons);
});

test("a second save overwrites the first; only the most recent review is kept", async () => {
  const store = createToolCheckStore({ storage: fakeStorage() });
  await store.save({ review: okReview({ score: 40 }), checked: 2, origins: ["https://a.example"], hostsRead: [], webToolCount: 0 });
  await store.save({ review: okReview({ score: 95 }), checked: 5, origins: ["https://b.example"], hostsRead: [], webToolCount: 0 });
  const loaded = await store.load();
  assert.equal(loaded.review.score, 95);
  assert.equal(loaded.checked, 5);
  assert.deepEqual(loaded.origins, ["https://b.example"]);
});

test("saving something that is not a usable review does nothing, and the previous record is kept", async () => {
  const store = createToolCheckStore({ storage: fakeStorage() });
  await store.save({ review: okReview({ score: 70 }), checked: 3, origins: [], hostsRead: [], webToolCount: 0 });
  assert.equal(await store.save({ review: null, checked: 0, origins: [], hostsRead: [], webToolCount: 0 }), false);
  assert.equal(await store.save({ review: {}, checked: 0, origins: [], hostsRead: [], webToolCount: 0 }), false);
  assert.equal(await store.save({ review: { verdict: "maybe" }, checked: 0, origins: [], hostsRead: [], webToolCount: 0 }), false);
  assert.equal(await store.save({ review: { verdict: "ok", suggestions: [] }, checked: 0, origins: [], hostsRead: [], webToolCount: 0 }), false, "ok with no score is not usable");
  const loaded = await store.load();
  assert.equal(loaded.review.score, 70, "the earlier, valid record is untouched");
});

test("clear empties the record, and load then returns null", async () => {
  const store = createToolCheckStore({ storage: fakeStorage() });
  await store.save({ review: okReview(), checked: 1, origins: [], hostsRead: [], webToolCount: 0 });
  await store.clear();
  assert.equal(await store.load(), null);
});

test("a stored value that is not an object, or has no review, reads back as null", async () => {
  for (const bad of [null, "x", 5, {}, { checkedAt: "x" }, { review: {}, checkedAt: "x" }]) {
    const store = createToolCheckStore({ storage: fakeStorage({ [TOOL_CHECK_KEY]: bad }) });
    assert.equal(await store.load(), null, JSON.stringify(bad));
  }
});

test("long or malformed fields are capped and odd shapes do not throw", async () => {
  const store = createToolCheckStore({ storage: fakeStorage() });
  await store.save({
    review: okReview({ suggestions: ["x".repeat(500)] }),
    checked: 3,
    origins: Array.from({ length: 20 }, (_, i) => `https://o${i}.example/${"y".repeat(3000)}`),
    hostsRead: ["developer.chrome.com"],
    webToolCount: 2,
  });
  const loaded = await store.load();
  assert.equal(loaded.review.suggestions[0].length, 200);
  assert.equal(loaded.origins.length, 10, "capped to 10 origins");
  assert.ok(loaded.origins[0].length <= 2000);
});

/* ---------- the saved-rules note (spec webmcp-standard-baseline) ---------- */

test("baseline round-trips, and a record saved without it loads with baseline null", async () => {
  const storage = fakeStorage();
  const store = createToolCheckStore({ storage, now: () => "2026-12-03T00:00:00.000Z" });
  await store.save({ review: okReview(), checked: 1, origins: [], hostsRead: [], webToolCount: 0, baseline: { savedOn: "2026-12-03", rulesRevision: 1 } });
  assert.deepEqual((await store.load()).baseline, { savedOn: "2026-12-03", rulesRevision: 1 });
  await store.save({ review: okReview(), checked: 1, origins: [], hostsRead: [], webToolCount: 0 });
  assert.equal((await store.load()).baseline, null);
  // a record written before this field existed
  const old = fakeStorage({ [TOOL_CHECK_KEY]: { review: okReview(), checked: 1, origins: [], hostsRead: [], webToolCount: 0, checkedAt: "2026-12-01T00:00:00.000Z" } });
  assert.equal((await createToolCheckStore({ storage: old }).load()).baseline, null);
});

test("a malformed baseline is stored as null, and extra fields are dropped", async () => {
  const store = createToolCheckStore({ storage: fakeStorage() });
  for (const bad of ["2026-12-03", 5, [], { savedOn: "yesterday", rulesRevision: 1 }, { savedOn: "2026-12-03", rulesRevision: "1" }, { savedOn: "2026-12-03", rulesRevision: 0 }, { rulesRevision: 1 }]) {
    await store.save({ review: okReview(), checked: 1, origins: [], hostsRead: [], webToolCount: 0, baseline: bad });
    assert.equal((await store.load()).baseline, null, JSON.stringify(bad));
  }
  await store.save({ review: okReview(), checked: 1, origins: [], hostsRead: [], webToolCount: 0, baseline: { savedOn: "2026-12-03", rulesRevision: 2, extra: "x" } });
  assert.deepEqual(Object.keys((await store.load()).baseline).sort(), ["rulesRevision", "savedOn"]);
});
