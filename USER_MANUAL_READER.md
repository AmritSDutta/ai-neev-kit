# ai-neev-kit Reader: User Manual

The Reader is a Chrome side panel that answers questions about the page you are reading. It reads the page's text, sends it to an AI model you choose, and shows an answer that points to the parts of the page it used. It can also search the web, and it can save answers as notes.

The Reader only reads. It never changes, clicks, or types into a page. The one thing it adds is a small notice bar at the top of the page while it can see it.

---

## Contents

1. [Before you start](#1-before-you-start)
2. [Install](#2-install)
3. [First-time setup](#3-first-time-setup)
4. [Reading a page](#4-reading-a-page)
5. [The side panel at a glance](#5-the-side-panel-at-a-glance)
6. [Asking questions](#6-asking-questions)
7. [Reading the answer](#7-reading-the-answer)
8. [Asking about a selection](#8-asking-about-a-selection)
9. [Web search](#9-web-search)
10. [Routing: page first, then the web](#10-routing-page-first-then-the-web)
11. [Saved notes](#11-saved-notes)
12. [Settings reference](#12-settings-reference)
13. [Pausing a tab](#13-pausing-a-tab)
14. [Switching tabs](#14-switching-tabs)
15. [What the Reader can and cannot read](#15-what-the-reader-can-and-cannot-read)
16. [Limits](#16-limits)
17. [Privacy and safety](#17-privacy-and-safety)
18. [Troubleshooting](#18-troubleshooting)

---

## 1. Before you start

You need:

- **Google Chrome 116 or later.**
- **An API key for an AI model.** One of:
  - Google Gemini
  - OpenAI
  - Any OpenAI-compatible service (for example a model running on your own computer)

The Reader calls the provider you choose using your own key, so normal charges from that provider apply.

Optional:

- A key for a web search provider (Tavily, Firecrawl, or TinyFish). Tavily also works without a key, with a low free limit.
- A key for the Jev decision model from TypeSafe (from [console.typesafe.ai](https://console.typesafe.ai)). Gemini and OpenAI decision models reuse your main key.

---

## 2. Install

1. Get the Reader folder (or unzip the `reader` package you were given).
2. Open `chrome://extensions` in Chrome.
3. Turn on **Developer mode** (top right).
4. Click **Load unpacked** and select the **reader** folder, the one that contains `manifest.json`.
5. Pin the Reader to your toolbar: click the puzzle-piece icon and then the pin next to **ai-neev-kit reader**. Its icon is an orange tile with an open book and an "R".

The Reader does not ask to read all your websites. It can see a page only after you click its icon on that page.

---

## 3. First-time setup

1. Click the Reader icon in the toolbar. The side panel opens on the right.
2. Click **⚙** (Settings) at the top right of the panel. The settings page opens in a new tab.
3. On the **Language model** tab:
   - Choose a **Provider**: Google Gemini, OpenAI, or OpenAI-compatible.
   - Choose or type the **Model**.
   - Paste your **API key**. Use **Show** to check it.
   - For OpenAI-compatible, enter the **Base URL** of the service, for example `https://host/v1`. Plain `http://` is accepted only for `localhost` or `127.0.0.1`.
4. Click **Test connection**. Wait for a line such as `Google Gemini: OK · 420 ms`.
5. Click **Save**.

**After updating to this version:** settings are now stored under the app's own names, so enter your keys once again. Nothing else changes.

**Save only unlocks after a passing test.** Whenever you change a provider, model, base URL, or key, Save is disabled until **Test connection** passes for that tab. A note next to Save names the tabs still to test. Changing only a checkbox does not need a test.

**Custom services:** if you use an OpenAI-compatible service, Chrome asks you to allow access to that one site when you click **Save**. Accept it, or calls to that service will fail. Clicking Save again asks again.

Your keys are encrypted and stored only on this computer. The Reader and the Agent keep separate settings, so set up each one separately.

You can go back to the page tab at any time. Opening Settings does not clear your conversation.

---

## 4. Reading a page

**Click the Reader icon while you are on the page.** That click opens the panel and gives the Reader permission to read that one tab.

- When you switch to another tab, the panel follows, but it cannot read the new page yet. It says `Click the extension icon to grant page access.` Click the icon again on that tab.
- Permission lasts until you leave or close that page.
- **A notice bar at the top of the web page tells you when the Reader can see it**, for example `👁 The Reader can see this tab (example.com). …`. If there is no bar, the Reader cannot read the page and sends none of its text.
- Before every answer, the Reader reads the page again, so it sees the page as it is now.

---

## 5. The side panel at a glance

| Part | What it is |
| --- | --- |
| **Status line** | Under the title. Shows the page's origin, for example `Tab origin: https://example.com`. |
| **🖍 Clear highlights** | Top right. Appears only while the Reader has highlighted passages on this page. Click it to remove them. See [Finding passages on the page](#finding-passages-on-the-page). |
| **⏸ Pause** | Top right. Stops the Reader seeing this tab until you press **▶**. See [Pausing a tab](#13-pausing-a-tab). |
| **🎨 Theme** | Top right. Pick a color theme. It applies at once and is remembered. **Kiro** is the default and the only one with a Kiroween touch (🎃 and 🕯️ on headings, a glowing ward when the tab is paused, a pulsing ring around approvals). Pick another theme for a plain look. |
| **📝 N** | Top right. How many notes you have saved. Click it to see them on the settings page. |
| **⚙ Settings** | Top right. Opens the settings page. Click it again while the page is open to close it (save first: unsaved changes are lost). |
| **Chat** | Your questions, the answers, and cards for any web searches. |
| **Approval bar** | Appears only when the Reader needs your OK to download a web address. |
| **Page context** | A fold-out section with what the Reader read from the page. |

### Page context

The closed line reads `Page context: <title> (N words)`. Click **↻** at the right end of that line to read the page again now (it is hidden while the tab is paused). Open it to see:

- The page **title**, **address**, **word count**, and how much text you have **selected**.
- **Include my selection**: send the text you select on the page with your question.
- **Route with decision model**: check the page first and search the web only when needed. See [Routing](#10-routing-page-first-then-the-web).

The two checkboxes sit side by side on one row, and both save at once.

If the Reader cannot read the page, the line tells you why, for example `Page context: Click the extension icon to grant page access.`

---

## 6. Asking questions

Type in the box at the bottom of the panel.

- **Enter** sends. **Shift+Enter** starts a new line.
- While an answer is being written, Send is disabled and a thinking indicator shows. Wait for the answer before sending again.
- The Reader remembers the last 15 exchanges on the current tab, so you can ask follow-up questions.

Good questions:

- "Summarize this article in five bullet points."
- "What does the author recommend?"
- "Define the term used in the second section."
- "Is this claim supported anywhere on the page?"
- "Search the web for the latest figures on this." (needs web search)
- "Where does it talk about session disconnects?" (highlights the passages on the page)
- "Where in the page does it mention Company A?" (highlights the passages on the page)

### Finding passages on the page

Ask **where** the page talks about something, and the Reader **highlights the matching passages on the page** in yellow, scrolls to the first one, and tells you what it marked. This is the Reader's main way to show you where something is.

- **It matches by meaning, not by words.** "Where does it talk about session disconnects?" can highlight "the connection was dropped after ten idle minutes" and "you will be signed out automatically", even though neither contains the words you typed. The model reads the page and picks every passage that is about what you asked, then the Reader marks each one.
- **Exact wording is just the simplest case.** If the page uses your exact words, those passages are highlighted too, so a word-for-word search is covered by this feature. You do not need it for that: Chrome's own find (**Ctrl+F**) is the quicker choice when you only want an exact word.
- **Several places at once.** All the passages the model picks are highlighted together. One passage that appears many times is highlighted in up to 5 places.
- **Hidden parts of the page.** If a passage is in a part of the page that is closed right now (a tab, a menu, a collapsed section), the answer says where it is instead of saying it is highlighted. It is marked anyway, so it shows when you open that part. The Reader never opens anything for you.
- **If a passage cannot be marked,** the answer says so. The model has to copy each passage word for word to mark it. If it paraphrases, that passage is not highlighted.
- **Nothing on the page is changed.** The highlight is painted over the text. The page's content and layout stay the same.
- **Clearing.** A new question that finds passages replaces the old highlights. Click **🖍** at the top of the panel to remove them. They also go when you pause the tab, switch to another tab, or the page loads again.
- **What it can miss.** The model decides what counts as a match, so it can miss a passage or include a loosely related one. It only sees about the first 40,000 characters of the page, and cannot mark text in frames embedded in the page, in form fields, or in images.

---

## 7. Reading the answer

**Citations.** Answers point to where they came from:

- `[p1]`, `[p2]`, … are numbered sections of the page.
- `[selection]` is the text you selected.
- Web results are cited by their address.

If the answer is not on the page or in the search results, the Reader is told to say so rather than guess.

**Formatted text.** Answers are shown as formatted text. Headings, bold and italic, lists, code, tables, and links look as the writer meant, instead of showing symbols such as `#` and `**`. Only web links (`http`, `https`) and email links are clickable, and they open in a new tab. Images are not loaded: you see their description instead. If an answer cannot be formatted, you see its original text.

**Source chips.** Small labels above each answer:

| Chip | Meaning |
| --- | --- |
| `Page: <title>` | The page text was available to the model. |
| `Web: example.com` | A web search returned results from this site (up to five sites shown). |
| `Routing: page` or `Routing: web` | The result of the page check, when routing is on. A percentage shows when the provider gives one. |
| `Routing: unavailable` | Routing is on, but the check failed this time. |

A chip says what the model *had*, not what it *used*. The citations show what it used.

**Tool cards.** When the Reader searches the web, a card shows the search and its results. Click it to expand.

**Model and tokens.** Each answer ends with a small line showing who answered and what it cost, for example `✨  gemini-3.8-f…  1,234 tokens (1,000 in / 234 out)`. The icon is the provider: ✨ Gemini, ⚡ OpenAI, 🤖 OpenAI-compatible. Long model names are cut short. Hover over the icon or the model to see both in full. A green `♻️ … cached` pill appears when the provider reused part of the conversation, which is usually cheaper.

---

## 8. Asking about a selection

1. Open **Page context** and make sure **Include my selection** is ticked (it is on by default).
2. Select text on the page.
3. Ask your question, for example "Explain this in plain words."

The answer cites your selection as `[selection]`. Select the text **before** you send the question.

---

### Topics: a glossary and a graph of the page

Topics is optional and off at first. Turn it on in the settings (**Show Topics (analyze the page into a glossary and graph)**), then click **🗺 Analyze topics** at the top of the side panel.

- **Moving between pages.** The settings page and the Topics page both have a switch, centred at the top: **⚙ Settings**, **🗺 Topics**, **📝 Notes**, **✕ Close**. Use it to open your saved graphs without analyzing a page. **✕ Close** closes the page you are on; on the settings page it asks first if you have unsaved changes. While Topics is off, 🗺 Topics is greyed out and its tooltip says `Turn on Topics in Settings`.

- **What it makes.** The 5 to 10 main topics of the page, one sentence from the page for each (the glossary), and a graph of how they relate (is a, part of, causes, uses, requires, contrasts with, or just related). The AI proposes the relations, the way the concepts are related in general. A relation the page states is drawn solid and shows its sentence. One the page does not state is drawn lighter and marked as general knowledge, and it can be wrong. A new browser tab named **Topics** shows the result.
- **What is sent.** The page text goes to your AI provider, once, only when you click (a second time if the first answer cannot be used, or if a decision model is set and rates it low). With a decision model set, the topics, definitions, and relations (never the page) go to it in one request to check the answer. If the answer still cannot be used, you see `The model's answer could not be used. Try again.` The button is greyed out, with the reason as its tooltip, when the tab is paused, no page text was read, or no AI model is set up. **✕** cancels while it works.
- **Side panel tabs.** **Top terms**, **Details**, and **Glossary** are tabs beside the graph. **Details** is open first, and clicking a topic switches to it.
- **Explore.** Drag the background to pan. Use the wheel, the **+** and **−** buttons, or the keyboard to zoom. Click a circle, a top term, or a glossary entry to select it and see its details. Drag a circle to move it. **Select all** and **Clear selection** are there too.
- **Annotate.** Click **Annotate** in the toolbar to get up to 3 short details for every topic (attributes, examples, variants) from the AI's general knowledge. Only the topic names, definitions, and relations are sent, not the page. The details show under the topic in **Details**, marked `General knowledge, not from this page.`, and can be wrong. Click **Save** to keep them. **Cancel** stops it.
- **Deliberation** (called `study` in the code). Select some topics (**Select all** works) and click **Suggest questions and reading**. You get up to 8 questions to explore, each with a **Copy** button (with a decision model set, they are rated for relevance and clarity in one request and shown best first, each with a rating like `good (3/4)`; without one, a grey line says how to set it up), and, if web search is on, links to read about each topic (up to 3 topics, 5 links each). The questions come from the AI, and the links come only from your search provider. Nothing is saved, and clicking a question does nothing but let you copy it. The names of the selected topics are sent to your AI provider and to your search provider.
- **Save.** Click **Save** to keep the graph. Nothing is saved on its own. Saving the same page again replaces the earlier graph. You can keep up to 100 graphs, and **Delete** or **Delete all** removes them. **Delete all** also removes the unsaved analysis.
- **Discard.** An analysis you have not saved stays until the browser fully quits, and the Topics page shows it first, even if it came from another tab or site. Click **Discard** next to **Save** to remove it. Saved graphs are not touched.
- **Privacy.** Saved graphs stay on this device, **unencrypted**. They hold the page title, its address, and sentences from the page, so delete the graph of a private page.
- **Its limits.** The glossary sentences come from the page, but the AI chooses the topics and the relations, so it can name something that is not really a subject (a table of contents, say) or propose a relation that is wrong. The page type words ("is a", "causes") are only detected in English. The page says if no relations were found.
- **Planned, not yet done.** Clearing an unsaved analysis on its own when the tab it came from is paused, goes to another site, or is closed. Until then, use **Discard**.

### Word meanings

Ask "What does *serendipity* mean?" and the assistant looks the word up in a free online dictionary (dictionaryapi.dev). You get its pronunciation, its meanings with examples, and synonyms or opposites. No key or setting is needed.

- Only the word is sent to the dictionary, nothing from the page or your conversation.
- English only.
- If the word is not in the dictionary, the assistant searches the web instead, when web search is on. If it is off, it says the word was not found.

### Calculations

Ask "What is 15% of 2,340?", "Convert 5.08 cm to inches", or "What is the determinant of [-1, 2; 3, 1]?" and the assistant uses a calculator (the free math.js service) instead of guessing. It handles arithmetic, percentages, powers and roots, trigonometry, unit conversions, complex numbers, and matrices. No key or setting is needed.

- Only the expressions are sent to math.js (api.mathjs.org). Do not ask it to calculate with personal data.
- If the calculator is down, the assistant works it out itself and tells you the answer was not checked.

## 9. Web search

Web search lets the Reader look beyond the page.

1. In **Settings**, open the **Web search** tab.
2. Tick **Enable web search tools**.
3. Pick one **Active provider**: Tavily, Firecrawl, or TinyFish.
4. Enter that provider's **API key**.
   - **Tavily** can be left empty. It then runs in a free, rate-limited mode (the badge says `keyless`).
   - Firecrawl and TinyFish need a key.
5. Set **Results per search** (1 to 10, default 5).
6. Click **Test connection**, then **Save**.

Only one provider is active at a time. Keys you entered for the others are kept for later.

### Approving a download

Searching never asks. But if the Reader wants to **download a specific web address** you did not mention, an approval bar shows the address with **Allow once** and **Deny**.

- Addresses on the site you are reading, or ones you typed in your question, do not ask, unless the address has a `?` part (data added to the address) that is not the page's own address or one you typed.
- No answer in 60 seconds counts as Deny.
- A denied download sends nothing.

---

## 10. Routing: page first, then the web

Routing uses a **decision model** to check, before each answer, whether the page actually contains what you asked about.

- **Yes:** the Reader answers from the page (`Routing: page`).
- **No:** the Reader is told to search the web first and cite its sources (`Routing: web`). If web search is off, it says so instead of answering from memory.

The check also says no when your question needs current or outside facts, or when you ask it to search the web.

### Turn it on

1. In **Settings**, open the **Decision model** tab and pick an **Active provider**:

   | Provider | What you need |
   | --- | --- |
   | **Jev** (by TypeSafe) | A TypeSafe API key from [console.typesafe.ai](https://console.typesafe.ai). Paste the full key, not the masked one shown on the dashboard. |
   | **Gemini** | Nothing extra. Uses the Gemini key from the Language model tab. |
   | **OpenAI** | Nothing extra. Uses the OpenAI key from the Language model tab. Decisions always go to api.openai.com. |

2. Click **Test connection**. It asks the question "Does a clear sky appear blue to human eyes mostly?" A pass looks like `Jev (decision model): OK · 300 ms · answered true`.
3. Click **Save**.
4. In the side panel, open **Page context** and tick **Route with decision model**. (Or tick **Route questions with the decision model** in Settings.)
5. For web answers, also turn on [web search](#9-web-search).

Caveats:

- Routing is a hint. The model usually follows it, but not always.
- Each question costs one extra call to the decision provider, and the page text is sent to it.
- If no decision provider is set up, the panel says `No decision model is set up, so routing is skipped.`

### Decision model as a tool

The Decision model tab also has **Expose decision model to the LLM as a tool**. This lets the AI ask the decision model its own yes/no, pick-one, or rating questions. It is separate from routing and not needed for it. The decision model cannot look facts up, so this option rarely helps in the Reader. Leave it off unless you have a reason.

---

## 11. Saved notes

A note is an answer you want to keep, with the page's title and address.

### Save a note

Hover over the answer and click the star (☆) at the right end of its model and token line. It fills in (★), and the **📝** count at the top right goes up. Click the star again to delete that note. A saved note keeps the answer's original text, so the notes list on the settings page shows symbols such as `#` and `**` instead of formatting.

### See your notes

Click **📝 N** at the top right of the panel. The settings page opens at the **Saved notes** section, below the settings. If the settings page is already open, the Reader switches to it.

All notes are listed there, newest first. Click a note to see the page address and the full answer.

### Delete notes

- **Delete** inside a note removes that note.
- **Clear all notes** removes every note after you confirm. **This cannot be undone.**

### Caveats

- Up to **100** notes are kept. Saving the 101st removes the oldest.
- Your question is not saved, only the answer.
- **Notes are not encrypted.** Anyone with access to your Chrome profile can read them. Do not save answers that quote sensitive pages if that matters to you.
- Notes stay on this computer. They are not synced to other devices.
- Removing the Reader, or clearing its data in Chrome, deletes your notes.
- There is no export, search, or edit.

---

## 12. Settings reference

The settings page has three tabs. **Test connection** checks only the tab you are on. **Save** stores all three tabs at once. Saved notes are listed at the bottom of the page.

| Tab | Setting | Default |
| --- | --- | --- |
| Language model | Provider, model, API key, base URL (OpenAI-compatible only) | Google Gemini |
| Language model | **Include the text I select on the page** | On |
| Language model | **Route questions with the decision model** | Off |
| Web search | **Enable web search tools** | Off |
| Web search | Active provider and its key | None |
| Web search | Results per search | 5 |
| Decision model | Active provider and model | None |
| Decision model | **Expose decision model to the LLM as a tool** | Off |

The two checkboxes on the Language model tab are the same as **Include my selection** and **Route with decision model** in the side panel. The color theme is chosen in the side panel, not here.

---

## 13. Pausing a tab

If something private is on the page, such as your bank balance or an email, click **⏸** at the top right of the panel. The Reader stops seeing that tab until you click **▶**.

While paused:

- The Reader does not read the page at all, even if you click its icon.
- You can still ask questions and search the web, but no page text or selection is sent.
- The notice bar on the page goes away.
- A line under the header says `⏸ Paused: the Reader can't see this tab.`

Good to know:

- **It is for this tab only.** Other tabs, and the Agent, are not affected.
- **It stays paused** when you switch tabs, open Settings, or close the panel, until you click **▶**, close the tab, or restart Chrome.
- **It works from now on, not backwards.** Anything sent before you paused has already gone to your AI provider, and earlier answers stay in the chat. Click **Clear chat** in the paused line to forget them.
- Pausing also stops an answer that is being written.

## 14. Switching tabs

The panel follows the tab you are looking at.

When you switch to another web page:

- The conversation is cleared.
- The Reader needs a new click on its icon before it can read the new page.
- An answer still being written is stopped.
- An open approval bar is closed and its request denied.
- Saved notes are kept.

Reloading the same page keeps the conversation.

Switching to the **Settings** tab is the exception. Your conversation stays, and it is still there when you go back. (If you open settings some other way, for example from `chrome://extensions`, switch to it only after it has finished loading.)

---

## 15. What the Reader can and cannot read

The Reader reads the **main text** of the page: the article or main content area if the page has one, otherwise the whole page.

It skips:

- Menus, footers, and sidebars.
- Hidden content.
- Images, charts, video, and text drawn as pictures. **It reads text only.** This also applies to highlighting: it can only mark text.

Caveats:

- **Very long pages are cut.** Only about the first 40,000 characters are sent. The word count in Page context counts the whole page, so it can be higher than what the model sees. For a part further down, select it and ask about the selection.
- **Some pages cannot be read at all:** Chrome's own pages (`chrome://…`), the Chrome Web Store, and anything that is not a normal web page or local file. The panel says `This kind of page cannot be read by extensions.`
- **Pages that load content late** (some web apps) may look empty at first. Wait, then click **↻** on the Page context line.
- **Selections** are limited to about 10,000 characters.

---

## 16. Limits

For each question you ask:

| Limit | Value |
| --- | --- |
| Assistant steps (model calls) | 8. After that the answer ends with `[Stopped after 8 tool steps.]` |
| Web searches or downloads | 10, and about 60,000 characters of results |
| Page text sent | About 40,000 characters |
| Highlighting | Up to 10 passages per answer, 5 places per passage, 50 highlights in all, and 3 highlight requests per question |
| Time to answer an approval | 60 seconds |
| Conversation memory | Last 15 exchanges on this tab |
| Saved notes | 100 |

---

### The notice bar on the page

- It is one line across the top of the page, in your theme's colors with an orange-toned edge.
- Clicks go through it to the page, but it does cover a thin strip at the top.
- It disappears a few seconds after access ends or you close the side panel.
- Only one bar per app. If both apps can see the tab, you see two bars, one above the other.

## 17. Privacy and safety

- **The Reader never changes a page's content.** It has no way to click, type, or submit anything. Its only addition is the notice bar at the top, which sits over the page and goes away on its own.
- It reads a tab **only after you click its icon** on that tab.
- **Saved topic graphs** (only if you turn Topics on and click Save) stay on this device, **unencrypted**, until you delete them.
- **API keys** are encrypted and stored only in this Chrome profile. They are sent only to the provider they belong to.
- **What is sent to your AI provider:** the page text, your selection (if included), your question, the conversation so far, and any search results.
- **What is sent to the dictionary (dictionaryapi.dev):** only the word being looked up.
- **What is sent to the calculator (api.mathjs.org):** only the expressions being calculated.
- **What is sent to your web search provider:** the search terms or web addresses the Reader asks for. The Reader is told never to put page text or your data into a web address.
- **What is sent to your decision provider (routing only):** your question and the page text.
- **The AI can make mistakes.** Check the cited sections, especially for anything important.
- Pages and search results can contain hidden instructions. The Reader tells the AI to ignore them, but no protection is perfect.

---

## 18. Troubleshooting

| Problem | What to do |
| --- | --- |
| The side panel does not open | Pin the Reader to the toolbar, then click its icon. |
| `Page context: Paused` or the answer says the Reader is paused | You paused this tab. Click **▶** at the top right. |
| `Click the extension icon to grant page access.` | Click the Reader icon while that tab is active. Repeat on each new tab. |
| `This kind of page cannot be read by extensions.` | Open a normal web page. Chrome pages and the Web Store cannot be read. |
| `The page returned nothing.` | Click **↻** on the Page context line. Reload the page if it keeps happening. |
| The word count is tiny on a page full of text | The text may be in images, or load late. Wait and click **↻** on the Page context line. |
| `Set up a language model first: open Settings and add an API key.` | Open Settings, enter a key, pass **Test connection**, and click **Save**. |
| **Save** stays greyed out | A changed tab has not passed **Test connection** yet. The note next to Save names it. Fix the value and test again. |
| `Your saved key could not be unlocked. Please enter it again: …` | The stored key cannot be read, for example after the browser cleared its data. Enter the key again and click **Save**. Saving other settings does not erase the old value. |
| `Secure key storage is not available in this browser profile, so keys cannot be saved.` | The browser blocks the storage that holds the encryption key. Use a normal Chrome profile, reload the settings page, and enter the keys again. |
| **Test connection** fails with `401` | The key is wrong or for a different service. For Jev, use a key from console.typesafe.ai. |
| Calls to a custom service fail | You declined Chrome's permission prompt. Click **Save** again and accept it. |
| The answer ignores your selection | Tick **Include my selection**, select the text first, then ask. |
| A passage was not highlighted, or the answer says it was not found | The Reader marks only text it can match word for word. Ask again, or ask for the passage by what it says. Text in frames, form fields, images, or beyond the first 40,000 characters cannot be marked. |
| The answer says something is not on the page, but it is | The page may be longer than the 40,000-character limit. Select the passage and ask about it. |
| No web search happens | Check that **Enable web search tools** is on, a provider is chosen, and (except for Tavily) its key is set. With routing on, look for `Routing: web`. |
| No `Routing:` chip appears | Tick **Route with decision model** and set up a decision provider in Settings. |
| `Routing: unavailable` | The page check failed. Open Settings, run **Test connection** on the Decision model tab, and check the key. |
| `Built-in web tool budget exceeded for this turn.` | Ask a narrower question. |
| `[Stopped after 8 tool steps.]` | Ask a simpler question that needs fewer searches. |
| Tavily errors with `429` | Free keyless mode is rate-limited. Wait, or add a Tavily key. |
| The star does not fill in when clicked | Hover over it to read why. Try again. If it repeats, Chrome's storage may be full. |
| The conversation vanished | You switched to another web page tab, which clears it. Opening Settings does not. |
| Notes are gone | Removing the Reader or clearing its data deletes notes. |
| Changes do not show after an update | On `chrome://extensions`, click **Reload** on the Reader card. |

Privacy and terms: what the Reader sends and stores, and the terms of use, are in [PRIVACY_AND_TERMS.md](https://github.com/AmritSDutta/ai-neev-kit/blob/main/PRIVACY_AND_TERMS.md). Each page links to it at the bottom, after the version number, for example `v1.1.0 | Privacy & Terms`. By downloading, installing or using the Reader, from a store or a GitHub Release, you agree to it.
