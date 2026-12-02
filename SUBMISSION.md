# Submission

**Project:** ai-neev-kit
**Category:** Best Skeleton Crew
**Repository:** https://github.com/AmritSDutta/ai-neev-kit (public, MIT license)
**Demo video:** *Not recorded yet. Add the link here before submitting.* The video must run under 3 minutes and show both extensions and the integration toggles (see the script below).

## What it is

A skeleton you can build on: one shared AI library (`shared/`) and two Chrome extensions that use it (`agent/` and `reader/`). The library covers language models, web research, decision models, encrypted settings, WebMCP page-tool discovery, and a chat and settings UI. The extensions differ in permissions, features, and layout. They are not re-skins of each other.

- **agent** finds tools a page registers through WebMCP, lets a model use them, and asks for approval before any tool changes the page.
- **reader** answers questions about the page you are reading with citations, optionally searches the web, and never changes the page.

## How it uses Kiro

Steering (`.kiro/steering/project.md`), one spec (`.kiro/specs/ai-neev-kit/`), and two hooks (`.kiro/hooks/build.json` and `test.json`) are committed. See [`KIRO_USAGE.md`](KIRO_USAGE.md) for how they were used and [`DISCLOSURE.md`](DISCLOSURE.md) for what was written by AI and what third-party services are involved.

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
- [ ] `npm run build` runs cleanly (`dist/` is gitignored, so judges build it in step 1 above).
- [ ] Both extensions loaded in Chrome with no console errors.
- [ ] Demo video recorded and linked above.
