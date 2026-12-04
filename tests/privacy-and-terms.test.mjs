// Spec privacy-and-terms: the Privacy and Terms document stays true to the manifests, every page carries the same link,
// and the store preparation page lists every permission and host. None of these checks compares a date with today's date.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { POLICY_URL, POLICY_LINK, POLICY_FOOTER, stripPolicyLink } from "./policy-link.mjs";

const ROOT = new URL("../", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1");
const read = (path) => readFileSync(join(ROOT, path), "utf8").replace(/\r\n/g, "\n");
const manifests = { agent: JSON.parse(read("agent/manifest.json")), reader: JSON.parse(read("reader/manifest.json")) };
const doc = read("PRIVACY_AND_TERMS.md");
const hostOf = (pattern) => new URL(pattern.replace("*", "x")).hostname;

function walk(dir, out = []) {
  for (const name of readdirSync(join(ROOT, dir))) {
    const rel = `${dir}/${name}`;
    if (name === "dist" || name === "node_modules") continue;
    if (statSync(join(ROOT, rel)).isDirectory()) walk(rel, out);
    else out.push(rel);
  }
  return out;
}

/* ---------- the document against the manifests ---------- */

test("the document names both extensions, every permission, and every host in both manifests", () => {
  for (const [app, m] of Object.entries(manifests)) {
    assert.ok(doc.includes(m.name), `${app}: the manifest name ${m.name}`);
    for (const permission of m.permissions) assert.ok(doc.includes(`\`${permission}\``), `${app}: permission ${permission}`);
    for (const pattern of m.host_permissions) assert.ok(doc.includes(hostOf(pattern)), `${app}: host ${hostOf(pattern)}`);
  }
});

test("both manifests still list the same hosts and permissions, so one document covers both", () => {
  assert.deepEqual([...manifests.agent.permissions].sort(), [...manifests.reader.permissions].sort());
  assert.deepEqual([...manifests.agent.host_permissions].sort(), [...manifests.reader.host_permissions].sort());
});

test("the document has the title, the effective date, the contact, and both parts", () => {
  assert.match(doc, /^# Privacy and Terms$/m);
  assert.match(doc, /\*\*Effective:\*\* \d{4}-\d{2}-\d{2}\b/);
  assert.ok(!Number.isNaN(Date.parse(`${doc.match(/\*\*Effective:\*\* (\d{4}-\d{2}-\d{2})/)[1]}T00:00:00Z`)), "a real calendar date");
  assert.match(doc, /\*\*Contact:\*\* <https:\/\/github\.com\/AmritSDutta\/ai-neev-kit\/issues>/);
  assert.match(doc, /^# Part 1\. Privacy$/m);
  assert.match(doc, /^# Part 2\. Terms$/m);
  assert.match(doc, /Amrit Shankar Dutta/);
  assert.match(read("LICENSE"), /AMRIT SHANKAR DUTTA/, "the party named is the one in the licence");
});

test("the privacy part says what the Maintainer collects, what leaves the device, and what is stored", () => {
  for (const heading of ["## 1.2 What the Maintainer collects", "## 1.3 What the Software does, by use", "## 1.4 What leaves your device", "## 1.5 What is stored on your device", "## 1.6 Providers you choose", "## 1.8 Limited Use (Chrome Web Store)"]) {
    assert.ok(doc.includes(heading), heading);
  }
  assert.match(doc, /does not receive, collect, store, sell or share/);
  assert.match(doc, /no record of what users do/);
  assert.match(doc, /chrome\.storage\.sync/);
  assert.match(doc, /not used or transferred for personalised advertising/);
  assert.match(doc, /credit or lending decisions/);
  assert.match(doc, /data brokers/);
});

test("the terms carry the clauses the owner asked for", () => {
  for (const heading of ["## 2.1 Acceptance", "## 2.3 No warranty", "## 2.4 AI output", "## 2.5 Actions you approve", "## 2.6 Independent use", "## 2.9 Assumption of risk and limitation of liability", "## 2.10 Indemnity", "## 2.11 Statutory rights", "## 2.13 Age"]) {
    assert.ok(doc.includes(heading), heading);
  }
  assert.match(doc, /By installing or using the Software, you agree to this document/);
  assert.match(doc, /maximum extent permitted by law/);
  assert.match(doc, /defend, indemnify and hold harmless the Maintainer/);
  assert.match(doc, /no agency, partnership, joint venture, employment, fiduciary or other relationship/);
  assert.match(doc, /on behalf of the Maintainer/);
  assert.match(doc, /does not control, monitor or know of your actions/);
  assert.match(doc, /old enough to form a binding contract/);
  assert.match(doc, /Nothing in this document removes a right, or limits a liability, that the law does not allow/);
  assert.match(doc, /laws applicable at the Maintainer's place of residence/);
  assert.ok(doc.includes(POLICY_URL), "it names its own current location");
});

test("the document claims no compliance, certification or security", () => {
  for (const banned of [/GDPR/i, /HIPAA/i, /CCPA/i, /SOC ?2/i, /ISO ?27001/i, /\bis compliant\b/i, /\bare compliant\b/i, /\bcertified\b/i, /fully secure/i, /\b100% (?:safe|secure|private)\b/i]) {
    assert.doesNotMatch(doc, banned);
  }
});

test("the document states no inventory counts of tools, tests or providers", () => {
  assert.doesNotMatch(doc, /(?<![\d.])\b\d+\s+(?:tools|tests|providers|themes|hosts|models)\b/i);
});

/* ---------- the link on the pages ---------- */

const PAGES = ["agent/sidebar.html", "reader/sidebar.html", "agent/options.html", "reader/options.html", "reader/ontology.html"];

test("the link is a static anchor on the five pages, once each, opening a new tab safely", () => {
  assert.equal(POLICY_URL, "https://github.com/AmritSDutta/ai-neev-kit/blob/main/PRIVACY_AND_TERMS.md");
  for (const page of PAGES) {
    const html = read(page);
    assert.equal(html.split(POLICY_URL).length - 1, 1, `${page}: the address once`);
    assert.equal(html.split(POLICY_FOOTER).length - 1, 1, `${page}: the footer line, as written`);
    assert.match(POLICY_LINK, /target="_blank" rel="noopener noreferrer"/);
    assert.ok(!/https?:\/\//.test(stripPolicyLink(html)), `${page}: no other remote reference`);
  }
});

test("the link is the last thing in the side panel's app container, and after the skeleton line on the settings pages", () => {
  assert.match(read("agent/sidebar.html"), /<div id="approval" class="approval-host" hidden><\/div>\s*<footer class="legal-line muted">.*<\/footer>\s*<\/div>\s*<script src="dist\/sidebar\.js">/);
  assert.match(read("reader/sidebar.html"), /<\/details>\s*<\/div>\s*<footer class="legal-line muted">.*<\/footer>\s*<\/div>\s*<script src="dist\/sidebar\.js">/);
  for (const page of ["agent/options.html", "reader/options.html"]) {
    assert.match(read(page), /<footer class="skeleton-line muted">Built on the ai-neev-kit skeleton · two apps, one shared core<\/footer>\s*<footer class="legal-line muted">.*<\/footer>\s*<script src="dist\/options\.js">/, page);
  }
  assert.match(read("reader/ontology.html"), /<\/div>\s*<footer class="legal-line muted">.*<\/footer>\s*<script src="dist\/ontology\.js">/);
});

test("no script builds the link, and no extension code reads or stores an acceptance", () => {
  for (const file of [...walk("agent"), ...walk("reader"), ...walk("shared")].filter((f) => f.endsWith(".js"))) {
    const text = read(file);
    assert.doesNotMatch(text, /PRIVACY_AND_TERMS|legal-line/, `${file} does not build or read the link`);
  }
  assert.doesNotMatch(doc, /I agree/i, "no acceptance screen is described");
});

test("the link's style uses theme variables only, sits before the Kiro haunting block, and sets no height", () => {
  const css = read("shared/ui/theme.css");
  const start = css.indexOf(".legal-line {");
  assert.ok(start > 0 && start < css.indexOf("/* ---- The haunting"), "outside the Kiro-only block");
  const block = css.slice(start, css.indexOf("/* ---- The haunting"));
  assert.match(block, /\.legal-line \{[^}]*border-top: 1px solid var\(--border\);/);
  assert.match(block, /\.legal-line a \{\s*color: var\(--link\);/);
  assert.doesNotMatch(block, /#[0-9a-fA-F]{3,8}\b|\brgb|\bhsl|\bheight\b/);
  assert.doesNotMatch(block, /color: var\(--accent\)/);
});

test("the existing skeleton line and the Topics page's start are unchanged", () => {
  for (const page of ["agent/options.html", "reader/options.html"]) {
    assert.match(read(page), /<footer class="skeleton-line muted">Built on the ai-neev-kit skeleton · two apps, one shared core<\/footer>/, page);
  }
  assert.match(read("reader/ontology.html"), /<body data-theme="kiro">\s*<div class="page-switch-row"><nav id="page-switch" class="page-switch"><\/nav><\/div>\s*<div class="topics-app">\s*<header class="topics-bar">/);
});

test("no manifest gained a permission or a host for this feature", () => {
  assert.deepEqual(manifests.agent.permissions, ["sidePanel", "scripting", "storage", "activeTab"]);
  assert.deepEqual(manifests.reader.permissions, ["sidePanel", "scripting", "storage", "activeTab"]);
  assert.equal("web_accessible_resources" in manifests.agent, false);
  assert.equal("web_accessible_resources" in manifests.reader, false);
});

/* ---------- the store preparation page ---------- */

test("the store page lists every permission and host of both manifests, and the policy address", () => {
  const page = read("docs/chrome-web-store.mdx");
  for (const [app, m] of Object.entries(manifests)) {
    for (const permission of m.permissions) assert.ok(page.includes(`\`${permission}\``), `${app}: permission ${permission}`);
    for (const pattern of [...m.host_permissions, ...(m.optional_host_permissions ?? [])]) assert.ok(page.includes(pattern), `${app}: host ${pattern}`);
    for (const cs of m.content_scripts ?? []) for (const match of cs.matches) assert.ok(page.includes(match), `${app}: content script match ${match}`);
  }
  assert.ok(page.includes(POLICY_URL));
  assert.match(page, /Nothing has been submitted/);
  assert.match(page, /^Source: /m);
});

test("the store page is listed in the docs navigation", () => {
  const nav = JSON.parse(read("docs/docs.json")).navigation.groups.flatMap((g) => g.pages);
  assert.ok(nav.includes("chrome-web-store"));
});
