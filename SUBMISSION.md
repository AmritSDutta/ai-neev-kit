# Submission

**Project:** ai-neev-kit
**Category:** Skeleton Crew
**Repository:** https://github.com/AmritSDutta/ai-neev-kit (public, MIT license)
**Demo video:** *Not recorded yet. Add the link here before submitting.* The video must run under 3 minutes and show both extensions and the integration toggles (see the script below).

## What it is

A skeleton you can build on: one shared AI library (`shared/`) and two Chrome extensions that use it (`agent/` and `reader/`). The library covers language models, web research, decision models, encrypted settings, WebMCP page-tool discovery, and a chat and settings UI. The extensions differ in permissions, features, and layout. They are not re-skins of each other.

- **agent (WebMCP Explorer)** finds the tools a page registers through WebMCP, lets a model use them, and asks for approval before any tool changes the page. **Check tools** has a model review the page's tools against the current WebMCP standard. The badge shows how many tools a tab offers, and a tab can be paused.
- **reader (Site Reader Assistant)** answers questions about the page you are reading with `[p1]` citations, can search the web, routes a question to the page or the web with a decision model, highlights the passages it talks about, and saves answers as notes. It never changes the page's content.
- **Topics** (in the reader) turns a page into a glossary and a graph of how its main topics relate. The model proposes the relations, and each one is marked as stated on the page or as general knowledge. **Deliberation** suggests questions about the selected topics, ranked by a decision model, and reading links from a web search.

**Why it is a skeleton.** Both apps get their features from the same `shared/` library: the language models (Gemini, OpenAI, OpenAI-compatible), web research (Tavily, Firecrawl, TinyFish), decision models (Jev, Gemini, OpenAI), the dictionary and calculator tools, encrypted settings with one settings page, the chat UI with an approval bar, and page reading. One app acts on a page and the other only reads it, so they differ in permissions, prompts, and layout, not only in look. A third app needs a folder, a manifest, and a few lines of wiring: see [Add a third app on the skeleton](docs/contributing.mdx#add-a-third-app-on-the-skeleton).

## How it uses Kiro

Built with Kiro Web and Kiro CLI. `.kiro/` holds the steering file (`.kiro/steering/project.md`), about 30 specs (the original build spec, then one per feature or bug fix, in `.kiro/specs/`), and two hooks (`.kiro/hooks/build.json` and `test.json`). The Playwright and GitHub CLI powers were used to check pages in a real Chromium page and to run the pull requests. See [`KIRO_USAGE.md`](KIRO_USAGE.md) for how they were used and [`DISCLOSURE.md`](DISCLOSURE.md) for what was written by AI and what third-party services are involved.

## Test it

You need Chrome 116 or later, Node.js 21 or later, and an API key for Gemini or an OpenAI-compatible endpoint.

1. Clone the repository and run `npm install`, `npm run build`, and `npm test`. All tests should pass. Nothing in the test run uses the network or a key.
2. Run `npm start`. Open `http://127.0.0.1:8000/`.
3. In Chrome, open `chrome://extensions`, turn on Developer mode, choose Load unpacked, and select `agent/`. Do the same for `reader/`.
4. In each extension's Settings, choose a language model and enter your key. Use Test connection.
5. **Agent:** open the Agent demo page and click the agent icon. The demo's tools are listed with their origin, and the read-only ones show a badge. Ask "Search the catalog for tents" (runs without a prompt). Ask "Add a note saying hello". An approval bar shows the tool, origin, and arguments. Choose Deny and confirm the page did not change. Ask again and choose Allow once.
6. **Reader:** open the Reader demo page and click the reader icon. Ask a question about the article and look for `[p1]` citations. Select a sentence, ask about it, then turn Include my selection off and ask again. Save an answer as a note.
7. **Integration toggles:** in Settings, turn on web search, pick one provider, and add its key. Ask something that needs the web and look for tool cards. Ask the model to scrape or fetch a page on a site that is not the one you are on: an approval bar lists the full address, and Deny sends nothing. Turn on a decision model and the "expose as a tool" option, or turn on routing in the reader.

## Suggested video outline (under 3 minutes)

1. 0:00 Repository layout: `shared/`, `agent/`, `reader/`, `.kiro/` (15 s).
2. 0:15 Settings: provider, key, one web provider, one decision provider, then the theme selector in the side panel (35 s).
3. 0:50 Agent demo: tool list, read-only call, approval bar with Deny and Allow once (60 s).
4. 1:50 Reader demo: citations, selection toggle, saved note, routing chip (50 s).
5. 2:40 `npm test` passing (15 s).

## Checklist

- [x] Public repository with an MIT license, `agent/`, `reader/`, and `.kiro/`.
- [x] `README.md`, `KIRO_USAGE.md`, `DISCLOSURE.md`, and this file.
- [x] `npm run build`, `npm run check`, and `npm test` pass in CI on every pull request (`dist/` is gitignored, so judges build it in step 1 above).
- [ ] Both extensions loaded in Chrome with no console errors.
- [ ] Demo video recorded and linked above.
