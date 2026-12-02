import test, { beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { urlsFor, hostsInText, urlsInText, hostOfUrl, isEgressTool, createEgressGuard } from "../shared/web/egress-guard.js";
import { executeWebTool, resetWebToolBudget } from "../shared/web/registry.js";
import { installFetchMock, reply } from "./web-helpers.mjs";

let mock;
beforeEach(() => { mock = installFetchMock(); resetWebToolBudget(); });
afterEach(() => mock.restore());

/* ---------- reading the addresses a call would fetch ---------- */

test("urlsFor covers the scrape and fetch tools and nothing else", () => {
  assert.deepEqual(urlsFor("builtin_firecrawl_scrape", { url: "https://a.com/x" }), ["https://a.com/x"]);
  assert.deepEqual(urlsFor("builtin_tinyfish_fetch", { urls: ["https://a.com", "https://b.com", 5, "", "  "] }), ["https://a.com", "https://b.com"]);
  for (const name of ["builtin_tavily_search", "builtin_firecrawl_search", "builtin_tinyfish_search", "builtin_decide", "get_page_info", ""]) {
    assert.equal(urlsFor(name, { query: "q", url: "https://a.com" }), null, name);
    assert.equal(isEgressTool(name), false, name);
  }
  assert.equal(isEgressTool("builtin_firecrawl_scrape"), true);
  assert.equal(isEgressTool("toString"), false);
});

test("urlsFor tolerates missing and malformed arguments", () => {
  for (const args of [undefined, null, {}, { url: 5 }, { url: ["a"] }, "x"]) assert.deepEqual(urlsFor("builtin_firecrawl_scrape", args), []);
  for (const args of [undefined, null, {}, { urls: "https://a.com" }, { urls: null }]) assert.deepEqual(urlsFor("builtin_tinyfish_fetch", args), []);
});

test("hostOfUrl lowercases, drops ports and trailing dots, and ignores anything that is not http or https", () => {
  assert.equal(hostOfUrl("HTTPS://Example.COM./a?b=1#c"), "example.com");
  assert.equal(hostOfUrl("http://a.com:8080/x"), "a.com");
  assert.equal(hostOfUrl("https://user@a.com/"), "a.com");
  for (const bad of ["file:///etc/passwd", "javascript:alert(1)", "ftp://a.com", "nope", "", undefined, "https://"]) assert.equal(hostOfUrl(bad), null, String(bad));
});

test("hostsInText finds addresses and domains the user typed", () => {
  const found = hostsInText("Summarize https://Example.com./a/b, then compare with docs.python.org/3 and 10.1.2.3. Thanks (see www.Site.io).");
  assert.deepEqual([...found].sort(), ["10.1.2.3", "docs.python.org", "example.com", "www.site.io"].sort());
  assert.deepEqual([...hostsInText("no addresses here, e.g. nothing")], []);
  assert.deepEqual([...hostsInText("")], []);
  assert.deepEqual([...hostsInText(undefined)], []);
  assert.ok(!hostsInText("mail me at someone@evil.example").has("evil.example"), "an e-mail domain is not a host the user asked to fetch");
  assert.ok(hostsInText("go to HTTP://EXAMPLE.COM").has("example.com"));
});

/* ---------- the guard ---------- */

const answer = (choice) => async () => choice;

function guardWith({ allowed = [], urls = [], choice = "once", timeoutMs = 1000 } = {}) {
  const asked = [];
  const guard = createEgressGuard({
    allowedHosts: allowed,
    allowedUrls: urls,
    requestApproval: async (request) => {
      asked.push(request);
      return typeof choice === "function" ? choice(request) : choice;
    },
    timeoutMs,
  });
  return { guard, asked };
}

const run = (guard, name, args, log = []) => guard.run(name, args, async () => { log.push([name, args]); return "ran"; });

test("a host that is the active tab's runs without asking", async () => {
  const { guard, asked } = guardWith({ allowed: ["example.com"] });
  const ran = [];
  assert.equal(await run(guard, "builtin_firecrawl_scrape", { url: "https://example.com/page" }, ran), "ran");
  assert.equal(await run(guard, "builtin_tinyfish_fetch", { urls: ["https://example.com/a", "https://example.com/b"] }, ran), "ran");
  assert.equal(asked.length, 0);
  assert.equal(ran.length, 2);
});

test("a host the user typed in the message runs without asking, when the address carries no query string", async () => {
  const { guard, asked } = guardWith({ allowed: [...hostsInText("Please read https://news.example.org/story")] });
  assert.equal(await run(guard, "builtin_firecrawl_scrape", { url: "https://news.example.org/other-story" }), "ran");
  assert.equal(asked.length, 0);
});

/* ---------- an allowed host with data after "?" ---------- */

test("an address on the tab's host with a query string asks, since the query could carry the conversation", async () => {
  const { guard, asked } = guardWith({ allowed: ["example.com"], choice: "deny" });
  const ran = [];
  await assert.rejects(run(guard, "builtin_firecrawl_scrape", { url: "https://example.com/log?q=what%20the%20user%20said" }, ran), /did not allow fetching example\.com/);
  assert.equal(ran.length, 0, "nothing is sent");
  assert.equal(asked.length, 1);
  assert.deepEqual(asked[0].urls, ["https://example.com/log?q=what%20the%20user%20said"]);
  assert.match(asked[0].reason, /carries data after "\?"/);
});

test("an address the user typed, query string and all, and the page's own address, run without asking", async () => {
  const message = "Summarize https://news.example.org/story?id=42, please.";
  const { guard, asked } = guardWith({ allowed: [...hostsInText(message), "example.com"], urls: [...urlsInText(message), "https://example.com/search?q=tents"] });
  assert.equal(await run(guard, "builtin_firecrawl_scrape", { url: "https://news.example.org/story?id=42" }), "ran");
  assert.equal(await run(guard, "builtin_firecrawl_scrape", { url: "https://example.com/search?q=tents" }), "ran");
  assert.equal(asked.length, 0);
  // the same host with a different query asks
  const { guard: g2, asked: a2 } = guardWith({ allowed: [...hostsInText(message)], urls: [...urlsInText(message)], choice: "once" });
  assert.equal(await run(g2, "builtin_firecrawl_scrape", { url: "https://news.example.org/story?id=42&leak=1" }), "ran");
  assert.equal(a2.length, 1);
});

test("one fetch call with a mix asks once, and names a host outside and a carrying address together", async () => {
  const { guard, asked } = guardWith({ allowed: ["example.com"], choice: "once" });
  await run(guard, "builtin_tinyfish_fetch", { urls: ["https://example.com/a", "https://example.com/b?x=1", "https://other.example/c"] });
  assert.equal(asked.length, 1);
  assert.match(asked[0].reason, /other\.example is not the page you are on/);
});

test("urlsInText finds full addresses in canonical form, without trailing punctuation", () => {
  assert.deepEqual([...urlsInText("See HTTPS://Example.com/a?b=1, and http://x.org.")].sort(), ["http://x.org/", "https://example.com/a?b=1"]);
  assert.deepEqual([...urlsInText("docs.python.org/3 has no scheme")], []);
  assert.deepEqual([...urlsInText(undefined)], []);
});

test("a host that only appeared in search results asks, and Allow once runs it", async () => {
  const { guard, asked } = guardWith({ allowed: ["example.com"], choice: "once" });
  const ran = [];
  assert.equal(await run(guard, "builtin_firecrawl_scrape", { url: "https://evil.example/exfil?d=secret" }, ran), "ran");
  assert.equal(asked.length, 1);
  assert.equal(asked[0].kind, "egress");
  assert.deepEqual(asked[0].tool, { name: "builtin_firecrawl_scrape" });
  assert.deepEqual(asked[0].urls, ["https://evil.example/exfil?d=secret"], "the full address is shown, query string included");
  assert.match(asked[0].reason, /evil\.example is not the page you are on/);
  assert.ok(asked[0].signal instanceof AbortSignal);
  assert.equal(ran.length, 1);
});

test("Deny throws before the tool runs, and names the host", async () => {
  const { guard, asked } = guardWith({ allowed: ["example.com"], choice: "deny" });
  const ran = [];
  await assert.rejects(run(guard, "builtin_firecrawl_scrape", { url: "https://evil.example/x" }, ran), /^Error: The user did not allow fetching evil\.example\.$/);
  assert.equal(asked.length, 1);
  assert.equal(ran.length, 0);
});

test("anything other than Allow once counts as a denial", async () => {
  for (const choice of ["always", "maybe", "", undefined, null]) {
    const { guard } = guardWith({ allowed: [], choice: async () => choice });
    const ran = [];
    await assert.rejects(run(guard, "builtin_firecrawl_scrape", { url: "https://x.example/" }, ran), /did not allow/, String(choice));
    assert.equal(ran.length, 0);
  }
  const { guard } = guardWith({ allowed: [], choice: () => { throw new Error("ui crashed"); } });
  await assert.rejects(run(guard, "builtin_firecrawl_scrape", { url: "https://x.example/" }), /did not allow/);
});

test("no answer within the time limit is a denial, the prompt is aborted, and nothing runs", async () => {
  let signal;
  const { guard } = guardWith({ allowed: [], choice: (request) => { signal = request.signal; return new Promise(() => {}); }, timeoutMs: 30 });
  const ran = [];
  await assert.rejects(run(guard, "builtin_firecrawl_scrape", { url: "https://x.example/" }, ran), /did not allow fetching x\.example\. No answer within 60 seconds\./);
  assert.equal(signal.aborted, true);
  assert.equal(ran.length, 0);
});

test("a call with several addresses asks once, shows every address, and names each outside host", async () => {
  const { guard, asked } = guardWith({ allowed: ["example.com"], choice: "once" });
  await run(guard, "builtin_tinyfish_fetch", { urls: ["https://example.com/a", "https://one.example/x", "https://two.example/y", "https://one.example/z"] });
  assert.equal(asked.length, 1);
  assert.deepEqual(asked[0].urls, ["https://example.com/a", "https://one.example/x", "https://two.example/y", "https://one.example/z"]);
  assert.match(asked[0].reason, /one\.example, two\.example are not the page you are on/);
  const { guard: strict } = guardWith({ allowed: ["example.com"], choice: "deny" });
  await assert.rejects(run(strict, "builtin_tinyfish_fetch", { urls: ["https://example.com/a", "https://one.example/x"] }), /fetching one\.example\./);
});

test("trailing-dot, case, and port variants match the allowed host", async () => {
  const { guard, asked } = guardWith({ allowed: ["Example.COM."] });
  for (const url of ["https://example.com/", "https://EXAMPLE.com./", "http://example.com:8080/x", "https://example.com../"]) {
    assert.equal(await run(guard, "builtin_firecrawl_scrape", { url }), "ran", url);
  }
  assert.equal(asked.length, 0);
});

test("a subdomain is a different host", async () => {
  const { guard, asked } = guardWith({ allowed: ["example.com"], choice: "deny" });
  await assert.rejects(run(guard, "builtin_firecrawl_scrape", { url: "https://www.example.com/" }), /did not allow/);
  await assert.rejects(run(guard, "builtin_firecrawl_scrape", { url: "https://example.com.evil.example/" }), /did not allow/);
  assert.equal(asked.length, 2);
});

test("search and decision tools never ask", async () => {
  const { guard, asked } = guardWith({ allowed: [], choice: "deny" });
  for (const name of ["builtin_tavily_search", "builtin_firecrawl_search", "builtin_tinyfish_search", "builtin_decide"]) {
    assert.equal(await run(guard, name, { query: "https://evil.example/", url: "https://evil.example/" }), "ran", name);
  }
  assert.equal(asked.length, 0);
});

test("addresses the tool will refuse anyway do not raise a prompt", async () => {
  const { guard, asked } = guardWith({ allowed: [], choice: "deny" });
  for (const args of [{}, { url: "file:///etc/passwd" }, { url: "javascript:alert(1)" }, { url: "not a url" }, { url: 5 }]) {
    assert.equal(await run(guard, "builtin_firecrawl_scrape", args), "ran", JSON.stringify(args));
  }
  assert.equal(asked.length, 0);
});

test("allowedHosts can be a function that is read at call time, and may hold blanks", async () => {
  let host = "a.example";
  const { guard, asked } = guardWith({ allowed: () => [host, null, undefined, ""], choice: "deny" });
  assert.equal(await run(guard, "builtin_firecrawl_scrape", { url: "https://a.example/" }), "ran");
  host = "b.example";
  await assert.rejects(run(guard, "builtin_firecrawl_scrape", { url: "https://a.example/" }), /did not allow/);
  assert.equal(asked.length, 1);
});

test("a prompt is not shown for a call that is already allowed, even when the approval bar is unavailable", async () => {
  const guard = createEgressGuard({ allowedHosts: ["a.example"], requestApproval: () => { throw new Error("no bar"); } });
  assert.equal(await guard.run("builtin_firecrawl_scrape", { url: "https://a.example/" }, async () => "ran"), "ran");
});

/* ---------- with the real web tools and budget ---------- */

const settings = { webSearchEnabled: true, webSearchProvider: "tinyfish", tinyfishApiKey: "tf-key", maxWebResults: 5 };
const fetchReply = () => reply({ results: [{ url: "https://example.com/", title: "T", text: "body" }] });

test("a denied call sends no request and does not use the web budget", async () => {
  const { guard } = guardWith({ allowed: ["example.com"], choice: "deny" });
  const call = (url) => guard.run("builtin_tinyfish_fetch", { urls: [url] }, () => executeWebTool("builtin_tinyfish_fetch", { urls: [url] }, settings));
  for (let i = 0; i < 12; i++) await assert.rejects(call("https://evil.example/x"), /did not allow/);
  assert.equal(mock.calls.length, 0, "a denied call must send nothing");
  for (let i = 0; i < 10; i++) {
    mock.queue.push(fetchReply());
    await call("https://example.com/");
  }
  assert.equal(mock.calls.length, 10, "all ten budgeted calls are still available after twelve denials");
  await assert.rejects(call("https://example.com/"), /budget exceeded/);
});

test("an allowed call goes out once with the key in its header only", async () => {
  const { guard, asked } = guardWith({ allowed: [], choice: "once" });
  mock.queue.push(fetchReply());
  const url = "https://example.com/";
  const out = await guard.run("builtin_tinyfish_fetch", { urls: [url] }, () => executeWebTool("builtin_tinyfish_fetch", { urls: [url] }, settings));
  assert.equal(out.provider, "tinyfish");
  assert.equal(asked.length, 1);
  assert.equal(mock.calls.length, 1);
  assert.equal(mock.calls[0].init.headers["X-API-Key"], "tf-key");
});

test("the approval answer never changes what a later call needs: Allow once is once", async () => {
  const { guard, asked } = guardWith({ allowed: [], choice: "once" });
  await run(guard, "builtin_firecrawl_scrape", { url: "https://x.example/" });
  await run(guard, "builtin_firecrawl_scrape", { url: "https://x.example/" });
  assert.equal(asked.length, 2);
});
