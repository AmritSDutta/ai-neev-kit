import test, { beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { assertPublicHttpUrl, normalizeHost } from "../shared/web/url-guard.js";
import {
  normalizeResults, limitResult, truncateText, resolveMaxResults, TRUNCATION_MARKER,
} from "../shared/web/result.js";
import { requestJson, fetchText, webHttp } from "../shared/web/http.js";
import { installFetchMock, reply } from "./web-helpers.mjs";

/* ---- url-guard ---- */

test("url-guard accepts public http and https URLs", () => {
  assert.equal(assertPublicHttpUrl("https://example.com/a?b=1"), "https://example.com/a?b=1");
  assert.equal(assertPublicHttpUrl("http://example.com"), "http://example.com/");
  assert.equal(assertPublicHttpUrl("https://8.8.8.8/x"), "https://8.8.8.8/x");
  assert.equal(assertPublicHttpUrl("https://[2606:4700::1111]/"), "https://[2606:4700::1111]/");
});

test("url-guard rejects other schemes, credentials, and malformed input", () => {
  for (const bad of ["ftp://example.com", "file:///etc/passwd", "javascript:alert(1)", "chrome://settings", "data:text/html,x", "https://user:pw@example.com", "", "nope", undefined]) {
    assert.throws(() => assertPublicHttpUrl(bad), Error, String(bad));
  }
});

test("url-guard rejects loopback and private IP literals", () => {
  const blocked = [
    "http://localhost/", "http://app.localhost/", "http://127.0.0.1/", "http://127.1.2.3:8080/", "http://0.0.0.0/",
    "http://10.0.0.5/", "http://172.16.0.1/", "http://172.31.255.255/", "http://192.168.1.1/", "http://169.254.169.254/latest/meta-data",
    "http://100.64.0.1/", "http://2130706433/", "http://0x7f.0.0.1/",
    "http://[::1]/", "http://[::]/", "http://[fc00::1]/", "http://[fd12:3456::1]/", "http://[fe80::1]/",
    "http://[::ffff:127.0.0.1]/", "http://[::ffff:10.0.0.1]/", "http://[::ffff:c0a8:0101]/",
  ];
  for (const url of blocked) assert.throws(() => assertPublicHttpUrl(url), /not allowed/, url);
  for (const ok of ["http://172.15.0.1/", "http://172.32.0.1/", "http://192.169.0.1/", "http://[::ffff:8.8.8.8]/"]) {
    assert.doesNotThrow(() => assertPublicHttpUrl(ok), ok);
  }
});

/* ---- result ---- */

const item = (i, extra = {}) => ({ title: `t${i}`, url: `https://e.com/${i}`, snippet: `s${i}`, ...extra });

test("normalizeResults defaults to 5 results and never exceeds 10", () => {
  const many = Array.from({ length: 30 }, (_, i) => item(i));
  assert.equal(normalizeResults(many, { provider: "x" }).length, 5);
  assert.equal(normalizeResults(many, { provider: "x", maxResults: 8 }).length, 8);
  assert.equal(normalizeResults(many, { provider: "x", maxResults: 99 }).length, 10);
});

test("resolveMaxResults clamps settings.maxWebResults to 1..10, default 5", () => {
  assert.equal(resolveMaxResults({}), 5);
  assert.equal(resolveMaxResults({ maxWebResults: 0 }), 1);
  assert.equal(resolveMaxResults({ maxWebResults: 7 }), 7);
  assert.equal(resolveMaxResults({ maxWebResults: 50 }), 10);
});

test("normalizeResults caps snippet and content at 2,000 characters with the marker", () => {
  const [r] = normalizeResults([item(1, { snippet: "a".repeat(5000), content: "b".repeat(5000) })], { provider: "x" });
  assert.equal(r.snippet.length, 2000);
  assert.ok(r.snippet.endsWith(TRUNCATION_MARKER));
  assert.equal(r.content.length, 2000);
  assert.ok(r.content.endsWith(TRUNCATION_MARKER));
  assert.equal(TRUNCATION_MARKER, " …[truncated]");
});

test("normalizeResults leaves values at the limit alone and drops entries without a URL", () => {
  const exact = "c".repeat(2000);
  const out = normalizeResults([item(1, { snippet: exact }), { title: "no url", snippet: "x" }, null], { provider: "x" });
  assert.equal(out.length, 1);
  assert.equal(out[0].snippet, exact);
});

test("normalizeResults keeps the whole list within 12,000 characters", () => {
  const big = Array.from({ length: 10 }, (_, i) => item(i, { snippet: "w".repeat(1900), content: "z".repeat(1900) }));
  const out = normalizeResults(big, { provider: "x", maxResults: 10 });
  assert.ok(JSON.stringify(out).length <= 12000);
  assert.ok(out.length >= 1 && out.length < 10);
});

test("limitResult shortens a single oversize string and returns plain data", () => {
  const out = limitResult({ provider: "p", url: "https://e.com", content: "q".repeat(50000) });
  assert.ok(JSON.stringify(out).length <= 12000);
  assert.ok(out.content.endsWith(TRUNCATION_MARKER));
  assert.equal(out.provider, "p");
  assert.equal(truncateText("short"), "short");
});

/* ---- http ---- */

let mock;
beforeEach(() => { mock = installFetchMock(); });
afterEach(() => mock.restore());

test("requestJson retries once on 429 and on 503 only", async () => {
  mock.queue.push(reply("x", { status: 429, statusText: "Too Many" }), reply({ ok: 1 }));
  assert.deepEqual(await requestJson({ provider: "P", url: "https://e.com" }), { ok: 1 });
  assert.equal(mock.calls.length, 2);

  mock.calls.length = 0;
  mock.queue.push(reply("down", { status: 503, statusText: "Unavailable" }), reply("again", { status: 503, statusText: "Unavailable" }));
  await assert.rejects(requestJson({ provider: "P", url: "https://e.com" }), /^Error: P is busy or unavailable right now \(HTTP 503\)\. again\.$/);
  assert.equal(mock.calls.length, 2);

  for (const status of [400, 401, 404, 500, 502]) {
    mock.calls.length = 0;
    mock.queue.push(reply("no", { status, statusText: "Bad" }));
    await assert.rejects(requestJson({ provider: "P", url: "https://e.com" }), new RegExp(`^Error: P [A-Za-z ]+ \\(HTTP ${status}\\)\\. no\\.`));
    assert.equal(mock.calls.length, 1, `status ${status}`);
  }
});

test("requestJson error text cuts the reason at about 200 characters and redacts the key", async () => {
  mock.queue.push(reply(`oops KEY123 ${"x".repeat(500)}`, { status: 400, statusText: "Bad Request" }));
  await assert.rejects(requestJson({ provider: "P", url: "https://e.com", secrets: ["KEY123"] }), (err) => {
    assert.ok(!err.message.includes("KEY123"));
    assert.match(err.message, /^P rejected the request \(HTTP 400\)\. oops \[redacted\] x+…$/);
    assert.ok(err.message.length <= "P rejected the request (HTTP 400). ".length + 201);
    assert.equal(err.status, 400);
    assert.ok(err.body.startsWith("oops [redacted] "), "the redacted body is kept for callers");
    return true;
  });
});

test("requestJson redacts a key echoed in a successful body", async () => {
  mock.queue.push(reply({ echo: "key is KEY123" }));
  const data = await requestJson({ provider: "P", url: "https://e.com", secrets: ["KEY123"] });
  assert.equal(data.echo, "key is [redacted]");
});

test("requestJson aborts on timeout and does not follow redirects", async () => {
  mock.queue.push((url, init) => new Promise((_, reject) => {
    init.signal.addEventListener("abort", () => reject(Object.assign(new Error("aborted"), { name: "AbortError" })));
  }));
  await assert.rejects(requestJson({ provider: "P", url: "https://e.com", timeoutMs: 20 }), /^Error: P request timed out after 0.02 s\.$/);
  assert.equal(mock.calls[0].init.redirect, "error");
  assert.equal(webHttp.timeoutMs, 30000);
});

test("requestJson sets Content-Type only when it sends a body and rejects non-JSON", async () => {
  mock.queue.push(reply({}), reply("<html>"));
  await requestJson({ provider: "P", url: "https://e.com", method: "POST", body: { a: 1 } });
  assert.equal(mock.calls[0].init.headers["Content-Type"], "application/json");
  await assert.rejects(requestJson({ provider: "P", url: "https://e.com" }), /not valid JSON/);
  assert.equal("Content-Type" in mock.calls[1].init.headers, false);
});

/* ---------- B1: the timeout covers the response body ---------- */

const abortError = () => Object.assign(new Error("aborted"), { name: "AbortError" });

/** A response with headers but a body that never arrives. `honorsAbort` makes text() reject when the request is aborted. */
const stalledBody = (init, { honorsAbort = true } = {}) => ({
  ok: true, status: 200, statusText: "OK",
  text: () => new Promise((_, reject) => { if (honorsAbort) init.signal.addEventListener("abort", () => reject(abortError())); }),
});

test("B1: requestJson fails with the timeout error when the body stalls, whether or not the body honors abort", async () => {
  for (const honorsAbort of [true, false]) {
    mock.queue.push((url, init) => stalledBody(init, { honorsAbort }));
    const started = Date.now();
    await assert.rejects(requestJson({ provider: "P", url: "https://e.com", timeoutMs: 50 }), /^Error: P request timed out after 0\.05 s\.$/, `honorsAbort=${honorsAbort}`);
    assert.ok(Date.now() - started < 1000);
  }
});

test("B1: the abort signal is fired when the body stalls", async () => {
  let signal;
  mock.queue.push((url, init) => { signal = init.signal; return stalledBody(init, { honorsAbort: false }); });
  await assert.rejects(requestJson({ provider: "P", url: "https://e.com", timeoutMs: 30 }), /timed out/);
  assert.equal(signal.aborted, true);
});

test("B1: a 429 followed by a stalled body times out on the second attempt, and no third attempt is made", async () => {
  mock.queue.push(reply("slow", { status: 429, statusText: "Too Many" }), (url, init) => stalledBody(init, { honorsAbort: false }));
  await assert.rejects(requestJson({ provider: "P", url: "https://e.com", timeoutMs: 40 }), /timed out/);
  assert.equal(mock.calls.length, 2);
});

test("B1: a stalled error body (a 500 whose text never arrives) also times out", async () => {
  mock.queue.push(() => ({ ok: false, status: 500, statusText: "Server", text: () => new Promise(() => {}) }));
  await assert.rejects(requestJson({ provider: "P", url: "https://e.com", timeoutMs: 40 }), /timed out/);
});

test("B1: the timer is cleared after a normal response, and a body that fails to read still becomes an error", async () => {
  const realClear = globalThis.clearTimeout;
  const cleared = [];
  globalThis.clearTimeout = (t) => { cleared.push(t); return realClear(t); };
  try {
    mock.queue.push(reply({ ok: 1 }));
    await requestJson({ provider: "P", url: "https://e.com", timeoutMs: 5000 });
  } finally {
    globalThis.clearTimeout = realClear;
  }
  assert.ok(cleared.length >= 1);
  mock.queue.push(() => ({ ok: true, status: 200, statusText: "OK", text: async () => { throw new Error("socket reset"); } }));
  await assert.rejects(requestJson({ provider: "P", url: "https://e.com" }), /not valid JSON/);
});

test("B1: fetchText returns the whole response and rejects with AbortError on a stall", async () => {
  mock.queue.push(reply({ a: 1 }, { status: 404, statusText: "Not Found" }));
  assert.deepEqual(await fetchText("https://e.com", {}, 1000), { ok: false, status: 404, statusText: "Not Found", text: '{"a":1}' });
  mock.queue.push((url, init) => stalledBody(init, { honorsAbort: false }));
  await assert.rejects(fetchText("https://e.com", {}, 30), (err) => err.name === "AbortError");
});

test("B2: a cancel signal stops requestJson and fetchText with cancelled: true", async () => {
  const controller = new AbortController();
  mock.queue.push(() => new Promise(() => {}));
  const pending = requestJson({ provider: "P", url: "https://e.com", signal: controller.signal, timeoutMs: 30000 });
  setTimeout(() => controller.abort(), 10);
  await assert.rejects(pending, (err) => err.cancelled === true && !/timed out/.test(err.message));
  const done = new AbortController();
  done.abort();
  await assert.rejects(fetchText("https://e.com", {}, 1000, done.signal), (err) => err.cancelled === true);
  assert.equal(mock.calls.length, 1);
});
