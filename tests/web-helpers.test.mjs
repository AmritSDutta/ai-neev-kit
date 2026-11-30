import test, { beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { assertPublicHttpUrl } from "../shared/web/url-guard.js";
import {
  normalizeResults, limitResult, truncateText, resolveMaxResults, TRUNCATION_MARKER,
} from "../shared/web/result.js";
import { requestJson, webHttp } from "../shared/web/http.js";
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
  await assert.rejects(requestJson({ provider: "P", url: "https://e.com" }), /^Error: P 503 Unavailable: again$/);
  assert.equal(mock.calls.length, 2);

  for (const status of [400, 401, 404, 500, 502]) {
    mock.calls.length = 0;
    mock.queue.push(reply("no", { status, statusText: "Bad" }));
    await assert.rejects(requestJson({ provider: "P", url: "https://e.com" }), new RegExp(`P ${status} Bad: no`));
    assert.equal(mock.calls.length, 1, `status ${status}`);
  }
});

test("requestJson error text is cut to 300 characters and redacts the key", async () => {
  mock.queue.push(reply(`oops KEY123 ${"x".repeat(500)}`, { status: 400, statusText: "Bad Request" }));
  await assert.rejects(requestJson({ provider: "P", url: "https://e.com", secrets: ["KEY123"] }), (err) => {
    assert.ok(!err.message.includes("KEY123"));
    assert.match(err.message, /^P 400 Bad Request: oops \[redacted\] x+$/);
    assert.equal(err.message.slice("P 400 Bad Request: ".length).length, 300);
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
