# Privacy and Terms

**Effective:** 2026-12-03 · **Contact:** <https://github.com/AmritSDutta/ai-neev-kit/issues>

## In short

- The Software has no servers. The Maintainer collects, receives and stores nothing about you.
- What you type, and the pages you use the Software on, go from your browser to the AI and web services that you choose. Those services act under their own rules, on your own accounts and keys.
- The Software is free, open source and provided as is. AI output can be wrong, and the Agent can act on web pages. You use the Software at your own risk, you are responsible for what you do with it, and, to the maximum extent permitted by law, the Maintainer is not liable for anything that follows.
- By installing or using the Software, you agree to this document. If you do not agree, do not use it, and uninstall it.

---

# Part 1. Privacy

## 1.1 Who and what this covers

- **The Software** means the two Chrome extensions in this repository, WebMCP Explorer (the **Agent**) and Site Reader Assistant (the **Reader**), and the shared code they use.
- **The Maintainer** means Amrit Shankar Dutta, who publishes the Software and is named in the `LICENSE` file.
- **You** means the person who installs or uses the Software.

## 1.2 What the Maintainer collects

Nothing. The Software has no server of its own, no accounts, no analytics, no telemetry, no advertising, no crash reporting and no cloud sync. Nothing is stored in `chrome.storage.sync`. The Maintainer does not receive, collect, store, sell or share anything you enter, any page you read, any key, or anything you do. The Maintainer has no record of what users do and does not know who uses the Software.

## 1.3 What the Software does, by use

**Reader (Site Reader Assistant)**

- It reads the page of the tab you opened it on, after you click the toolbar icon (the `activeTab` permission), unless you paused that tab. It reads the page title, address, headings and text, and the text you selected when that option is on.
- Each time you ask a question, it sends your question, your recent chat and that page content to the language model you selected.
- When web search is on, the model can search the web or fetch a page through the provider you selected. A fetch of an address that is not the page you are on, and that you did not type, asks you first.
- **Topics:** when you click Analyze topics, it sends the page title, its headings and up to a limited amount of its text to your language model, and to your decision provider if you set one. Annotate and Study send topic details, and use web search if it is on.
- **Routing:** if you turn on decision routing, your message and part of the page text go to your decision provider.
- It can mark passages on the page you are reading. It never changes the page.
- You can save an answer as a note, and save a topic graph. These stay on your device.

**Agent (WebMCP Explorer)**

- On `https` pages, `localhost` and loopback addresses, it runs a small script in the page (every frame) to discover the tools that the page registers for AI agents (WebMCP). That script makes no network request. It passes the tool list to the side panel on your device.
- When you chat, it sends your message, the page's tool list and tool results to the language model you selected, and it can run those tools when the model calls them. A tool that can change the page asks you first. A tool that the page itself marks read-only runs without asking: that is the page's own claim, and the Software cannot check it.
- It can read the page text when the model asks for it.
- **Check tools:** when you click it, it sends the page's tool list (names, descriptions, input schemas, hints and origin) to your language model. If web search is on, the model may also fetch the WebMCP standard pages through your search provider.

**Both**

- Each app shows a notice bar at the top of a page when it can see that tab. A page can hide the bar, so it is a courtesy and not a guarantee.
- The model can look up an English word and run a calculation without a key (see 1.4). There is no setting to turn these off.
- A language model can write text that contains links. Opening a link takes you to a site that the Maintainer does not control.

## 1.4 What leaves your device

| Data | Recipient | When |
| --- | --- | --- |
| Your question, recent chat and the page content (and your selection, when on) | The language model provider you selected | Every message you send. In the Agent, also the page's tool list and tool results |
| The same, plus tool arguments and results | The web search or fetch provider you selected | When the model uses a web tool |
| Page text, or topics and relations built from it | Your language model, and the decision provider if you set one | When you click Analyze topics, Annotate or Study, or use routing or the decision tool |
| The page's tool list | Your language model, and your search provider if it fetches the standard pages | When you click Check tools |
| A word | `api.dictionaryapi.dev` | When the model looks a word up. No key |
| Expressions the model wrote | `api.mathjs.org` | When the model calculates. No key |
| Your API key | The provider that the key belongs to, in the request header only | With each request to that provider |

Nothing else is sent anywhere. The Maintainer is not a recipient of any of it.

**Services the Software can contact**

| Service | Host | Used for |
| --- | --- | --- |
| Google Gemini | `generativelanguage.googleapis.com` | Language model, decision model |
| OpenAI | `api.openai.com` | Language model, decision model |
| An OpenAI-compatible endpoint | The address you enter | Language model |
| Tavily | `api.tavily.com` | Web search (its key is optional) |
| Firecrawl | `api.firecrawl.dev` | Web search, page fetch |
| TinyFish | `api.search.tinyfish.ai`, `api.fetch.tinyfish.ai` | Web search, page fetch |
| Jev, by TypeSafe | `api.typesafe.ai` | Decision model |
| Free Dictionary API | `api.dictionaryapi.dev` | Word meanings |
| math.js | `api.mathjs.org` | Calculations |

A service is used only if you select it (and enter its key where one is needed), except the dictionary and calculator, which the model can use whenever you ask about a word or a calculation. For an OpenAI-compatible endpoint, the Reader asks Chrome for permission to reach that address when you save it.

## 1.5 What is stored on your device

| Item | How it is stored | How to delete it |
| --- | --- | --- |
| API keys | Encrypted. The encryption key is non-extractable and kept in the browser | Clear the field and save, or remove the extension |
| Settings | In `chrome.storage.local`, as plain values | Change them, or remove the extension |
| Saved notes (Reader) | In `chrome.storage.local`, not encrypted | Delete them on the settings page, or remove the extension |
| Saved topic graphs (Reader) | In `chrome.storage.local`, not encrypted | Delete them on the Topics page, or remove the extension |
| The last tool check (Agent) | In `chrome.storage.local`, not encrypted | Clear it on the settings page, or remove the extension |
| Per-tab pause state and an unsaved topic graph | In `chrome.storage.session`, until the browser restarts | Close the browser, or remove the extension |

Anyone who can use your browser profile or your computer can read what is stored in it. Removing the extension removes its stored data.

## 1.6 Providers you choose

When data reaches a provider, that provider is responsible for it, under its own terms and privacy policy and your own account and key. The Maintainer does not control these services, is not a controller or processor of the data they receive, and does not see or have access to it. Read their terms before you use them with private data. A provider may keep, log or use what you send, and may charge you for it.

## 1.7 Sensitive pages and personal data

A page you read can hold personal or confidential information, for example on a page where you are logged in. Whatever you ask about, or let a tool read, can be sent to the providers you selected. You decide where to use the Software. Use **Pause** on a tab to stop the Software reading it. Do not use the Software on pages or with data that you do not have the right to share with your providers.

## 1.8 Limited Use (Chrome Web Store)

Data from pages and from you is used only to provide the user-facing features described in this document. It is not sold. It is not used or transferred for personalised advertising, for credit or lending decisions, or to data brokers or other information resellers. No person at the Maintainer reads it, because the Maintainer never receives it. If the Software is published in the Chrome Web Store, its use of information received from Chrome APIs follows the store's Limited Use requirements.

## 1.9 Browser permissions

| Permission | What it is used for |
| --- | --- |
| `sidePanel` | Shows the chat in the browser's side panel. |
| `scripting` | Reads the page you chose, and shows the notice bar on it. The Reader also marks passages. |
| `storage` | Keeps settings, keys, notes, graphs and the last tool check on your device. |
| `activeTab` | Gives access to the tab you opened the extension on, after you click its icon. |

The Agent also runs scripts on `https` pages and loopback addresses, as described in 1.3. The Reader can ask Chrome for access to one custom endpoint address that you enter. Neither extension asks for the `tabs`, `history`, `cookies` or `webRequest` permissions.

## 1.10 Your choices

- Choose or remove any provider, and any key, in Settings.
- Turn web search, decision routing, the decision tool and Topics on or off in Settings.
- Pause a tab, so the Software does not read it.
- Delete notes, graphs and the last tool check.
- Uninstall the Software.

---

# Part 2. Terms

## 2.1 Acceptance

By installing or using the Software, you agree to this document. If you do not agree, do not use the Software and uninstall it.

## 2.2 Licence and status

The code is open source under the MIT licence in `LICENSE`. The Software is provided "as is" and "as available". It was written with an AI coding assistant, has had no independent security review and may contain errors (see `DISCLOSURE.md`). If this document and the MIT licence disagree about the licence of the code, the MIT licence applies.

## 2.3 No warranty

To the maximum extent permitted by law, the Maintainer gives no warranty of any kind, express or implied, including any warranty of merchantability, fitness for a particular purpose, accuracy, reliability, security, availability, or non-infringement.

## 2.4 AI output

A language or decision model can be wrong, incomplete, out of date, biased or unsafe. Its output is not legal, medical, financial or other professional advice. You must check it before you rely on it.

## 2.5 Actions you approve

You are responsible for every action taken through the Software on your behalf. That includes each tool you approve, each tool that a page marks read-only and that therefore runs without asking, and every purchase, message, change, deletion or loss that follows. Do not use the Software for high-risk or irreversible actions without checking them yourself first.

## 2.6 Independent use

You act on your own behalf and at your own risk. Using the Software creates no agency, partnership, joint venture, employment, fiduciary or other relationship between you and the Maintainer. Nothing done through the Software is done by, for or on behalf of the Maintainer, and the Maintainer does not control, monitor or know of your actions. You must not state or suggest that the Maintainer approved, endorsed or took part in anything you do with the Software.

## 2.7 Your responsibilities

You are responsible for your API keys and for every charge made against them, for the content you process, for having the right to process it, for following the terms of every website and service you use with the Software, and for following the laws that apply to you. You must not use the Software to break a law, a site's terms or another person's rights, or to harm anyone.

## 2.8 Third parties

Model, search, decision, dictionary and calculator services, and the websites and tools you use with the Software, are third parties. The Maintainer is not responsible for them, for whether they are available, for what they charge, for what they say, or for what they do with data they receive.

## 2.9 Assumption of risk and limitation of liability

You use the Software at your own risk. To the maximum extent permitted by law, the Maintainer is not liable for any direct, indirect, incidental, special, consequential, exemplary or other loss or damage, including loss of data, profit, money, access or reputation, and including charges made by third parties, that arises from the Software, its output, or your use of it or inability to use it, under any legal theory, even if the Maintainer was told it could happen. Where the law allows a limit on liability, the Maintainer's total liability to you is zero, or the smallest amount the law allows.

## 2.10 Indemnity

You agree to defend, indemnify and hold harmless the Maintainer from any claim, loss, liability, cost and expense (including reasonable legal fees) that arises from your use of the Software, your content, or your breach of this document, of a law, or of another person's rights.

## 2.11 Statutory rights

Nothing in this document removes a right, or limits a liability, that the law does not allow to be removed or limited.

## 2.12 No support, and changes to the Software

There is no support, no service level, no promise of updates and no guarantee of any feature. The Maintainer may change, suspend or stop the Software at any time, without notice.

## 2.13 Age, changes to this document, and general terms

- **Age.** The Software is not for children. You must be old enough to form a binding contract where you live.
- **Changes.** This document can change. The effective date shows the current version, and the current version is the one in the repository's `main` branch at <https://github.com/AmritSDutta/ai-neev-kit/blob/main/PRIVACY_AND_TERMS.md>. If you keep using the Software after a change, you accept the change.
- **Governing law.** This document is governed by the laws applicable at the Maintainer's place of residence, without regard to conflict-of-law rules.
- **General.** If part of this document cannot be enforced, the rest still applies. Not enforcing a right is not a waiver of it. This document and the MIT licence are the whole agreement between you and the Maintainer about the Software.
