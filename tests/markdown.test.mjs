import test from "node:test";
import assert from "node:assert/strict";
import { renderMarkdown, isSafeLink, MAX_DEPTH } from "../shared/ui/markdown.js";
import { mountChat } from "../shared/ui/chat.js";
import { FakeDocument, byClass, byTag, findAll } from "./dom-fake.mjs";

const render = (text) => renderMarkdown(new FakeDocument(), text);
const tags = (root) => findAll(root, (n) => n !== root && n.tagName !== "#TEXT").map((n) => n.tagName);

function setup() {
  const doc = new FakeDocument();
  const container = doc.createElement("div");
  const traces = [];
  const chat = mountChat({ container, onTrace: (e) => traces.push(e) });
  return { doc, container, chat, traces, log: byClass(container, "chat-log")[0] };
}

test("heading, emphasis, lists, code, quote, and table become elements", () => {
  const root = render("# Title\n\nSome **bold** and *it* and `code`.\n\n- a\n- b\n\n3. x\n4. y\n\n> quote\n\n```\nlet x = 1;\n```\n\n| h |\n|---|\n| c |\n");
  assert.equal(byTag(root, "h1")[0].textContent, "Title");
  assert.equal(byTag(root, "strong")[0].textContent, "bold");
  assert.equal(byTag(root, "em")[0].textContent, "it");
  assert.equal(byTag(root, "code")[0].textContent, "code");
  assert.equal(byTag(root, "ul")[0].children.length, 2);
  assert.equal(byTag(root, "ol")[0].getAttribute("start"), "3");
  assert.equal(byTag(root, "blockquote").length, 1);
  assert.equal(byTag(root, "pre")[0].textContent, "let x = 1;\n");
  assert.equal(byTag(root, "th")[0].textContent, "h");
  assert.equal(byTag(root, "td")[0].textContent, "c");
});

test("tight list items have no paragraph wrapper", () => {
  const root = render("- a\n- b");
  assert.equal(byTag(root, "p").length, 0);
  assert.equal(byTag(root, "li")[0].textContent, "a");
});

test("raw HTML stays literal text and creates no elements", () => {
  const evil = '<script>alert(1)</script> <img src=x onerror="alert(2)"> <b>x</b>';
  const root = render(evil);
  assert.equal(root.textContent, evil);
  for (const tag of ["script", "img", "b"]) assert.equal(byTag(root, tag).length, 0, tag);
  const block = render('<div onclick="x()">hi</div>\n\ntext');
  assert.equal(findAll(block, (n) => n !== block && n.tagName === "DIV").length, 0);
  assert.ok(block.textContent.includes('<div onclick="x()">hi</div>'));
});

test("only http, https, and mailto addresses become links", () => {
  const root = render("[ok](https://example.com/a) [mail](mailto:a@b.co) [bad](javascript:alert(1)) [d](data:text/html,x) [f](file:///etc/passwd) [v](vbscript:x)");
  const links = byTag(root, "a");
  assert.deepEqual(links.map((a) => a.getAttribute("href")), ["https://example.com/a", "mailto:a@b.co"]);
  for (const a of links) {
    assert.equal(a.getAttribute("target"), "_blank");
    assert.equal(a.getAttribute("rel"), "noopener noreferrer");
  }
  for (const label of ["bad", "d", "f", "v"]) assert.ok(root.textContent.includes(label), label);
  assert.ok(!isSafeLink("javascript:x"));
  assert.ok(!isSafeLink(undefined));
  assert.ok(isSafeLink(" HTTPS://x.test"));
});

test("images are never created; their alt text is shown", () => {
  const root = render("![a cat](https://example.com/cat.png) and ![](https://example.com/x.png)");
  assert.equal(byTag(root, "img").length, 0);
  assert.ok(root.textContent.includes("a cat"));
  assert.ok(root.textContent.includes("https://example.com/x.png"));
});

test("a plain one-line reply is a single paragraph", () => {
  const root = render("Hello there.");
  assert.deepEqual(tags(root), ["P"]);
  assert.equal(root.textContent, "Hello there.");
});

test("hard breaks become <br>, soft breaks keep a newline", () => {
  const root = render("a  \nb\nc");
  assert.equal(byTag(root, "br").length, 1);
  assert.equal(root.textContent, "ab\nc");
});

test("nesting deeper than the limit throws", () => {
  assert.throws(() => render(`${"> ".repeat(MAX_DEPTH + 10)}deep`), /nested too deeply/);
});

/* ---------- chat integration ---------- */

test("chat shows an assistant reply as formatted Markdown", () => {
  const { chat, log } = setup();
  chat.appendAssistant("# Hi\n\n**bold**");
  const text = byClass(log, "msg-text")[0];
  assert.match(text.className, /\bmd\b/);
  assert.equal(byTag(text, "h1")[0].textContent, "Hi");
  assert.equal(byTag(text, "strong")[0].textContent, "bold");
});

test("user messages and errors stay plain text", () => {
  const { chat, log } = setup();
  chat.appendUser("**not bold**");
  chat.appendError("# not a heading");
  assert.equal(byClass(log, "msg-user")[0].textContent, "**not bold**");
  assert.equal(byClass(log, "msg-error")[0].textContent, "# not a heading");
  assert.equal(byTag(log, "strong").length + byTag(log, "h1").length, 0);
});

test("when formatting fails the original text is shown, with footer and star intact", () => {
  const { chat, log, traces } = setup();
  const original = `${"> ".repeat(MAX_DEPTH + 10)}deep **text**`;
  chat.appendAssistant(original, { totalTokens: 3, promptTokens: 1, completionTokens: 2 }, { model: "m1", star: { onToggle: () => true } });
  const text = byClass(log, "msg-text")[0];
  assert.equal(text.textContent, original);
  assert.ok(!/\bmd\b/.test(text.className));
  assert.equal(byTag(text, "blockquote").length, 0);
  assert.equal(byClass(log, "msg-footer").length, 1);
  assert.equal(byClass(log, "msg-star").length, 1);
  assert.equal(traces.find((e) => e.kind === "assistant").text, original);
});

test("trace receives the original Markdown, not the formatted view", () => {
  const { chat, traces } = setup();
  chat.appendAssistant("# Title");
  assert.equal(traces.find((e) => e.kind === "assistant").text, "# Title");
});

test("an empty reply does not fail", () => {
  const { chat, log } = setup();
  chat.appendAssistant("");
  assert.equal(byClass(log, "msg-text")[0].textContent, "");
});
