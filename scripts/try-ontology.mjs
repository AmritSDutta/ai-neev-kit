// Developer tool: runs the ontology engine on a real page with a real model, so you can judge the result before any UI exists.
// It is not part of the extensions. Keys are read from environment variables only and are never printed or written.
//
// Usage:
//   GEMINI_API_KEY=... node scripts/try-ontology.mjs https://example.com/some-article
//   OPENAI_API_KEY=... node scripts/try-ontology.mjs ./saved-page.html --provider openai --model gpt-4o-mini
//   CUSTOM_API_KEY=... node scripts/try-ontology.mjs ./page.txt --provider custom --base-url http://localhost:11434/v1 --model llama3.2
//   node scripts/try-ontology.mjs ./page.html --code-only        (no model, no key: the code finds the topics itself)
//
// Options: --provider gemini|openai|custom   --model NAME   --base-url URL   --show-reply   --json   --code-only
//
// The page is turned into text with a simple HTML reader. The extension reads the live page with the browser's DOM, so
// the text can differ a little. For the closest result, save the text you want judged to a .txt file and pass that.

import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { analyzePage } from "../shared/ontology/analyze.js";
import { validateRecord } from "../shared/ontology/model.js";
import { sendChat } from "../shared/llm/providers.js";
import { SHARED_DEFAULTS } from "../shared/data/settings.js";

const MAX_TEXT = 40000; // what the extension's page reader keeps
const MAX_HEADINGS = 50;
const MAX_DOWNLOAD = 5 * 1024 * 1024;
const FETCH_TIMEOUT_MS = 20000;

const ENTITIES = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", ndash: "–", mdash: "—", hellip: "…", rsquo: "’", lsquo: "‘", rdquo: "”", ldquo: "“" };

function decodeEntities(text) {
  return text
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => safeChar(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => safeChar(Number(d)))
    .replace(/&([a-z]+);/gi, (m, name) => ENTITIES[name.toLowerCase()] ?? m);
}

function safeChar(code) {
  try {
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : " ";
  } catch {
    return " ";
  }
}

const textOf = (html) => decodeEntities(html.replace(/<[^>]*>/g, " ")).replace(/\s+/g, " ").trim();

/**
 * A page snapshot (`{ title, url, headings, text }`) from HTML, the same shape the extension's page reader returns.
 * It keeps the article or main part when there is one, drops scripts, styles, navigation, footers, and sidebars, and puts
 * each block on its own line. It is a close approximation of the extension's reader, not the same code.
 */
export function htmlToSnapshot(html, url = "") {
  const source = String(html ?? "");
  const title = textOf((/<title[^>]*>([\s\S]*?)<\/title>/i.exec(source) ?? [])[1] ?? "").slice(0, 300);
  let body = source
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<(script|style|noscript|svg|template|nav|footer|aside|head)\b[\s\S]*?<\/\1>/gi, " ");
  const main = /<(article|main)\b[^>]*>([\s\S]*?)<\/\1>/i.exec(body);
  if (main) body = main[2];
  const headings = [...body.matchAll(/<h[1-3]\b[^>]*>([\s\S]*?)<\/h[1-3]>/gi)].map((m) => textOf(m[1]).slice(0, 200)).filter(Boolean).slice(0, MAX_HEADINGS);
  const text = decodeEntities(
    body
      .replace(/\s+/g, " ") // a line break inside a paragraph is not a block end
      .replace(/<\/(p|div|section|article|main|header|li|ul|ol|tr|table|blockquote|pre|h[1-6]|figure|figcaption|dl|dt|dd|form|fieldset|details|summary)>|<br\s*\/?>|<hr\s*\/?>/gi, "\n")
      .replace(/<[^>]*>/g, " "),
  )
    .split("\n")
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .join("\n");
  return { title, url: String(url), headings, text: text.length > MAX_TEXT ? text.slice(0, MAX_TEXT) : text };
}

/** A snapshot from plain text: the first line is the title, and every line is a block. */
export function textToSnapshot(text, url = "") {
  const lines = String(text ?? "").split(/\r?\n/).map((l) => l.replace(/\s+/g, " ").trim()).filter(Boolean);
  const body = lines.join("\n");
  return { title: (lines[0] ?? "").slice(0, 300), url: String(url), headings: [], text: body.length > MAX_TEXT ? body.slice(0, MAX_TEXT) : body };
}

const FLAGS = new Set(["--show-reply", "--json", "--code-only", "--help"]);
const VALUE_OPTIONS = new Set(["--provider", "--model", "--base-url"]);

/** Reads the command line. Returns `{ target, options }` or `{ error }`. */
export function parseArgs(argv) {
  const options = {};
  const positional = [];
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (FLAGS.has(arg)) options[arg.slice(2)] = true;
    else if (VALUE_OPTIONS.has(arg)) {
      const value = argv[++i];
      if (!value || value.startsWith("--")) return { error: `${arg} needs a value.` };
      options[arg.slice(2)] = value;
    } else if (arg.startsWith("--")) return { error: `Unknown option ${arg}.` };
    else positional.push(arg);
  }
  if (options.help) return { options, help: true };
  if (positional.length !== 1) return { error: "Give one page: a URL, or the path of an .html or .txt file." };
  const provider = options.provider;
  if (provider && !["gemini", "openai", "custom"].includes(provider)) return { error: "--provider must be gemini, openai, or custom." };
  return { target: positional[0], options };
}

/** The settings object the chat call expects, from the environment and the options. Returns `{ settings }` or `{ error }`. */
export function settingsFrom(env, options) {
  const settings = { ...SHARED_DEFAULTS };
  let provider = options.provider;
  if (!provider) provider = env.GEMINI_API_KEY ? "gemini" : env.OPENAI_API_KEY ? "openai" : env.CUSTOM_API_KEY ? "custom" : "";
  if (!provider) return { error: "No key found. Set GEMINI_API_KEY, OPENAI_API_KEY, or CUSTOM_API_KEY, or use --code-only." };
  settings.llmProvider = provider;
  if (provider === "gemini") {
    if (!env.GEMINI_API_KEY) return { error: "Set GEMINI_API_KEY." };
    settings.geminiApiKey = env.GEMINI_API_KEY;
    if (options.model) settings.geminiModel = options.model;
  } else if (provider === "openai") {
    if (!env.OPENAI_API_KEY) return { error: "Set OPENAI_API_KEY." };
    settings.openaiApiKey = env.OPENAI_API_KEY;
    if (options.model) settings.openaiModel = options.model;
    if (options["base-url"]) settings.openaiBaseUrl = options["base-url"];
  } else {
    if (!env.CUSTOM_API_KEY) return { error: "Set CUSTOM_API_KEY." };
    if (!options["base-url"]) return { error: "--provider custom needs --base-url." };
    settings.customApiKey = env.CUSTOM_API_KEY;
    settings.customBaseUrl = options["base-url"];
    if (options.model) settings.customModel = options.model;
  }
  return { settings };
}

async function loadSnapshot(target, { fetchImpl, readFileImpl }) {
  if (/^https?:\/\//i.test(target)) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
    try {
      const response = await fetchImpl(target, { signal: controller.signal, redirect: "follow", headers: { "user-agent": "ai-neev-kit try-ontology", accept: "text/html,text/plain" } });
      if (!response.ok) throw new Error(`The page returned HTTP ${response.status}.`);
      const body = (await response.text()).slice(0, MAX_DOWNLOAD);
      return /^\s*<|<html|<body/i.test(body.slice(0, 2000)) ? htmlToSnapshot(body, target) : textToSnapshot(body, target);
    } finally {
      clearTimeout(timer);
    }
  }
  const body = await readFileImpl(target, "utf8");
  const url = pathToFileURL(resolve(target)).href;
  return /\.html?$/i.test(target) || /<html|<body|<article/i.test(body.slice(0, 2000)) ? htmlToSnapshot(body, url) : textToSnapshot(body, url);
}

const clip = (s, n) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

/** The record as plain text for a person to read. */
export function formatRecord(record, { ms } = {}) {
  const lines = [];
  const model = [record.source.provider, record.source.model].filter(Boolean).join("/") || "none";
  lines.push(`Page: ${record.source.title || "(no title)"}`);
  lines.push(`Mode: ${record.source.mode}${record.source.mode === "code" ? " (built without the model)" : ""}   Model: ${model}${ms != null ? `   Time: ${(ms / 1000).toFixed(1)} s` : ""}`);
  lines.push(`Sent to the model: ${record.source.analyzedChars} characters${record.source.truncated ? " (the page was cut)" : ""}   Dropped candidates: ${record.dropped}${record.source.short ? "   SHORT: fewer than 5 topics" : ""}`);
  lines.push("", `Topics (${record.terms.length}):`);
  record.terms.forEach((t, i) => lines.push(`  ${String(i + 1).padStart(2)}. ${t.label}  x${t.count}  score ${t.score}${t.inTitle ? "  [in title]" : ""}`, `      ${clip(t.definition, 160)}`));
  const label = new Map(record.terms.map((t) => [t.key, t.label]));
  lines.push("", `Relations (${record.relations.length}):`);
  if (!record.relations.length) lines.push("  (none)");
  for (const r of record.relations) lines.push(`  ${label.get(r.from)} --${r.type}--> ${label.get(r.to)}  [weight ${r.weight}]`, `      ${clip(r.evidence, 160)}`);
  return lines.join("\n");
}

/**
 * Runs the tool. Everything outside is passed in, so tests can use fakes. Returns the exit code.
 * @param {object} args
 * @param {string[]} args.argv
 * @param {Record<string, string | undefined>} args.env
 */
export async function main({ argv, env, fetchImpl = globalThis.fetch, readFileImpl = readFile, send = sendChat, out = console.log, err = console.error, now = Date.now }) {
  const parsed = parseArgs(argv);
  if (parsed.help) {
    out("Usage: node scripts/try-ontology.mjs <url | file.html | file.txt> [--provider gemini|openai|custom] [--model NAME] [--base-url URL] [--show-reply] [--json] [--code-only]");
    return 0;
  }
  if (parsed.error) {
    err(parsed.error);
    return 2;
  }
  const { target, options } = parsed;

  let settings = {};
  let chat = send;
  if (options["code-only"]) {
    chat = async () => ({ text: "", provider: "", model: "" }); // an empty reply twice, so the code finds the topics itself
  } else {
    const found = settingsFrom(env, options);
    if (found.error) {
      err(found.error);
      return 2;
    }
    settings = found.settings;
  }
  if (options["show-reply"] && !options["code-only"]) {
    const inner = chat;
    chat = async (args) => {
      const reply = await inner(args);
      err(`--- model reply ---\n${reply?.text ?? ""}\n--- end of reply ---`);
      return reply;
    };
  }

  let snapshot;
  try {
    snapshot = await loadSnapshot(target, { fetchImpl, readFileImpl });
  } catch (e) {
    err(`Could not read the page: ${e?.message || e}`);
    return 1;
  }
  if (!snapshot.text.trim()) {
    err("The page has no readable text. Save the text you want judged to a .txt file and pass that.");
    return 1;
  }

  const started = now();
  let record;
  try {
    record = await analyzePage({ snapshot, settings, send: chat });
  } catch (e) {
    // the message of an OntologyError is fixed text; a provider error is already redacted by the chat call
    err(`${e?.name === "OntologyError" ? "" : "Model call failed: "}${e?.message || e}`);
    return 1;
  }
  if (!validateRecord(record)) {
    err("The engine returned a record that does not validate. This is a bug.");
    return 1;
  }
  out(options.json ? JSON.stringify(record, null, 2) : formatRecord(record, { ms: now() - started }));
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main({ argv: process.argv.slice(2), env: process.env }).then((code) => process.exit(code));
}
