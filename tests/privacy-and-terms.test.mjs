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

test("the terms carry the clauses the owner asked for, under fixed headings", () => {
  const headings = [
    "## 2.1 Acceptance", "## 2.2 Licence and status", "## 2.3 No warranty", "## 2.4 AI output", "## 2.5 Untrusted content and prompt injection",
    "## 2.6 Actions you approve", "## 2.7 Independent use", "## 2.8 Your responsibilities", "## 2.9 Third parties and open-source components",
    "## 2.10 Modified and unofficial versions", "## 2.11 Trademarks and no affiliation", "## 2.12 Assumption of risk and limitation of liability",
    "## 2.13 Indemnity", "## 2.14 Statutory rights", "## 2.15 No support, experimental status, and changes to the Software",
    "## 2.16 Age, business use, changes, survival, and general terms",
  ];
  assert.deepEqual(doc.split("\n").filter((l) => /^## 2\./.test(l)), headings);
  assert.ok(doc.includes(POLICY_URL), "it names its own current location");
  assert.match(doc, /maximum extent permitted by law/);
  assert.match(doc, /Nothing in this document removes a right, or limits a liability, that the law does not allow/);
});

test("acceptance covers a download, a store install, a GitHub Release, an unpacked folder, and use, from any source", () => {
  const summary = doc.slice(doc.indexOf("## In short"), doc.indexOf("# Part 1."));
  assert.match(summary, /By downloading, installing, enabling or using the Software, from any source \(a store, a GitHub Release, or the source code\), you agree to this document/);
  const clause = doc.slice(doc.indexOf("## 2.1 Acceptance"), doc.indexOf("## 2.2 "));
  for (const part of ["By downloading the Software", "from a store, from a GitHub Release, or by loading an unpacked folder", "enabling it, or using it, from any source", "you agree to this document", "every version of the Software, including older releases that stay available to download", "remove it"]) {
    assert.ok(clause.includes(part), part);
  }
  assert.doesNotMatch(doc, /I agree/i, "no acceptance screen is described");
  assert.match(doc, /in any form: the source code, a build downloaded from a GitHub Release, or an install from a store/);
});

test("the risk is on the user: as is, no indemnity or originality warranty, independent use, a cap of zero, and the damages waiver", () => {
  assert.match(doc, /provided "as is" and "as available"/);
  assert.match(doc, /gives no warranty that any part of it is original or free of third-party rights, and gives no indemnity of any kind, including for intellectual property claims/);
  assert.match(doc, /no agency, partnership, joint venture, employment, fiduciary or other relationship/);
  assert.match(doc, /on behalf of the Maintainer/);
  assert.match(doc, /does not control, monitor or know of your actions/);
  const liability = doc.slice(doc.indexOf("## 2.12 "), doc.indexOf("## 2.13 "));
  for (const word of ["punitive", "exemplary", "business opportunity", "goodwill", "business interruption", "loss of data, profit", "even if the Maintainer was told it could happen"]) assert.ok(liability.includes(word), word);
  assert.match(liability, /total liability to you is zero, or the smallest amount the law allows/);
  assert.doesNotMatch(doc, /within (?:one|two|\d+) (?:year|month|day)s? (?:of|after)|time.?bar|period of limitation/i, "no shortened period for claims");
});

test("the indemnity names sections 124 and 125, covers fines and other people's data, and leaves the defence with the Maintainer", () => {
  const clause = doc.slice(doc.indexOf("## 2.13 "), doc.indexOf("## 2.14 "));
  for (const part of ["defend, indemnify and hold harmless the Maintainer", "fine, penalty", "the personal data you process", "anyone acting through you", "sections 124 and 125 of the Indian Contract Act, 1872", "in addition to, and does not limit",
    "choose its own counsel and control the defence and settlement", "at your cost", "tell the Maintainer promptly of any claim", "cooperate", "not settle or admit anything that affects the Maintainer without its written consent"]) {
    assert.ok(clause.includes(part), part);
  }
});

test("other people's personal data: the user answers under the DPDP Act to the extent applicable, and the Maintainer is not a processor", () => {
  assert.match(doc, /Digital Personal Data Protection Act, 2023 \(India\) and any other law, to the extent applicable/);
  assert.match(doc, /The Maintainer does not process that data, is not your processor, and keeps no logs/);
  assert.match(doc, /is not a data fiduciary, controller or processor of the data they receive or of anything you process with the Software/);
  assert.match(doc, /keeps no logs of use/);
  assert.doesNotMatch(doc, /the Maintainer (?:is|acts as|will act as) (?:your|the user's|a) (?:data )?processor/i, "the Maintainer never calls itself a processor");
  assert.doesNotMatch(doc, /CERT-In/i, "no CERT-In claim");
});

test("the new risks are covered: prompt injection, keys and spend, high-risk use, unofficial copies, trademarks, third parties, experimental status", () => {
  assert.match(doc, /steer the model into acting against you, into revealing data, or into calling tools/);
  assert.match(doc, /reduces this risk but cannot remove it/);
  assert.match(doc, /Set spending limits with each provider, keep your keys secret, and remove a key that you think is exposed/);
  assert.match(doc, /charges caused by loops, errors, or another person using a key/);
  assert.match(doc, /not designed or intended for use where a failure could cause injury, death, or serious financial or legal harm/);
  const unofficial = doc.slice(doc.indexOf("## 2.10 "), doc.indexOf("## 2.11 "));
  assert.ok(unofficial.includes("the repository at <https://github.com/AmritSDutta/ai-neev-kit>, including its source and its Releases page"));
  assert.match(unofficial, /A copy from anywhere else, and any modified or repackaged copy, is not the Maintainer's/);
  assert.match(unofficial, /A copy from an official source is the Maintainer's code, and this document applies to it/);
  assert.match(doc, /not affiliated with, endorsed by or sponsored by any of them/);
  for (const name of ["Google", "Gemini", "Chrome", "OpenAI", "Tavily", "Firecrawl", "TinyFish", "TypeSafe", "Jev", "math.js", "WebMCP", "W3C"]) assert.ok(doc.slice(doc.indexOf("## 2.11 "), doc.indexOf("## 2.12 ")).includes(name), name);
  assert.match(doc, /open-source components that are provided as they are/);
  assert.match(doc, /draft standard \(WebMCP\) that can change or be withdrawn/);
  assert.match(doc, /including if a claim is made about it, and without liability/);
});

test("age is 18, business use binds the organisation, the key terms survive, and the law of India with the courts at Kolkata governs", () => {
  assert.match(doc, /at least 18 years old, or the age of majority where you live if that is higher/);
  assert.match(doc, /you confirm that you have authority to bind it, and this document binds it too/);
  assert.match(doc, /\*\*Survival\.\*\* The disclaimers, the limits of liability, the indemnity, your responsibilities and this section stay in force after you stop using or remove the Software/);
  assert.match(doc, /governed by the laws of India\. The courts at Kolkata, India have exclusive jurisdiction/);
  assert.doesNotMatch(doc, /place of residence/, "the earlier governing-law wording is gone");
  assert.doesNotMatch(doc, /arbitrat/i, "no arbitration clause");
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

/* ---------- third-party notices and the legal files that travel in a zip ---------- */

const lock = JSON.parse(read("package-lock.json"));
// installed with markdown-it, but only for its command-line tool: not bundled into the extensions
const NOT_BUNDLED = new Set(["argparse"]);

test("THIRD_PARTY_NOTICES.md names every runtime package that is bundled, with its licence text", () => {
  const notices = read("THIRD_PARTY_NOTICES.md");
  const runtime = Object.entries(lock.packages)
    .filter(([path, meta]) => path.startsWith("node_modules/") && !meta.dev && !meta.devOptional && !meta.peer)
    .map(([path]) => path.replace(/^node_modules\//, ""))
    .filter((name) => !name.includes("/node_modules/"));
  assert.ok(runtime.includes("markdown-it"), "the runtime dependency is found in the lock file");
  for (const name of runtime) {
    if (NOT_BUNDLED.has(name)) continue;
    assert.match(notices, new RegExp(`^## ${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")} \\d`, "m"), `${name} has a notice`);
  }
  assert.ok(!/^## argparse /m.test(notices), "argparse is not bundled, so it has no notice");
  assert.match(notices, /Permission is hereby granted, free of charge/);
  assert.match(notices, /Redistribution and use in source and binary forms/);
});

test("the legal files exist at the repository root, and the manifest-root files are untouched by them", () => {
  for (const name of ["LICENSE", "PRIVACY_AND_TERMS.md", "THIRD_PARTY_NOTICES.md"]) assert.ok(read(name).length > 100, name);
  for (const app of ["agent", "reader"]) assert.ok(!["LICENSE", "PRIVACY_AND_TERMS.md", "THIRD_PARTY_NOTICES.md"].some((n) => walk(app).includes(`${app}/${n}`)), `${app} has none of the legal files, so a zip can add them at its root`);
});

test("the docs tell a person who downloads a build that they accept the terms, and give the release-notes line", () => {
  const line = `By downloading, installing or using this build, you agree to the Privacy and Terms: ${POLICY_URL}`;
  assert.ok(read("docs/build-and-test.mdx").includes(line), "the release-notes line");
  assert.match(read("docs/build-and-test.mdx"), /## Publishing a release/);
  assert.match(read("docs/installation.mdx"), /By downloading a build from there, or from anywhere else, loading it, or using it, you agree to the \[Privacy and Terms\]/);
  assert.match(read("docs/chrome-web-store.mdx"), /By installing this extension you agree to the Privacy and Terms: /);
  assert.match(read("README.md"), /downloading, installing or using the extensions, from a store, a GitHub Release or the source/);
});

/* ---------- the version, just before "Privacy & Terms": "v1.1.0 | Privacy & Terms" ---------- */

import { showVersion } from "../shared/ui/version.js";
import { FakeDocument } from "./dom-fake.mjs";

const SCRIPTS = { "agent/sidebar.html": "agent/sidebar.js", "reader/sidebar.html": "reader/sidebar.js", "agent/options.html": "agent/options.js", "reader/options.html": "reader/options.js", "reader/ontology.html": "reader/ontology.js" };

test("showVersion writes v<version> from the manifest with textContent, and writes nothing it cannot read", () => {
  const span = () => new FakeDocument().createElement("span");
  const node = span();
  assert.equal(showVersion({ ext: { runtime: { getManifest: () => ({ version: "1.1.0" }) } }, node }), true);
  assert.equal(node.textContent, "v1.1.0");
  for (const ext of [undefined, {}, { runtime: {} }, { runtime: { getManifest: () => ({}) } }, { runtime: { getManifest: () => ({ version: 110 }) } },
    { runtime: { getManifest: () => ({ version: "<img src=x>" }) } }, { runtime: { getManifest: () => ({ version: "1.1.0 beta" }) } }, { runtime: { getManifest: () => { throw new Error("gone"); } } }]) {
    const empty = span();
    assert.equal(showVersion({ ext, node: empty }), false);
    assert.equal(empty.textContent, "", "an unreadable version leaves the span empty, so no bar is drawn");
  }
  assert.equal(showVersion({ ext: { runtime: { getManifest: () => ({ version: "1.1.0" }) } }, node: null }), false);
});

test("the footer on all five pages has an empty version span before the link, and each page's script fills it", () => {
  for (const [page, script] of Object.entries(SCRIPTS)) {
    const html = read(page);
    assert.ok(html.includes(POLICY_FOOTER), `${page}: the footer, as written`);
    assert.match(html, /<footer class="legal-line muted"><span id="app-version" class="app-version"><\/span><a href=/, `${page}: the empty span comes first`);
    const js = read(script);
    assert.match(js, /import \{ showVersion \} from "\.\.\/shared\/ui\/version\.js";/, script);
    assert.equal(js.split('showVersion({ ext: chrome, node: document.getElementById("app-version") });').length - 1, 1, `${script}: one call`);
  }
});

test("the bar between the version and the link is drawn by CSS only while the version is there, and is not read aloud", () => {
  const css = read("shared/ui/theme.css");
  assert.match(css, /\.app-version:not\(:empty\)::after \{\s*content: " \| " \/ "";\s*\}/);
  assert.ok(css.indexOf(".app-version:not(:empty)") < css.indexOf("/* ---- The haunting"), "outside the Kiro-only block");
  const source = read("shared/ui/version.js");
  assert.doesNotMatch(source.replace(/\/\/.*$/gm, ""), /innerHTML|\bchrome\.|" \| "/, "text only, no chrome.*, and no bar in the text");
  assert.match(source, /node\.textContent = `v\$\{version\}`;/);
});

test("both manifests keep a plain x.y.z version, so the footer can always show it", () => {
  for (const [app, m] of Object.entries(manifests)) assert.match(m.version, /^\d+\.\d+\.\d+$/, app);
  assert.equal(manifests.agent.version, manifests.reader.version, "both extensions carry the same version");
});
