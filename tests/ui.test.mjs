import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { createVault } from "../shared/data/crypto.js";
import { createSettingsStore, THEMES, SENSITIVE_KEYS, SHARED_DEFAULTS } from "../shared/data/settings.js";
import { WEB_INTEGRATIONS } from "../shared/web/registry.js";
import { applyTheme, mountThemePicker, mountThemeSelector, THEMES as UI_THEMES } from "../shared/ui/theme.js";
import { mountChat } from "../shared/ui/chat.js";
import { mountSettings } from "../shared/ui/settings.js";
import { createApprovalBar } from "../shared/ui/approval.js";
import { FakeDocument, byClass, byTag, findAll, controlFor, isVisible } from "./dom-fake.mjs";

/* ---------- source rules (C4, C5) ---------- */

test("UI sources never use innerHTML, inline styles, or eval", () => {
  const dir = new URL("../shared/ui/", import.meta.url);
  const files = readdirSync(dir).filter((f) => f.endsWith(".js"));
  assert.deepEqual(files.sort(), ["access-banner.js", "approval.js", "chat.js", "dom.js", "markdown.js", "options-tab.js", "page-banner.js", "pause.js", "settings.js", "theme.js", "turn.js", "version.js"]);
  for (const f of files) {
    const text = readFileSync(new URL(f, dir), "utf8");
    for (const banned of [/innerHTML/, /outerHTML/, /insertAdjacentHTML/, /document\.write/, /\.style\b/, /setAttribute\(\s*["']style["']/, /\beval\(/, /new Function/, /\bchrome\s*[.\[]/]) {
      assert.ok(!banned.test(text), `${f} matches ${banned}`);
    }
  }
});

test("stylesheets load nothing remote and define all six themes", () => {
  const dir = new URL("../shared/ui/", import.meta.url);
  const css = readdirSync(dir).filter((f) => f.endsWith(".css"));
  assert.deepEqual(css.sort(), ["approval.css", "chat.css", "settings.css", "theme.css"]);
  for (const f of css) {
    const text = readFileSync(new URL(f, dir), "utf8");
    assert.ok(!/@import/.test(text), `${f} imports`);
    assert.ok(!/url\(/.test(text), `${f} uses url()`);
    assert.ok(!/https?:\/\//.test(text), `${f} has a remote reference`);
  }
  const theme = readFileSync(new URL("theme.css", dir), "utf8");
  for (const t of THEMES) assert.ok(theme.includes(`[data-theme="${t.id}"]`), t.id);
});

/* ---------- theme ---------- */

test("applyTheme sets data-theme on html and body and falls back for unknown ids", () => {
  const doc = new FakeDocument();
  assert.equal(applyTheme(doc, "ember"), "ember");
  assert.equal(doc.documentElement.getAttribute("data-theme"), "ember");
  assert.equal(doc.body.getAttribute("data-theme"), "ember");
  assert.equal(applyTheme(doc, "nope"), "kiro");
  assert.equal(doc.body.getAttribute("data-theme"), "kiro");
  const child = doc.createElement("div");
  assert.equal(applyTheme(child, "kiro"), "kiro");
  assert.equal(doc.documentElement.getAttribute("data-theme"), "kiro");
  assert.equal(UI_THEMES, THEMES);
  assert.equal(THEMES.length, 6);
});

test("mountThemePicker lists the themes, selects the value, and reports changes", () => {
  const doc = new FakeDocument();
  const select = doc.createElement("select");
  const seen = [];
  const picker = mountThemePicker(select, { value: "forest", onChange: (v) => seen.push(v) });
  assert.deepEqual(byTag(select, "option").map((o) => o.value), THEMES.map((t) => t.id));
  assert.deepEqual(byTag(select, "option").map((o) => o.textContent), THEMES.map((t) => t.label));
  assert.equal(select.value, "forest");
  select.value = "paper";
  select.fire("change");
  assert.deepEqual(seen, ["paper"]);
  picker.setValue("bogus");
  assert.equal(select.value, "kiro");
  picker.destroy();
  select.fire("change");
  assert.equal(seen.length, 1);
});

/* ---------- side panel theme selector ---------- */

function selectorSetup({ value = "forest", save, onSaveError } = {}) {
  const doc = new FakeDocument();
  const select = doc.createElement("select");
  const saved = [];
  const errors = [];
  const selector = mountThemeSelector({
    select, document: doc, value,
    save: save ?? (async (id) => { saved.push(id); }),
    onSaveError: onSaveError ?? ((err) => errors.push(err.message)),
  });
  const choose = async (id) => { select.value = id; select.fire("change"); await new Promise((r) => setTimeout(r, 0)); };
  return { doc, select, selector, saved, errors, choose };
}

test("theme selector: it lists the six themes and shows the saved one, applied to the page", () => {
  const { doc, select } = selectorSetup({ value: "forest" });
  assert.deepEqual(byTag(select, "option").map((o) => o.value), THEMES.map((t) => t.id));
  assert.equal(select.value, "forest");
  assert.equal(doc.documentElement.getAttribute("data-theme"), "forest");
  assert.equal(doc.body.getAttribute("data-theme"), "forest");
});

test("theme selector: a saved theme that is not one of the six shows kiro", () => {
  for (const bad of ["nope", "", null, 5]) {
    const { doc, select } = selectorSetup({ value: bad });
    assert.equal(select.value, "kiro", String(bad));
    assert.equal(doc.documentElement.getAttribute("data-theme"), "kiro");
  }
});

test("theme selector: a missing saved theme shows kiro too", () => {
  const doc = new FakeDocument();
  const select = doc.createElement("select");
  mountThemeSelector({ select, document: doc, value: undefined, save: async () => {} });
  assert.equal(select.value, "kiro");
  assert.equal(doc.body.getAttribute("data-theme"), "kiro");
});

test("theme selector: a choice applies at once and is saved in the theme setting", async () => {
  let release;
  const slow = new Promise((resolve) => { release = resolve; });
  const saved = [];
  const { doc, select } = selectorSetup({ value: "aurora", save: async (id) => { saved.push(id); await slow; } });
  select.value = "ember";
  select.fire("change");
  assert.equal(doc.documentElement.getAttribute("data-theme"), "ember", "applied before the save finishes");
  assert.equal(doc.body.getAttribute("data-theme"), "ember");
  assert.deepEqual(saved, ["ember"]);
  release();
});

test("theme selector: if saving fails, the page and the selector go back to the last saved theme and the error is reported", async () => {
  const { doc, select, choose, errors } = selectorSetup({ value: "midnight", save: async () => { throw new Error("storage is full"); } });
  await choose("paper");
  assert.equal(select.value, "midnight");
  assert.equal(doc.documentElement.getAttribute("data-theme"), "midnight");
  assert.deepEqual(errors, ["storage is full"]);
});

test("theme selector: after a failed save, the next successful choice is remembered as saved", async () => {
  let fail = true;
  const { doc, select, choose, errors } = selectorSetup({ value: "aurora", save: async () => { if (fail) throw new Error("no"); } });
  await choose("ember");
  assert.equal(select.value, "aurora");
  fail = false;
  await choose("kiro");
  assert.equal(doc.documentElement.getAttribute("data-theme"), "kiro");
  fail = true;
  await choose("paper");
  assert.equal(select.value, "kiro", "falls back to the last theme that was really saved");
  assert.equal(errors.length, 2);
});

test("theme selector: a theme changed elsewhere (the options page) updates the selector and the page", () => {
  const { doc, select, selector } = selectorSetup({ value: "aurora" });
  selector.sync("ember");
  assert.equal(select.value, "ember");
  assert.equal(doc.documentElement.getAttribute("data-theme"), "ember");
  selector.sync("not-a-theme");
  assert.equal(select.value, "kiro");
  assert.equal(doc.documentElement.getAttribute("data-theme"), "kiro");
});

test("theme selector: a failed save after a sync falls back to the synced theme", async () => {
  const { select, selector, errors } = selectorSetup({ value: "aurora", save: async () => { throw new Error("no"); } });
  selector.sync("forest");
  select.value = "kiro";
  select.fire("change");
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(select.value, "forest");
  assert.equal(errors.length, 1);
});

test("theme selector: destroy stops it reacting, and no error handler is required", async () => {
  const { doc, select, selector, saved } = selectorSetup({ value: "aurora" });
  selector.destroy();
  select.value = "kiro";
  select.fire("change");
  assert.deepEqual(saved, []);
  assert.equal(doc.documentElement.getAttribute("data-theme"), "aurora");
  const bare = new FakeDocument();
  const s2 = bare.createElement("select");
  mountThemeSelector({ select: s2, document: bare, value: "aurora", save: async () => { throw new Error("x"); } });
  s2.value = "kiro";
  assert.doesNotThrow(() => s2.fire("change"));
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(s2.value, "aurora");
});

/* ---------- chat ---------- */

function chatSetup(options = {}) {
  const doc = new FakeDocument();
  const container = doc.createElement("div");
  const sent = [];
  const traces = [];
  let cleared = 0;
  const chat = mountChat({
    container, emptyState: "Ask something.",
    onSend: async (text) => { sent.push(text); },
    onClear: () => { cleared++; },
    onTrace: (e) => traces.push(e),
    ...options,
  });
  const q = {
    log: byClass(container, "chat-log")[0],
    input: byTag(container, "textarea")[0],
    form: byTag(container, "form")[0],
    buttons: byTag(container, "button"),
    thinking: byClass(container, "chat-thinking")[0],
  };
  return { doc, container, chat, sent, traces, q, cleared: () => cleared };
}

test("chat renders the empty state and removes it on the first message", () => {
  const { chat, q } = chatSetup();
  assert.equal(byClass(q.log, "chat-empty")[0].textContent, "Ask something.");
  chat.appendUser("hi");
  assert.equal(byClass(q.log, "chat-empty").length, 0);
  assert.equal(byClass(q.log, "msg-user")[0].textContent, "hi");
});

const n = (x) => x.toLocaleString();
const footerOf = (q, i = 0) => byClass(q.log, "msg-footer")[i];

test("the attribution footer shows provider, model pill, locale token summary, and a cached pill above zero", () => {
  const { chat, q } = chatSetup();
  chat.appendAssistant("Hello", { promptTokens: 12000, completionTokens: 345, totalTokens: 12345, cachedTokens: 8000 }, { provider: "gemini", model: "gemini-3.8-flash" });
  const footer = footerOf(q);
  assert.equal(byClass(footer, "provider-chip")[0].textContent, "✨");
  assert.equal(byClass(footer, "model-pill")[0].textContent, "gemini-3.8-f…");
  assert.equal(byClass(footer, "model-pill")[0].getAttribute("title"), "Gemini · gemini-3.8-flash");
  assert.equal(byClass(footer, "token-summary")[0].textContent, `${n(12345)} tokens (${n(12000)} in / ${n(345)} out)`);
  assert.equal(byClass(footer, "cached-pill")[0].textContent, `♻️ ${n(8000)} cached`);
  assert.equal(byClass(q.log, "token-badge").length, 0, "the old badge is gone");
});

test("the provider is an icon only, with its full name on hover: Gemini, OpenAI, OpenAI-compatible, and the robot fallback", () => {
  const { chat, q } = chatSetup();
  for (const [id, icon, name] of [["gemini", "✨", "Gemini"], ["openai", "⚡", "OpenAI"], ["custom", "🤖", "OpenAI-compatible"], ["mystery", "🤖", "mystery"], [undefined, "🤖", "Model"]]) {
    chat.appendAssistant("x", undefined, { provider: id, model: "m" });
    const chip = byClass(q.log, "provider-chip").at(-1);
    assert.equal(chip.textContent, icon, "only the icon is shown");
    assert.equal(chip.getAttribute("title"), `${name} · m`);
    assert.equal(chip.getAttribute("aria-label"), name);
  }
});

test("the model is cut to 12 characters, and provider and model are in full on hover", () => {
  const { chat, q } = chatSetup();
  chat.appendAssistant("x", { totalTokens: 1 }, { provider: "custom", model: "meta-llama/Llama-3.3-70B-Instruct" });
  const chip = byClass(q.log, "provider-chip")[0];
  const pill = byClass(q.log, "model-pill")[0];
  assert.equal(chip.textContent, "🤖");
  assert.equal(pill.textContent, "meta-llama/L…");
  assert.equal(chip.getAttribute("title"), "OpenAI-compatible · meta-llama/Llama-3.3-70B-Instruct");
  assert.equal(pill.getAttribute("title"), "OpenAI-compatible · meta-llama/Llama-3.3-70B-Instruct");
  chat.appendAssistant("y", { totalTokens: 1 }, { provider: "gemini", model: "gemini-3.8" });
  assert.equal(byClass(q.log, "model-pill")[1].textContent, "gemini-3.8", "12 characters or fewer: unchanged");
  assert.equal(byClass(q.log, "provider-chip")[1].textContent, "✨");
});

test("no cached pill at zero or when not reported; no footer without model, usage, or star", () => {
  const { chat, q } = chatSetup();
  chat.appendAssistant("a", { promptTokens: 1, completionTokens: 2, totalTokens: 3, cachedTokens: 0 }, { provider: "openai", model: "gpt-6-luna" });
  chat.appendAssistant("b", { promptTokens: 1, completionTokens: 2, totalTokens: 3 }, { provider: "openai", model: "gpt-6-luna" });
  assert.equal(byClass(q.log, "cached-pill").length, 0);
  assert.equal(byClass(footerOf(q, 1), "token-summary")[0].textContent, "3 tokens (1 in / 2 out)");
  chat.appendAssistant("c");
  chat.appendAssistant("d", {}, {});
  assert.equal(byClass(q.log, "msg-footer").length, 2, "no data: no footer");
  chat.appendAssistant("e", { totalTokens: 5 });
  assert.equal(byClass(footerOf(q, 2), "model-pill").length, 0, "usage without a model: tokens only");
  assert.equal(byClass(footerOf(q, 2), "token-summary")[0].textContent, "5 tokens (0 in / 0 out)");
});

test("the star sits at the end of the same footer line, toggles ☆/★ only when onToggle succeeds", async () => {
  const { chat, q } = chatSetup();
  let ok = true;
  const seen = [];
  chat.appendAssistant("x", { totalTokens: 3, promptTokens: 1, completionTokens: 2 }, {
    provider: "gemini", model: "g",
    star: { onToggle: async (next) => { seen.push(next); if (ok === "throw") throw new Error("disk full"); return ok; } },
  });
  const footer = footerOf(q);
  const star = byClass(footer, "msg-star")[0];
  assert.equal(footer.children.at(-1), star, "the star is the last item on the attribution line");
  assert.equal(footer.children[0].className, "msg-attribution");
  assert.equal(star.tagName, "BUTTON");
  assert.equal(star.textContent, "☆");
  assert.equal(star.getAttribute("aria-pressed"), "false");
  star.click(); await new Promise((r) => setTimeout(r, 0));
  assert.equal(star.textContent, "★");
  assert.equal(star.getAttribute("aria-pressed"), "true");
  assert.match(star.className, /is-saved/);
  assert.match(byClass(q.log, "msg-assistant")[0].className, /is-starred/);
  ok = false;
  star.click(); await new Promise((r) => setTimeout(r, 0));
  assert.equal(star.textContent, "★", "a refused change keeps the state");
  assert.match(star.getAttribute("title"), /Could not change/);
  ok = "throw";
  star.click(); await new Promise((r) => setTimeout(r, 0));
  assert.equal(star.textContent, "★");
  assert.match(star.getAttribute("title"), /disk full/);
  ok = true;
  star.click(); await new Promise((r) => setTimeout(r, 0));
  assert.equal(star.textContent, "☆");
  assert.ok(!/is-saved/.test(star.className));
  assert.deepEqual(seen, [true, false, false, false]);
});

test("a star with no model or usage still gets a footer line of its own", () => {
  const { chat, q } = chatSetup();
  chat.appendAssistant("x", undefined, { star: { onToggle: () => true } });
  const footer = footerOf(q);
  assert.match(footer.className, /msg-footer-bare/);
  assert.equal(footer.children.length, 1);
  assert.equal(byClass(footer, "msg-star").length, 1);
});

test("hostile text is rendered as plain text and creates no elements", () => {
  const { chat, q, doc, container } = chatSetup();
  const evil = '<img src=x onerror="alert(1)"> <b>bold</b> <script>alert(2)</script>';
  chat.appendUser(evil);
  chat.appendAssistant(evil, { totalTokens: 1 });
  chat.appendError(evil);
  chat.appendToolCall({ name: evil, args: { html: evil }, badges: [evil] });
  chat.appendToolResult({ name: evil, result: evil });
  assert.equal(byClass(q.log, "msg-user")[0].textContent, evil);
  assert.equal(byClass(q.log, "msg-text")[0].textContent, evil);
  assert.equal(byClass(q.log, "msg-error")[0].textContent, evil);
  assert.ok(byClass(q.log, "card-title")[0].textContent.includes(evil));
  for (const tag of ["img", "script", "b", "iframe"]) assert.equal(findAll(container, (n) => n.tagName === tag.toUpperCase()).length, 0, tag);
  assert.equal(doc.created.filter((e) => ["IMG", "SCRIPT", "B"].includes(e.tagName)).length, 0);
});

test("tool calls and results are collapsible cards", () => {
  const { chat, q } = chatSetup();
  const call = chat.appendToolCall({ name: "get_page_info", args: { q: "x" }, badges: ["example.com", "read-only"] });
  assert.equal(call.tagName, "DETAILS");
  assert.equal(byTag(call, "summary").length, 1);
  assert.equal(byClass(call, "card-title")[0].textContent, "Tool call: get_page_info");
  assert.equal(byClass(call, "card-sign")[0].textContent, "↗"); // request
  assert.equal(byClass(call, "card-sign")[0].getAttribute("aria-hidden"), "true");
  assert.deepEqual(byClass(call, "badge").map((b) => b.textContent), ["example.com", "read-only"]);
  assert.equal(byTag(call, "pre")[0].textContent, JSON.stringify({ q: "x" }, null, 2));
  const ok = chat.appendToolResult({ name: "get_page_info", result: { title: "T" } });
  assert.equal(byClass(ok, "card-title")[0].textContent, "Tool result: get_page_info");
  assert.equal(byClass(ok, "card-sign")[0].textContent, "↙"); // response
  assert.equal(ok.className.includes("card-error"), false);
  const bad = chat.appendToolResult({ name: "append_note", result: { error: "denied" }, isError: true });
  assert.ok(bad.className.includes("card-error"));
  assert.equal(byClass(bad, "card-title")[0].textContent, "Tool error: append_note");
  assert.equal(byClass(bad, "card-sign")[0].textContent, "↙");
  assert.equal(byClass(q.log, "card").length, 3);
});

test("large tool results are shortened for display", () => {
  const { chat } = chatSetup();
  const card = chat.appendToolResult({ name: "big", result: "x".repeat(50000) });
  const text = byTag(card, "pre")[0].textContent;
  assert.ok(text.length < 20100);
  assert.ok(text.endsWith("…[truncated for display]"));
});

test("errors use role=alert and thinking shows and hides", () => {
  const { chat, q } = chatSetup();
  assert.equal(chat.appendError("boom").getAttribute("role"), "alert");
  assert.equal(q.thinking.hidden, true);
  chat.showThinking();
  assert.equal(q.thinking.hidden, false);
  assert.equal(q.thinking.textContent, "Thinking…");
  chat.showThinking("Working");
  assert.equal(q.thinking.textContent, "Working");
  chat.hideThinking();
  assert.equal(q.thinking.hidden, true);
});

test("Enter sends, Shift+Enter does not, and empty input is ignored", async () => {
  const { chat, sent, q } = chatSetup();
  chat.setInput("  hello  ");
  assert.equal(chat.getInput(), "  hello  ");
  q.input.fire("keydown", { key: "Enter", shiftKey: true });
  assert.deepEqual(sent, []);
  const enter = q.input.fire("keydown", { key: "Enter", shiftKey: false });
  await Promise.resolve();
  assert.equal(enter.defaultPrevented, true);
  assert.deepEqual(sent, ["hello"]);
  assert.equal(chat.getInput(), "");
  assert.equal(byClass(q.log, "msg-user")[0].textContent, "hello");
  chat.setInput("   ");
  q.form.fire("submit");
  await Promise.resolve();
  assert.deepEqual(sent, ["hello"]);
});

test("the send button submits the form; setSendEnabled(false) blocks sending", async () => {
  const { chat, sent, q } = chatSetup();
  const send = q.buttons.find((b) => b.textContent === "Send");
  assert.equal(send.type, "submit");
  chat.setInput("one");
  q.form.fire("submit");
  await Promise.resolve();
  assert.deepEqual(sent, ["one"]);
  chat.setSendEnabled(false);
  assert.equal(send.disabled, true);
  chat.setInput("two");
  q.form.fire("submit");
  await Promise.resolve();
  assert.deepEqual(sent, ["one"]);
  assert.equal(chat.getInput(), "two");
  chat.setSendEnabled(true);
  assert.equal(send.disabled, false);
});

test("an onSend failure is shown as an error message", async () => {
  const { chat, q } = chatSetup({ onSend: async () => { throw new Error("no provider"); } });
  chat.setInput("go");
  q.form.fire("submit");
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(byClass(q.log, "msg-error")[0].textContent, "no provider");
});

test("Clear empties the log, restores the empty state, and calls onClear", () => {
  const { chat, q, cleared } = chatSetup();
  chat.appendUser("a");
  chat.appendAssistant("b");
  chat.showThinking();
  q.buttons.find((b) => b.textContent === "Clear").click();
  assert.equal(cleared(), 1);
  assert.equal(byClass(q.log, "msg").length, 0);
  assert.equal(byClass(q.log, "chat-empty").length, 1);
  assert.equal(q.thinking.hidden, true);
  chat.appendUser("c");
  chat.clear();
  assert.equal(cleared(), 1);
  assert.equal(byClass(q.log, "chat-empty").length, 1);
});

test("onTrace sees each item and a throwing tracer does not break the chat", () => {
  const { chat, traces } = chatSetup();
  chat.appendUser("u");
  chat.appendAssistant("a", { totalTokens: 1 });
  chat.appendToolCall({ name: "t", args: {} });
  chat.appendToolResult({ name: "t", result: 1, isError: true });
  chat.appendError("e");
  assert.deepEqual(traces.map((t) => t.kind), ["user", "assistant", "tool_call", "tool_result", "error"]);
  const loud = chatSetup({ onTrace: () => { throw new Error("tracer"); } });
  assert.doesNotThrow(() => loud.chat.appendUser("x"));
});

test("chips are a row of plain-text labels, and an empty list adds nothing", () => {
  const { chat, q } = chatSetup();
  assert.equal(chat.appendChips([]), null);
  assert.equal(chat.appendChips(undefined), null);
  assert.equal(byClass(q.log, "chips").length, 0);
  const evil = '<img src=x onerror="alert(1)">';
  const row = chat.appendChips(["Page: Title", evil, "", 5]);
  assert.deepEqual(byClass(row, "chip").map((c) => c.textContent), ["Page: Title", evil]);
  assert.equal(findAll(row, (n) => n.tagName === "IMG").length, 0);
  assert.equal(byClass(q.log, "chat-empty").length, 0);
});

/* ---------- approval bar ---------- */

const tick = () => new Promise((r) => setTimeout(r, 0));
const button = (root, text) => findAll(root, (n) => n.tagName === "BUTTON" && n.textContent === text)[0];

function approvalSetup() {
  const doc = new FakeDocument();
  const host = doc.createElement("div");
  return { host, bar: createApprovalBar({ container: host }) };
}

test("the approval bar shows Tool, From, and the full arguments with three choices", async () => {
  const { host, bar } = approvalSetup();
  assert.equal(host.hidden, true);
  const longArg = "z".repeat(5000);
  const pending = bar.request({ tool: { name: "append_note" }, origin: "https://a.com", args: { text: longArg, n: 2 } });
  await tick();
  assert.equal(host.hidden, false);
  assert.equal(byClass(host, "approval-tool")[0].textContent, "append_note");
  assert.equal(byClass(host, "approval-origin")[0].textContent, "https://a.com");
  assert.equal(byClass(host, "approval-args")[0].textContent, JSON.stringify({ text: longArg, n: 2 }, null, 2));
  assert.deepEqual(byTag(host, "dt").map((d) => d.textContent), ["Tool", "From", "Arguments"]);
  assert.deepEqual(byTag(host, "button").map((b) => b.textContent), ["Allow once", "Always allow from this origin", "Deny"]);
  button(host, "Always allow from this origin").click();
  assert.equal(await pending, "always");
  assert.equal(host.hidden, true);
  assert.equal(host.children.length, 0);
});

test("the approval bar returns once or deny, and an abort signal denies and closes it", async () => {
  const { host, bar } = approvalSetup();
  let p = bar.request({ tool: { name: "t" }, origin: "o", args: {} });
  await tick();
  button(host, "Allow once").click();
  assert.equal(await p, "once");
  p = bar.request({ tool: { name: "t" }, origin: "o", args: {} });
  await tick();
  button(host, "Deny").click();
  assert.equal(await p, "deny");
  const controller = new AbortController();
  p = bar.request({ tool: { name: "t" }, origin: "o", args: {}, signal: controller.signal });
  await tick();
  assert.equal(host.hidden, false);
  controller.abort();
  assert.equal(await p, "deny");
  assert.equal(host.hidden, true);
  const aborted = new AbortController();
  aborted.abort();
  assert.equal(await bar.request({ tool: { name: "t" }, origin: "o", args: {}, signal: aborted.signal }), "deny");
});

test("approval requests are shown one at a time", async () => {
  const { host, bar } = approvalSetup();
  const first = bar.request({ tool: { name: "first" }, origin: "o", args: {} });
  const second = bar.request({ tool: { name: "second" }, origin: "o", args: {} });
  await Promise.resolve();
  assert.equal(byClass(host, "approval-tool")[0].textContent, "first");
  button(host, "Deny").click();
  assert.equal(await first, "deny");
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(byClass(host, "approval-tool")[0].textContent, "second");
  button(host, "Allow once").click();
  assert.equal(await second, "once");
});

test("hostile tool names, origins, and arguments are shown as plain text", async () => {
  const { host, bar } = approvalSetup();
  const evil = '<img src=x onerror="alert(1)"><b>x</b>';
  bar.request({ tool: { name: evil }, origin: evil, args: { html: evil } });
  await tick();
  assert.equal(byClass(host, "approval-tool")[0].textContent, evil);
  assert.ok(byClass(host, "approval-args")[0].textContent.includes("onerror"));
  assert.equal(findAll(host, (n) => ["IMG", "B", "SCRIPT"].includes(n.tagName)).length, 0);
});


test("S2: cancelAll denies the request on screen, denies every queued request, and hides the bar", async () => {
  const { host, bar } = approvalSetup();
  const first = bar.request({ tool: { name: "first" }, origin: "o", args: {} });
  const second = bar.request({ tool: { name: "second" }, origin: "o", args: {} });
  const third = bar.request({ kind: "egress", tool: { name: "builtin_tinyfish_fetch" }, urls: ["https://a.com/"] });
  await tick();
  assert.equal(byClass(host, "approval-tool")[0].textContent, "first");
  bar.cancelAll();
  assert.deepEqual(await Promise.all([first, second, third]), ["deny", "deny", "deny"]);
  assert.equal(host.hidden, true);
  assert.equal(host.children.length, 0);
  await tick();
  assert.equal(host.hidden, true, "a cancelled queued request must not appear afterwards");
});

test("S2: a new request is not blocked by a cancelled one, and cancelAll with nothing open does nothing", async () => {
  const { host, bar } = approvalSetup();
  assert.doesNotThrow(() => bar.cancelAll());
  const old = bar.request({ tool: { name: "old" }, origin: "o", args: {} });
  await tick();
  bar.cancelAll();
  assert.equal(await old, "deny");
  const next = bar.request({ tool: { name: "new" }, origin: "o", args: {} });
  await tick();
  assert.equal(host.hidden, false);
  assert.equal(byClass(host, "approval-tool")[0].textContent, "new");
  button(host, "Allow once").click();
  assert.equal(await next, "once");
});

test("S2: a request whose signal aborts while it is still queued is denied without ever showing", async () => {
  const { host, bar } = approvalSetup();
  const first = bar.request({ tool: { name: "first" }, origin: "o", args: {} });
  const controller = new AbortController();
  const queued = bar.request({ tool: { name: "queued" }, origin: "o", args: {}, signal: controller.signal });
  await tick();
  controller.abort();
  assert.equal(await queued, "deny");
  button(host, "Deny").click();
  assert.equal(await first, "deny");
  await tick();
  assert.equal(host.hidden, true);
});

test("an egress request shows the full URLs, the reason, and only Allow once and Deny", async () => {
  const { host, bar } = approvalSetup();
  const longUrl = `https://example.org/${"a".repeat(300)}?q=1#frag`;
  const pending = bar.request({ kind: "egress", tool: { name: "builtin_tinyfish_fetch" }, urls: ["https://a.com/x", longUrl], reason: "Not the page you are on." });
  await tick();
  assert.ok(host.children[0].className.includes("approval-egress"));
  assert.equal(byClass(host, "approval-tool")[0].textContent, "builtin_tinyfish_fetch");
  assert.deepEqual(byClass(host, "approval-url").map((u) => u.textContent), ["https://a.com/x", longUrl]);
  assert.equal(byClass(host, "approval-reason")[0].textContent, "Not the page you are on.");
  assert.deepEqual(byTag(host, "dt").map((d) => d.textContent), ["Tool", "Addresses", "Why you are asked"]);
  assert.deepEqual(byTag(host, "button").map((b) => b.textContent), ["Allow once", "Deny"]);
  assert.equal(byClass(host, "approval-args").length, 0);
  button(host, "Allow once").click();
  assert.equal(await pending, "once");
});

test("an egress request without a reason gets a default one, shows hostile text as text, and can be denied", async () => {
  const { host, bar } = approvalSetup();
  const evil = 'https://x.example/<img src=x onerror="alert(1)">';
  const pending = bar.request({ kind: "egress", tool: { name: "builtin_firecrawl_scrape" }, urls: [evil] });
  await tick();
  assert.match(byClass(host, "approval-reason")[0].textContent, /not the page you are on/);
  assert.equal(byClass(host, "approval-url")[0].textContent, evil);
  assert.equal(findAll(host, (n) => ["IMG", "B", "SCRIPT"].includes(n.tagName)).length, 0);
  button(host, "Deny").click();
  assert.equal(await pending, "deny");
});

test("the approval timeout helper denies after the time limit and aborts the prompt", async () => {
  const { askWithTimeout, APPROVAL_TIMEOUT_MS, APPROVAL_CHOICES } = await import("../shared/approval/ask.js");
  assert.equal(APPROVAL_TIMEOUT_MS, 60000);
  assert.deepEqual({ ...APPROVAL_CHOICES }, { ONCE: "once", ALWAYS: "always", DENY: "deny" });
  let signal;
  const late = await askWithTimeout({ requestApproval: (r) => { signal = r.signal; return new Promise(() => {}); }, request: { x: 1 }, timeoutMs: 20 });
  assert.deepEqual(late, { choice: "deny", timedOut: true });
  assert.equal(signal.aborted, true);
  assert.deepEqual(await askWithTimeout({ requestApproval: async (r) => (r.x === 1 ? "once" : "deny"), request: { x: 1 }, timeoutMs: 1000 }), { choice: "once" });
  assert.deepEqual(await askWithTimeout({ requestApproval: () => { throw new Error("ui"); }, request: {}, timeoutMs: 1000 }), { choice: "deny" });
});

/* ---------- settings ---------- */

function memoryStorage(initial = {}) {
  const data = { ...initial };
  return {
    data,
    async get(keys) { return Object.fromEntries(keys.filter((k) => k in data).map((k) => [k, data[k]])); },
    async set(obj) { Object.assign(data, obj); },
  };
}

const flush = () => new Promise((r) => setTimeout(r, 30));

async function settingsSetup({ stored = {}, config = {}, deps = {} } = {}) {
  const doc = new FakeDocument();
  const container = doc.createElement("div");
  const storage = memoryStorage(Object.fromEntries(Object.entries(stored).map(([k, v]) => [`reader_${k}`, v]))); // stored names carry the app prefix
  const encryption = createVault({ dbName: `ui_${Math.random()}`, storeName: "keys", keyId: "k", prefix: "enc:v1:" });
  const store = createSettingsStore({ app: "reader", encryption, storage, defaults: { confirmToolCalls: true, includeCrossOriginTools: false } });
  const saved = [];
  const okDeps = { testLlm: async () => ({ ok: true, latencyMs: 1 }), testWeb: async () => ({ ok: true, latencyMs: 1 }), testDecision: async () => ({ ok: true, latencyMs: 1 }) };
  const ui = await mountSettings({
    container, store, deps: { ...okDeps, ...deps },
    config: {
      title: "Test settings", legalNotice: "Keys stay on this device.", showConnectionTest: true,
      toggles: [{ key: "confirmToolCalls", label: "Ask before running page tools", default: true }],
      webIntegrations: WEB_INTEGRATIONS,
      onSaved: (s) => saved.push(s),
      ...config,
    },
  });
  const click = (text) => findAll(container, (n) => n.tagName === "BUTTON" && n.textContent === text)[0].click();
  const results = () => byClass(container, "test-results")[0].children.map((li) => li.textContent);
  const status = () => byClass(container, "status-line")[0];
  const select = (labelText, value, nth = 0) => { const c = controlFor(container, labelText, nth); c.value = value; c.fire("change"); };
  const type = (labelText, value, nth = 0) => { const c = controlFor(container, labelText, nth); c.value = value; c.fire("input"); };
  /** Runs Test connection on every tab, so each changed section has passed before Save. */
  const passTests = async () => {
    for (const tab of ["Decision model", "Web search", "Language model"]) { click(tab); click("Test connection"); await flush(); }
  };
  return { doc, container, storage, store, ui, saved, click, results, status, select, type, passTests };
}

test("settings render title, notice, and the three sections with defaults", async () => {
  const { container } = await settingsSetup();
  assert.equal(byTag(container, "h1")[0].textContent, "Test settings");
  assert.equal(byClass(container, "settings-notice")[0].textContent, "Keys stay on this device.");
  assert.deepEqual(byTag(container, "h2").map((h) => h.textContent), ["Language model", "Web search", "Decision model"]);
  assert.equal(controlFor(container, "Provider").value, "gemini");
  assert.equal(findAll(container, (n) => n.tagName === "LABEL" && n.textContent === "Theme").length, 0, "the theme is chosen in the side panel, not on the options page");
  assert.equal(controlFor(container, "Ask before running page tools").checked, true);
  assert.equal(controlFor(container, "Enable web search tools").checked, false);
  assert.equal(controlFor(container, "Results per search").value, "5");
});

test("the LLM provider select shows one provider's fields at a time", async () => {
  const { container, select } = await settingsSetup();
  const panel = (title) => findAll(container, (n) => n.className === "panel" && n.children[0]?.textContent === title)[0];
  assert.equal(isVisible(panel("Google Gemini")), true);
  assert.equal(isVisible(panel("OpenAI")), false);
  select("Provider", "openai");
  assert.equal(isVisible(panel("Google Gemini")), false);
  assert.equal(isVisible(panel("OpenAI")), true);
  select("Provider", "custom");
  assert.equal(isVisible(panel("OpenAI-compatible")), true);
  assert.deepEqual(byTag(controlFor(container, "Provider"), "option").map((o) => o.value), ["gemini", "openai", "custom"]);
});

test("API key fields are password inputs with a Show/Hide button", async () => {
  const { container } = await settingsSetup();
  const key = controlFor(container, "API key", 0);
  assert.equal(key.type, "password");
  assert.equal(key.getAttribute("autocomplete"), "off");
  const toggle = key.parentNode.children.find((c) => c.tagName === "BUTTON");
  assert.equal(toggle.textContent, "Show");
  toggle.click();
  assert.equal(key.type, "text");
  assert.equal(toggle.textContent, "Hide");
  assert.equal(toggle.getAttribute("aria-pressed"), "true");
  toggle.click();
  assert.equal(key.type, "password");
});

test("save validates the OpenAI-compatible base URL and persists nothing when it is insecure", async () => {
  const { container, storage, click, status, type, saved } = await settingsSetup();
  type("Base URL", "http://example.com/v1", 0);
  click("Save");
  await flush();
  assert.match(status().textContent, /OpenAI-compatible base URL: Base URL must use https/);
  assert.ok(status().className.includes("status-error"));
  assert.deepEqual(storage.data, {});
  assert.equal(saved.length, 0);
  type("Base URL", "ftp://bad", 0);
  click("Save");
  await flush();
  assert.match(status().textContent, /OpenAI-compatible base URL/);
  assert.deepEqual(storage.data, {});
  void container;
});

test("OpenAI has a fixed address: there is only one Base URL field, and it belongs to the OpenAI-compatible provider", async () => {
  const { container } = await settingsSetup();
  const labels = findAll(container, (n) => n.tagName === "LABEL" && n.textContent.startsWith("Base URL"));
  assert.equal(labels.length, 1);
});

test("loopback http base URLs are accepted", async () => {
  const { storage, click, status, type, saved } = await settingsSetup();
  type("Base URL", "http://localhost:11434/v1", 0);
  click("Save");
  await flush();
  assert.equal(status().textContent, "Saved.");
  assert.equal(storage.data.reader_customBaseUrl, "http://localhost:11434/v1");
  assert.equal(saved.length, 1);
});

test("results per search must be a whole number from 1 to 10", async () => {
  const { storage, click, status, type } = await settingsSetup();
  for (const bad of ["0", "11", "2.5", "", "abc"]) {
    type("Results per search", bad);
    click("Save");
    await flush();
    assert.match(status().textContent, /1 to 10/, bad);
    assert.deepEqual(storage.data, {});
  }
  type("Results per search", "8");
  click("Save");
  await flush();
  assert.equal(storage.data.reader_maxWebResults, 8);
});

test("saving encrypts every key and calls onSaved with decrypted settings", async () => {
  const { container, storage, click, status, type, saved, select, passTests } = await settingsSetup();
  type("API key", "G-SECRET", 0);
  select("Provider", "openai");
  type("API key", "O-SECRET", 1);
  select("Active provider", "tavily", 0);
  type("API key", "T-SECRET", 3);
  await passTests();
  click("Save");
  await flush();
  assert.equal(status().textContent, "Saved.");
  assert.match(storage.data.reader_geminiApiKey, /^enc:v1:/);
  assert.match(storage.data.reader_openaiApiKey, /^enc:v1:/);
  assert.match(storage.data.reader_tavilyApiKey, /^enc:v1:/);
  assert.ok(!JSON.stringify(storage.data).includes("SECRET"));
  assert.equal(storage.data.reader_llmProvider, "openai");
  assert.equal(saved[0].geminiApiKey, "G-SECRET");
  assert.equal(saved[0].tavilyApiKey, "T-SECRET");
  // keys are never written into the visible text of the page
  const allText = findAll(container, () => true).map((n) => n._text).join("");
  assert.ok(!allText.includes("SECRET"));
});

test("saved settings load back into the form", async () => {
  const first = await settingsSetup();
  first.type("API key", "G-1", 0);
  await first.store.saveSettings({ theme: "forest" }); // chosen in the side panel
  await first.passTests();
  first.click("Save");
  await flush();
  const storage = first.storage;
  const doc = new FakeDocument();
  const container = doc.createElement("div");
  const store = first.store;
  await mountSettings({ container, store, config: { webIntegrations: WEB_INTEGRATIONS, toggles: [] } });
  assert.equal(controlFor(container, "API key", 0).value, "G-1");
  assert.equal(doc.documentElement.getAttribute("data-theme"), "forest", "the options page uses the saved theme");
  void storage;
});

test("the options page has no theme selector, keeps the saved theme on Save, and follows a theme changed in the side panel", async () => {
  const doc = new FakeDocument();
  const container = doc.createElement("div");
  const storage = memoryStorage({ reader_theme: "ember" });
  const listeners = new Set();
  const changeSource = { addListener: (l) => listeners.add(l), removeListener: (l) => listeners.delete(l) };
  const encryption = createVault({ dbName: `ui_${Math.random()}`, storeName: "keys", keyId: "k", prefix: "enc:v1:" });
  const store = createSettingsStore({ app: "reader", encryption, storage, changeSource });
  const ui = await mountSettings({ container, store, config: { webIntegrations: WEB_INTEGRATIONS, toggles: [] } });
  assert.equal(doc.documentElement.getAttribute("data-theme"), "ember");
  assert.equal(findAll(container, (n) => n.tagName === "SELECT" && byTag(n, "option").some((o) => o.value === "midnight")).length, 0);

  findAll(container, (n) => n.tagName === "BUTTON" && n.textContent === "Save")[0].click();
  await flush();
  assert.equal(storage.data.reader_theme, "ember", "Save never overwrites the theme");
  assert.equal(doc.documentElement.getAttribute("data-theme"), "ember");

  await store.saveSettings({ theme: "midnight" }); // the side panel saves a new theme
  await Promise.all([...listeners].map((l) => l({ reader_theme: { newValue: "midnight" } }, "local")));
  assert.equal(doc.documentElement.getAttribute("data-theme"), "midnight");
  assert.equal(doc.body.getAttribute("data-theme"), "midnight");

  ui.destroy();
  assert.equal(listeners.size, 0, "destroy stops listening");
});

test("each theme tells the browser whether it is dark or light, and options have their own colors", () => {
  const css = readFileSync(new URL("../shared/ui/theme.css", import.meta.url), "utf8");
  const dark = /([^{}]*)\{\s*\/\*[^*]*\*+(?:[^/*][^*]*\*+)*\/\s*color-scheme: dark;/.exec(css);
  assert.ok(dark, "a color-scheme: dark rule exists");
  for (const id of ["aurora", "midnight", "ember", "forest", "kiro"]) assert.ok(dark[1].includes(`[data-theme="${id}"]`), id);
  assert.match(css, /\[data-theme="paper"\] \{\s*color-scheme: light;/);
  assert.match(css, /option,\s*optgroup \{\s*background-color: var\(--surface\);\s*color: var\(--text\);/);
});

test("web search: one provider select with None, Tavily, Firecrawl, TinyFish", async () => {
  const { container } = await settingsSetup();
  const select = controlFor(container, "Active provider", 0);
  assert.deepEqual(byTag(select, "option").map((o) => o.textContent), ["None", "Tavily", "Firecrawl", "TinyFish"]);
  assert.equal(select.value, "none");
});

test("web search: only the selected provider shows configured / not configured", async () => {
  const { container, select, type, click } = await settingsSetup();
  click("Web search");
  const statuses = () => WEB_INTEGRATIONS.map((i) => {
    const panel = findAll(container, (n) => n.className === "panel" && n.children[0]?.textContent === i.label)[0];
    const badge = byClass(panel, "badge")[0];
    return isVisible(badge) ? badge.textContent : null;
  });
  assert.deepEqual(statuses(), [null, null, null]);
  select("Active provider", "firecrawl", 0);
  assert.deepEqual(statuses(), [null, "not configured", null]);
  type("API key", "FC", 4);
  assert.deepEqual(statuses(), [null, "configured", null]);
  select("Active provider", "tinyfish", 0);
  assert.deepEqual(statuses(), [null, null, "not configured"]);
});

test("switching the web provider keeps the other providers' keys", async () => {
  const { storage, store, select, type, click, passTests } = await settingsSetup();
  type("API key", "TV", 3);
  type("API key", "FC", 4);
  type("API key", "TF", 5);
  select("Active provider", "tavily", 0);
  await passTests();
  click("Save");
  await flush();
  const before = { ...storage.data };
  select("Active provider", "firecrawl", 0);
  await passTests();
  click("Save");
  await flush();
  assert.equal(storage.data.reader_webSearchProvider, "firecrawl");
  assert.equal(storage.data.reader_tavilyApiKey.startsWith("enc:v1:"), true);
  assert.equal(storage.data.reader_tinyfishApiKey.startsWith("enc:v1:"), true);
  assert.notEqual(storage.data.reader_tavilyApiKey, "");
  assert.equal(before.reader_webSearchProvider, "tavily");
  const loaded = await store.loadSettings();
  assert.equal(loaded.tavilyApiKey, "TV");
  assert.equal(loaded.firecrawlApiKey, "FC");
  assert.equal(loaded.tinyfishApiKey, "TF");
});

test("on the Web search tab, Test connection tests only the selected provider, and the section has no Test button of its own", async () => {
  const calls = [];
  const { container, select, type, click, results } = await settingsSetup({
    deps: { testWeb: async (s) => { calls.push(["web", s.webSearchProvider]); return { ok: true, latencyMs: 120, detail: "1 result(s)" }; },
      testLlm: async () => { calls.push(["llm"]); return { ok: true, latencyMs: 1 }; },
      testDecision: async () => { calls.push(["decision"]); return { ok: true, latencyMs: 1 }; } },
  });
  const sectionButtons = findAll(container, (n) => n.tagName === "BUTTON" && (n.textContent === "Test selected provider" || n.textContent === "Test decision model"));
  assert.equal(sectionButtons.length, 0);
  click("Web search");
  click("Test connection");
  await flush();
  assert.deepEqual(calls, []);
  assert.deepEqual(results(), ["Web search: Failed · 0 ms · Choose a provider and enter its key."]);
  select("Active provider", "tavily", 0); // Tavily runs keyless with no key
  const badge = byClass(findAll(container, (n) => n.className === "panel" && n.children[0]?.textContent === "Tavily")[0], "badge")[0];
  assert.equal(badge.textContent, "keyless");
  assert.equal(badge.className, "badge ok");
  assert.ok(findAll(container, (n) => n.textContent === "Optional. Leave empty to use Tavily keyless mode (free, rate-limited).").length > 0);
  type("API key", "TV", 3);
  assert.equal(badge.textContent, "configured");
  click("Test connection");
  await flush();
  assert.deepEqual(calls, [["web", "tavily"]]);
  assert.deepEqual(results(), ["Tavily (web search): OK · 120 ms · 1 result(s)"]);
  select("Active provider", "firecrawl", 0);
  click("Test connection");
  await flush();
  assert.deepEqual(calls, [["web", "tavily"]]); // Firecrawl still needs a key, so nothing is called
  assert.deepEqual(results(), ["Web search: Failed · 0 ms · Choose a provider and enter its key."]);
});

test("decision model: one provider select, a model field per provider, and kept keys", async () => {
  const { container, select, type, click, storage } = await settingsSetup();
  const sel = controlFor(container, "Active provider", 1);
  assert.deepEqual(byTag(sel, "option").map((o) => o.textContent), ["None", "Jev", "Gemini", "OpenAI"]);
  const panel = (title) => findAll(container, (n) => n.className === "panel" && n.children[0]?.textContent === title)[0];
  click("Decision model");
  assert.equal(isVisible(panel("Jev")), false);
  select("Active provider", "jev", 1);
  assert.equal(isVisible(panel("Jev")), true);
  assert.equal(isVisible(panel("Gemini")), false);
  assert.equal(byTag(panel("Jev"), "select").length, 0, "no Jev model select");
  type("API key", "JEV", 6);
  select("Active provider", "gemini", 1);
  assert.equal(isVisible(panel("Jev")), false);
  assert.equal(isVisible(panel("Gemini")), true);
  click("Save");
  await flush();
  assert.equal(storage.data.reader_decisionProvider, "gemini");
  assert.match(storage.data.reader_jevApiKey, /^enc:v1:/);
  assert.equal(controlFor(container, "Expose decision model to the LLM as a tool").checked, false);
});

test("decision Gemini and OpenAI panels show whether the shared key is configured", async () => {
  const { container, select, type } = await settingsSetup();
  const badge = (title) => byClass(findAll(container, (n) => n.className === "panel" && n.children[0]?.textContent === title)[0], "badge")[0];
  select("Active provider", "gemini", 1);
  assert.equal(badge("Gemini").textContent, "not configured");
  type("API key", "G", 0);
  assert.equal(badge("Gemini").textContent, "configured");
});

test("on the Decision model tab, Test connection needs a ready provider and runs only the decision check", async () => {
  const calls = [];
  const { container, select, type, click, results } = await settingsSetup({
    deps: { testDecision: async (s) => { calls.push(s.decisionProvider); return { ok: true, latencyMs: 42, detail: "answered true" }; },
      testWeb: async () => { calls.push("web"); return { ok: true, latencyMs: 1 }; },
      testLlm: async () => { calls.push("llm"); return { ok: true, latencyMs: 1 }; } },
  });
  assert.equal(findAll(container, (n) => n.tagName === "BUTTON" && n.textContent === "Test decision model").length, 0);
  click("Decision model");
  select("Active provider", "jev", 1);
  click("Test connection");
  await flush();
  assert.deepEqual(calls, []);
  assert.deepEqual(results(), ["Decision model: Failed · 0 ms · Choose a provider and enter its key."]);
  type("API key", "JEV", 6);
  click("Test connection");
  await flush();
  assert.deepEqual(calls, ["jev"]);
  assert.deepEqual(results(), ["Jev (decision model): OK · 42 ms · answered true"]);
});

test("Test connection tests only the open tab, reports latency, and redacts keys", async () => {
  const calls = [];
  const { container, select, type, click, results } = await settingsSetup({
    deps: {
      testLlm: async () => { calls.push("llm"); return { ok: true, latencyMs: 310 }; },
      testWeb: async () => { calls.push("web"); throw new Error("Tavily 401 Unauthorized: bad key TV-SECRET"); },
      testDecision: async () => { calls.push("decision"); return { ok: true, latencyMs: 55, detail: "answered true" }; },
    },
  });
  type("API key", "G-KEY", 0);
  controlFor(container, "Enable web search tools").checked = true;
  select("Active provider", "tavily", 0);
  type("API key", "TV-SECRET", 3);
  select("Active provider", "gemini", 1);
  click("Test connection");
  await flush();
  assert.deepEqual(calls, ["llm"], "the Language model tab does not test web search or the decision model");
  assert.deepEqual(results(), ["Google Gemini: OK · 310 ms"]);
  click("Web search");
  click("Test connection");
  await flush();
  assert.deepEqual(calls, ["llm", "web"]);
  assert.match(results()[0], /^Tavily \(web search\): Failed · \d+ ms · Tavily 401 Unauthorized: bad key \[redacted\]$/);
  click("Decision model");
  click("Test connection");
  await flush();
  assert.deepEqual(calls, ["llm", "web", "decision"]);
  assert.deepEqual(results(), ["Gemini (decision model): OK · 55 ms · answered true"]);
});

test("Save starts disabled, needs a pass on each changed tab, and a later edit disables it again", async () => {
  let fail = false;
  const { container, click, type, select, passTests } = await settingsSetup({
    deps: { testLlm: async () => { if (fail) throw new Error("401"); return { ok: true, latencyMs: 1 }; } },
  });
  const save = () => findAll(container, (n) => n.tagName === "BUTTON" && n.textContent === "Save")[0];
  assert.equal(save().disabled, true, "nothing changed yet");
  type("API key", "G-1", 0);
  assert.equal(save().disabled, true, "changed but not tested");
  fail = true;
  click("Test connection");
  await flush();
  assert.equal(save().disabled, true, "a failed test does not unlock Save");
  fail = false;
  click("Test connection");
  await flush();
  assert.equal(save().disabled, false, "passed with the current values");
  type("API key", "G-2", 0);
  assert.equal(save().disabled, true, "editing the key voids the pass");
  type("API key", "G-1", 0);
  assert.equal(save().disabled, false, "back to the tested values");
  select("Provider", "openai");
  assert.equal(save().disabled, true, "another provider needs its own test");
  type("Model", "gpt-x", 1);
  type("API key", "O-1", 1);
  click("Test connection");
  await flush();
  assert.equal(save().disabled, false);
  type("Model", "gpt-y", 1);
  assert.equal(save().disabled, true, "editing the model name voids the pass");
  void passTests;
});

test("a pass on one tab does not unlock a changed, untested tab", async () => {
  const { container, click, type, select } = await settingsSetup();
  const save = () => findAll(container, (n) => n.tagName === "BUTTON" && n.textContent === "Save")[0];
  type("API key", "G-1", 0);
  click("Decision model");
  select("Active provider", "jev", 1);
  type("API key", "JEV", 6);
  click("Language model");
  click("Test connection");
  await flush();
  assert.equal(save().disabled, true, "the decision model changed and has not passed");
  assert.match(byClass(container, "muted").map((n) => n.textContent).join("|"), /Decision model/);
  click("Decision model");
  click("Test connection");
  await flush();
  assert.equal(save().disabled, false);
});

test("Save is enabled again only after new edits following a save", async () => {
  const { container, click, type, passTests } = await settingsSetup();
  const save = () => findAll(container, (n) => n.tagName === "BUTTON" && n.textContent === "Save")[0];
  type("API key", "G-1", 0);
  await passTests();
  click("Save");
  await flush();
  assert.equal(save().disabled, true, "saved values are the new baseline");
});

test("Test connection skips integrations that are off and reports a missing LLM key", async () => {
  const { click, results } = await settingsSetup({ deps: { testLlm: async () => { throw new Error("should not run"); } } });
  click("Test connection");
  await flush();
  assert.deepEqual(results(), ["Google Gemini: Failed · 0 ms · Not configured."]);
});

test("showConnectionTest: false hides the top Test connection button", async () => {
  const { container } = await settingsSetup({ config: { showConnectionTest: false } });
  assert.equal(findAll(container, (n) => n.tagName === "BUTTON" && n.textContent === "Test connection").length, 0);
});

test("app toggles are saved with the form", async () => {
  const { storage, container, click } = await settingsSetup();
  const toggle = controlFor(container, "Ask before running page tools");
  toggle.checked = false;
  toggle.fire("change");
  click("Save");
  await flush();
  assert.equal(storage.data.reader_confirmToolCalls, false);
});

test("every sensitive key has a password field", async () => {
  const { container } = await settingsSetup();
  const passwords = findAll(container, (n) => n.tagName === "INPUT" && n.type === "password");
  assert.equal(passwords.length, SENSITIVE_KEYS.length);
  assert.ok(SHARED_DEFAULTS.maxWebResults === 5);
});
/* ---------- tabs: one section at a time ---------- */

test("settings show one section at a time behind tabs, with Save always visible", async () => {
  const { container, click } = await settingsSetup();
  const tabs = findAll(container, (n) => n.getAttribute?.("role") === "tab");
  assert.deepEqual(tabs.map((t) => t.textContent), ["Language model", "Web search", "Decision model"]);
  assert.equal(findAll(container, (n) => n.getAttribute?.("role") === "tablist").length, 1);
  const panels = findAll(container, (n) => n.getAttribute?.("role") === "tabpanel");
  assert.equal(panels.length, 3);
  const shown = () => panels.map((p) => isVisible(p));
  const selected = () => tabs.map((t) => t.getAttribute("aria-selected"));
  assert.deepEqual(shown(), [true, false, false]);
  assert.deepEqual(selected(), ["true", "false", "false"]);
  for (const [i, t] of tabs.entries()) assert.equal(t.getAttribute("aria-controls"), panels[i].id);

  click("Web search");
  assert.deepEqual(shown(), [false, true, false]);
  assert.deepEqual(selected(), ["false", "true", "false"]);
  click("Decision model");
  assert.deepEqual(shown(), [false, false, true]);

  const save = findAll(container, (n) => n.tagName === "BUTTON" && n.textContent === "Save")[0];
  assert.equal(isVisible(save), true, "Save and Test connection sit below the tabs, not inside one");
});

test("arrow keys, Home, and End move between settings tabs", async () => {
  const { container } = await settingsSetup();
  const tabs = findAll(container, (n) => n.getAttribute?.("role") === "tab");
  const list = findAll(container, (n) => n.getAttribute?.("role") === "tablist")[0];
  const current = () => tabs.findIndex((t) => t.getAttribute("aria-selected") === "true");
  list.fire("keydown", { key: "ArrowRight" });
  assert.equal(current(), 1);
  list.fire("keydown", { key: "ArrowRight" });
  list.fire("keydown", { key: "ArrowRight" });
  assert.equal(current(), 0, "wraps around");
  list.fire("keydown", { key: "ArrowLeft" });
  assert.equal(current(), 2);
  list.fire("keydown", { key: "Home" });
  assert.equal(current(), 0);
  list.fire("keydown", { key: "End" });
  assert.equal(current(), 2);
  assert.deepEqual(tabs.map((t) => t.tabIndex), [-1, -1, 0], "only the selected tab is in the Tab order");
});
test("web search shows only the selected provider's key, like the language model section, and keeps the others", async () => {
  const { container, select, type, click, storage, ui } = await settingsSetup();
  click("Web search");
  const panel = (label) => findAll(container, (n) => n.className === "panel" && n.children[0]?.textContent === label)[0];
  const shown = () => WEB_INTEGRATIONS.map((i) => isVisible(panel(i.label)));
  assert.deepEqual(shown(), [false, false, false], "None shows no key box");
  select("Active provider", "tavily", 0);
  assert.deepEqual(shown(), [true, false, false]);
  type("API key", "TV-KEY", 3);
  select("Active provider", "firecrawl", 0);
  assert.deepEqual(shown(), [false, true, false]);
  await ui.save();
  assert.match(String(storage.data.reader_tavilyApiKey), /^enc:v1:/, "the hidden provider's key is still saved, encrypted");
});

test("isDirty is false after load and after Save, and true while the form holds an unsaved change", async () => {
  const { ui, select, click, type } = await settingsSetup();
  assert.equal(typeof ui.isDirty, "function");
  assert.equal(ui.isDirty(), false, "nothing changed yet");
  type("API key", "G-KEY", 0);
  assert.equal(ui.isDirty(), true);
  click("Test connection");
  await flush();
  click("Save");
  await flush();
  assert.equal(ui.isDirty(), false, "saved, so nothing is left to lose");
  select("Provider", "openai");
  assert.equal(ui.isDirty(), true);
  select("Provider", "gemini");
  assert.equal(ui.isDirty(), false, "put back to the saved value");
});
