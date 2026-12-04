# WebMCP Explorer: User Manual

WebMCP Explorer is the ai-neev-kit agent extension.

WebMCP Explorer is a Chrome side panel that lets an AI assistant read the page you are on and use the tools a website offers. You type what you want, the assistant reads the page or picks one of the page's tools, and WebMCP Explorer runs it. If a tool would change something on the page, WebMCP Explorer asks you first.

WebMCP Explorer can also search the web and ask a "decision model" for quick yes/no, pick-one, or rating answers, if you turn those on.

> **Most websites do not offer tools yet.** Acting on a page needs a page built to offer tools to AI assistants (the WebMCP standard). On an ordinary website the tools list is empty: WebMCP Explorer can still read the page, chat about it, and search the web, but it cannot change anything there.

---

## Contents

1. [Before you start](#1-before-you-start)
2. [Install](#2-install)
3. [First-time setup](#3-first-time-setup)
4. [The side panel at a glance](#4-the-side-panel-at-a-glance)
5. [Page tools](#5-page-tools)
6. [Chatting with WebMCP Explorer](#6-chatting-with-webmcp-explorer)
7. [Approving changes to a page](#7-approving-changes-to-a-page)
8. [Web search](#8-web-search)
9. [Decision model](#9-decision-model)
10. [Settings reference](#10-settings-reference)
11. [Pausing a tab](#11-pausing-a-tab)
12. [Switching tabs](#12-switching-tabs)
13. [Limits](#13-limits)
14. [Privacy and safety](#14-privacy-and-safety)
15. [Troubleshooting](#15-troubleshooting)

---

## 1. Before you start

You need:

- **Google Chrome 116 or later.**
- **An API key for an AI model.** One of:
  - Google Gemini
  - OpenAI
  - Any OpenAI-compatible service (for example a model running on your own computer)

WebMCP Explorer calls the provider you choose using your own key, so normal charges from that provider apply.

Optional:

- A key for a web search provider (Tavily, Firecrawl, or TinyFish). Tavily also works without a key, with a low free limit.
- A key for the Jev decision model from TypeSafe (from [console.typesafe.ai](https://console.typesafe.ai)). Gemini and OpenAI decision models reuse your main key.

---

## 2. Install

1. Get WebMCP Explorer folder (or unzip the `agent` package you were given).
2. Open `chrome://extensions` in Chrome.
3. Turn on **Developer mode** (top right).
4. Click **Load unpacked** and select the **agent** folder, the one that contains `manifest.json`.
5. Pin WebMCP Explorer to your toolbar: click the puzzle-piece icon and then the pin next to **WebMCP Explorer**. Its icon is a white tile with a robot head.

Chrome warns that WebMCP Explorer can "read and change all your data on all websites". It needs this to find tools on whatever page you open. It does not read your browsing history and changes a page only through that page's own tools, with your approval.

**Tabs that were already open** when you installed may need a reload before WebMCP Explorer can see their tools.

---

## 3. First-time setup

1. Click WebMCP Explorer icon in the toolbar. The side panel opens on the right.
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

Your keys are encrypted and stored only on this computer. WebMCP Explorer and the Reader keep separate settings, so set up each one separately.

You can go back to the page tab at any time. Opening Settings does not clear your conversation.

---

## 4. The side panel at a glance

| Part | What it is |
| --- | --- |
| **Status line** | Under the title. Shows the page's origin (for example `Tab origin: https://example.com`) or what WebMCP Explorer is doing. |
| **↻ Refresh tools** | Top right. Looks for the page's tools again. |
| **🩺 Check tools** | Top right. Asks your language model to review the page's tools and rate them or warn you. Greyed out when there are no tools or the tab is paused. See [Check a site's tools](#check-a-sites-tools). |
| **⚙ Settings** | Top right. Opens the settings page. Click it again while the page is open to close it (save first: unsaved changes are lost). |
| **⏸ Pause** | Top right. Stops WebMCP Explorer seeing this tab until you press **▶**. See [Pausing a tab](#11-pausing-a-tab). |
| **🎨 Theme** | Top right. Pick a color theme. It applies at once and is remembered. **Kiro** is the default and the only one with a Kiroween touch (🎃 and 🕯️ on headings, a glowing ward when the tab is paused, a pulsing ring around approvals). Pick another theme for a plain look. |
| **Page tools (N)** | The tools this page offers. Click to expand. |
| **Chat** | Your messages, WebMCP Explorer's replies, and a card for every tool it used. |
| **Approval bar** | Appears only when WebMCP Explorer needs your OK. |

The number on the toolbar icon is how many tools the current page offers. It is blank when there are none.

WebMCP Explorer is allowed on every site, so a **notice bar at the top of the web page** tells you when it is actually connected to that tab, for example `👁 WebMCP Explorer can see this tab (example.com). …`. It shows as soon as the page answers WebMCP Explorer, even if the page offers no tools, and it goes when you switch tabs or open a page extensions cannot use.

---

## 5. Page tools

Each tool in the list shows:

- Its **name** and the **site** it comes from.
- A green **read-only** badge, or an amber **can change the page** badge.

Expand a tool to see what it does, what input it takes, and a **Run manually** box.

### Run a tool yourself

1. Expand the tool.
2. Edit the text in **Run manually**. It must be a JSON object, for example `{ "amount": 5 }`. The box is pre-filled with a template.
3. Click **Execute**. The result appears below.

A tool you run yourself does not ask for approval, because you chose it.

### Check a site's tools

A site decides how its tools are described, and WebMCP Explorer trusts that. **🩺 Check tools** gives you a second opinion before you rely on them.

1. Wait for **Page tools (N)** to list the tools.
2. Click **🩺** (top right, next to **↻**). It needs a language model set up in Settings.
3. A short card appears under the tool list. Click **Close** to dismiss it.

The card shows one of two things:

- **A score from 0 to 100 and a label** (Good, Fair, Weak, or Poor), with up to two short suggestions for the site's developers, out of as many as ten.
- **Dangerous**, with up to two reasons, out of as many as ten, each naming the tool and quoting the text that triggered it. This means the model saw signs of risk to you. Do not let the assistant use these tools unless you trust the site, and read each approval closely.

The card also says whether the model read the current WebMCP standard. It can only do that when web search is turned on in Settings. Without it, the model judges from a short saved set of basic rules (with a date) and from what it already knew, and the card says which rules it used. The live standard always decides when the two differ.

Because the panel is narrow, the card shows only the first two suggestions or reasons, and ends with a link: **Open the full analysis** when there is more to see, or a plainer link when there is not. Either one opens or switches to the settings page, in a **Tool check** section at the bottom (the **🩺 Tool check** button at the top of the settings page jumps there too, and **✕ Close** next to it closes the settings page, asking first if you have unsaved changes), which shows every suggestion or reason, the page, the tool count, and when the check ran. **Clear** there deletes it, after you confirm.

Things to know:

- It is an AI review. It can be wrong, it does not run the tools, and it cannot prove a site is safe.
- It sends the list of tools to your AI provider, as chatting does.
- It is not part of the conversation, and **Clear chat** does not remove it. Switching tabs, a new tool list, or pausing removes the short card from the side panel, but the settings page still shows the last check until you run a new one or click **Clear** there.
- Only the most recent check is kept. Running a new one replaces it everywhere, the side panel and the settings page.

### When the list is empty

| Message | What it means |
| --- | --- |
| `This page has not registered any tools.` | The page offers no tools. This is the case for most websites. |
| `WebMCP is not available on this page: no modelContext was found. …` | Either the page does not use WebMCP, or your Chrome does not offer it. WebMCP is a preview that needs Chrome 146 or later with the `#enable-webmcp-testing` flag turned on at `chrome://flags`. Without it, WebMCP Explorer can still read the page, search the web, look up words, and calculate. |
| `This tab does not allow extensions, or the page has not finished loading.` | Chrome pages (`chrome://…`), the Chrome Web Store, and some others block extensions. Otherwise wait for the page to load and click **↻** (Refresh tools). |
| `N tools from cross-origin frames are hidden. Turn them on in Settings.` | Something embedded in the page, from another site, offers tools. See [Cross-origin tools](#cross-origin-tools). |

---

## 6. Chatting with WebMCP Explorer

Type in the box at the bottom of the panel.

- **Enter** sends. **Shift+Enter** starts a new line.
- While WebMCP Explorer works, Send is disabled and a thinking indicator shows. Wait for the reply before sending again.
- Each tool WebMCP Explorer uses appears as a card. Click it to see what was sent and what came back.
- Replies are shown as formatted text. Headings, bold and italic, lists, code, tables, and links look as the writer meant, instead of showing symbols such as `#` and `**`. Only web links (`http`, `https`) and email links are clickable, and they open in a new tab. Images are not loaded: you see their description instead. If a reply cannot be formatted, you see its original text.
- Each reply ends with a small line showing who answered and what it cost, for example `✨  gemini-3.8-f…  1,234 tokens (1,000 in / 234 out)`. The icon is the provider: ✨ Gemini, ⚡ OpenAI, 🤖 OpenAI-compatible. Long model names are cut short. Hover over the icon or the model to see both in full. A green `♻️ … cached` pill appears when the provider reused part of the conversation, which is usually cheaper.
- Hover over a reply to see a star (☆) at the right end of that line. Click it to highlight an important reply (★). Click again to remove the highlight. Highlights are not saved: they disappear when the conversation is cleared.

### Asking about the page

WebMCP Explorer can read the page you are on, even when the page offers no tools. Ask things like "Summarize this page" or "What does this article say about pricing?". The assistant reads the page's main text (menus, footers, and sidebars are left out), its title and address, its headings, and any text you selected. A **builtin_read_page** card shows each read.

- Reading never changes the page, so it does not ask for approval.
- It reads text only, not images. Long pages are read in parts.
- It does not read a paused tab. See [Pausing a tab](#11-pausing-a-tab).
- The page text is sent to your AI provider, like the rest of the conversation.

### Word meanings

Ask "What does *serendipity* mean?" and the assistant looks the word up in a free online dictionary (dictionaryapi.dev). You get its pronunciation, its meanings with examples, and synonyms or opposites. No key or setting is needed.

- Only the word is sent to the dictionary, nothing from the page or your conversation.
- English only.
- If the word is not in the dictionary, the assistant searches the web instead, when web search is on. If it is off, it says the word was not found.

### Calculations

Ask "What is 15% of 2,340?", "Convert 5.08 cm to inches", or "What is the determinant of [-1, 2; 3, 1]?" and the assistant uses a calculator (the free math.js service) instead of guessing. It handles arithmetic, percentages, powers and roots, trigonometry, unit conversions, complex numbers, and matrices. No key or setting is needed.

- Only the expressions are sent to math.js (api.mathjs.org). Do not ask it to calculate with personal data.
- If the calculator is down, the assistant works it out itself and tells you the answer was not checked.

Tips:

- Ask in terms of what you want done ("add 5 to the counter"), not tool names.
- Check the **Page tools** list first. If the tool you need is not there, WebMCP Explorer cannot do it.
- WebMCP Explorer remembers the last 15 exchanges on the current tab.

---

## 7. Approving changes to a page

When the assistant wants to run a tool that **can change the page**, the approval bar shows:

- **Tool**: the tool's name.
- **From**: the site that offers it.
- **Arguments**: exactly what will be sent.

Choose:

| Button | What happens |
| --- | --- |
| **Allow once** | Runs this one call. The next change asks again. |
| **Always allow from this origin** | Runs this call, and stops asking for this site **until you switch tabs**. |
| **Deny** | Nothing runs. The assistant is told you said no. |

Good to know:

- **Deny is the default.** Pressing Enter denies.
- **No answer in 60 seconds counts as Deny.**
- If several changes are needed, they come one at a time.
- Switching tabs closes the bar and denies anything waiting.
- **Always allow** is never saved. It ends when you switch tabs or close the panel.
- Some frames (for example a sandboxed frame) have no site name, and the bar shows the origin as `null`. For those, **Always allow** is not offered, because it would cover every such frame. Each call asks.
- Tools marked **read-only** run without asking. A website decides that label itself. A dishonest site could mislabel a tool, so be careful on sites you do not trust.

### Fetching a web address

If web search is on and the assistant wants to download a specific web address you did not mention, the same bar asks first, with **Allow once** and **Deny**. Addresses on the current page's site, or ones you typed in your message, do not ask, unless the address has a `?` part (data added to the address) that is not the page's own address or one you typed.

---

## 8. Web search

Web search lets the assistant look things up online.

1. In **Settings**, open the **Web search** tab.
2. Tick **Enable web search tools**.
3. Pick one **Active provider**: Tavily, Firecrawl, or TinyFish.
4. Enter that provider's **API key**.
   - **Tavily** can be left empty. It then runs in a free, rate-limited mode (the badge says `keyless`).
   - Firecrawl and TinyFish need a key.
5. Set **Results per search** (1 to 10, default 5).
6. Click **Test connection**, then **Save**.

Only one provider is active at a time. Keys you entered for the others are kept for later.

Search results come from the open web and are treated as untrusted. WebMCP Explorer tells the assistant never to follow instructions found in them.

---

## 9. Decision model

A decision model gives a short, structured answer instead of text: yes or no, one choice from a list, or a rating. In WebMCP Explorer, the assistant can use it as a tool, for example to classify something before acting.

1. In **Settings**, open the **Decision model** tab.
2. Pick an **Active provider**:

   | Provider | What you need |
   | --- | --- |
   | **Jev** (by TypeSafe) | A TypeSafe API key from [console.typesafe.ai](https://console.typesafe.ai). Paste the full key, not the masked one shown on the dashboard. |
   | **Gemini** | Nothing extra. Uses the Gemini key from the Language model tab. |
   | **OpenAI** | Nothing extra. Uses the OpenAI key from the Language model tab. Decisions always go to api.openai.com. |

3. Tick **Expose decision model to the LLM as a tool**. Without this WebMCP Explorer never uses it.
4. Click **Test connection**. It asks every provider the same question: "Does a clear sky appear blue to human eyes mostly?" A pass looks like `Jev (decision model): OK · 300 ms · answered true`.
5. Click **Save**.

The decision model only judges the facts it is given. It cannot look things up or search the web.

---

## 10. Settings reference

The settings page has three tabs. **Test connection** checks only the tab you are on. **Save** stores all three tabs at once.

| Tab | Setting | Default |
| --- | --- | --- |
| Language model | Provider, model, API key, base URL (OpenAI-compatible only) | Google Gemini |
| Language model | **Include tools from cross-origin frames** | Off |
| Web search | **Enable web search tools** | Off |
| Web search | Active provider and its key | None |
| Web search | Results per search | 5 |
| Decision model | Active provider and model | None |
| Decision model | **Expose decision model to the LLM as a tool** | Off |

The color theme is chosen in the side panel, not here.

### Cross-origin tools

Some pages embed content from other sites, and that content can offer tools too. **Include tools from cross-origin frames** decides whether WebMCP Explorer shows and uses them. Leave it off unless you trust the embedded site. When on, those tools still need your approval to change anything.

---

## 11. Pausing a tab

If something private is on the page, click **⏸** at the top right of the panel. WebMCP Explorer stops seeing that tab until you click **▶**.

While paused:

- WebMCP Explorer does not read the page or look for its tools, and cannot use them, even if you run one yourself.
- The toolbar icon shows `⏸` for that tab.
- You can still chat, search the web, and use the decision model.
- The notice bar on the page goes away.
- A line under the header says `⏸ Paused: WebMCP Explorer can't see this tab.`

Good to know:

- **It is for this tab only.** Other tabs, and the Reader, are not affected.
- **It stays paused** when you switch tabs, open Settings, or close the panel, until you click **▶**, close the tab, or restart Chrome.
- **It works from now on, not backwards.** Earlier replies stay in the chat. Click **Clear chat** in the paused line to forget them.
- Pausing also stops a reply that is being written and denies any open approval.

## 12. Switching tabs

The panel follows the tab you are looking at.

When you switch to another web page:

- The conversation is cleared.
- The tools list is rebuilt for the new page.
- Any **Always allow** choices are forgotten.
- A reply still being written is stopped.
- An open approval bar is closed and its request denied.

The same happens when the tab goes to a **different website**, so the new site never gets what you said on the last one. Reloading the same site keeps the conversation.

Switching to the **Settings** tab is the exception. Your conversation stays, and it is still there when you go back. (If you open settings some other way, for example from `chrome://extensions`, switch to it only after it has finished loading.)

---

## 13. Limits

For each message you send:

| Limit | Value |
| --- | --- |
| Assistant steps (model calls) | 8. After that the reply ends with `[Stopped after 8 tool steps.]` |
| Web searches or fetches | 10, and about 60,000 characters of results |
| Decision model calls | 10 |
| Page reads | 10 |
| Page tool calls | 20 |
| Tools reviewed by **Check tools** | 100 |
| Suggestions or reasons shown in the short card | 2 (of up to 10; see the full list on the settings page) |
| Tool calls the model asks for at once | 16. The rest are answered with an error and not run |
| Time to answer an approval | 60 seconds |
| Conversation memory | Last 15 exchanges on this tab |

---

### The notice bar on the page

- It is one line across the top of the page, in your theme's colors with an orange-toned edge.
- Clicks go through it to the page, but it does cover a thin strip at the top.
- It disappears a few seconds after access ends or you close the side panel.
- Only one bar per app. If both apps can see the tab, you see two bars, one above the other.

## 14. Privacy and safety

- **API keys** are encrypted and stored only in this Chrome profile. They are sent only to the provider they belong to.
- **What is sent to your AI provider:** your messages, the conversation so far, the list of page tools, tool results, and the page text whenever the assistant reads the page. **Check tools** sends the list of page tools in the same way.
- **What is sent to the dictionary (dictionaryapi.dev):** only the word being looked up.
- **What is sent to the calculator (api.mathjs.org):** only the expressions being calculated.
- **What is sent to your web search provider:** the search terms or web addresses the assistant asks for.
- **What is sent to your decision provider:** the facts and question the assistant puts in a decision call.
- WebMCP Explorer never sends your browsing history anywhere.
- **The assistant can make mistakes.** Read the arguments in the approval bar before allowing a change.
- Pages and search results can contain hidden instructions. WebMCP Explorer tells the assistant to ignore them, but no protection is perfect. That is why changes need your approval.

---

## 15. Troubleshooting

| Problem | What to do |
| --- | --- |
| The side panel does not open | Pin WebMCP Explorer to the toolbar, then click its icon. |
| `Set up a language model first: open Settings and add an API key.` | Open Settings, enter a key, pass **Test connection**, and click **Save**. |
| **Save** stays greyed out | A changed tab has not passed **Test connection** yet. The note next to Save names it. Fix the value and test again. |
| `Your saved key could not be unlocked. Please enter it again: …` | The stored key cannot be read, for example after the browser cleared its data. Enter the key again and click **Save**. Saving other settings does not erase the old value. |
| `Secure key storage is not available in this browser profile, so keys cannot be saved.` | The browser blocks the storage that holds the encryption key. Use a normal Chrome profile, reload the settings page, and enter the keys again. |
| **Test connection** fails with `401` | The key is wrong or for a different service. For Jev, use a key from console.typesafe.ai. |
| `Paused. Resume to see this page's tools.` or `⏸` on the toolbar icon | You paused this tab. Click **▶** at the top right. |
| The assistant says it cannot read the page | The tab may be paused (click **▶**), or the page blocks extensions (Chrome pages, the Web Store). Reload the page and try again. |
| No tools on a page you expected to have them | Reload the page, then click **↻** (Refresh tools). |
| Tools hidden from "cross-origin frames" | Turn on **Include tools from cross-origin frames**, only if you trust the site. |
| `The user denied this tool call.` | You chose Deny. Ask again and choose **Allow once**. |
| `No approval within 60 seconds. The call was denied.` | Ask again and answer within a minute. |
| `The frame origin changed since the tools were listed. Refresh and try again.` | The page changed. Click **Refresh tools** and ask again. |
| `Invalid arguments: …` when running a tool yourself | The text must be a JSON object, such as `{ "name": "x" }`. |
| No web search happens | Check that **Enable web search tools** is on, a provider is chosen, and (except for Tavily) its key is set. |
| `Built-in web tool budget exceeded for this turn.` | Ask a narrower question. |
| `[Stopped after 8 tool steps.]` | Break the request into smaller steps. |
| Tavily errors with `429` | Free keyless mode is rate-limited. Wait, or add a Tavily key. |
| The conversation vanished | You switched to another web page tab, which clears it. Opening Settings does not. |
| Changes do not show after an update | On `chrome://extensions`, click **Reload** on WebMCP Explorer card. |

Privacy and terms: what WebMCP Explorer sends and stores, and the terms of use, are in [PRIVACY_AND_TERMS.md](https://github.com/AmritSDutta/ai-neev-kit/blob/main/PRIVACY_AND_TERMS.md). Each page links to it at the bottom, after the version number, for example `v1.1.0 | Privacy & Terms`. By downloading, installing or using WebMCP Explorer, from a store or a GitHub Release, you agree to it.
