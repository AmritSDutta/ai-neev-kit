# Privacy and Terms

**Effective:** 2026-12-04 · **Contact:** <https://github.com/AmritSDutta/ai-neev-kit/issues>

## In short

- The Software has no servers. The Maintainer collects, receives and stores nothing about you.
- What you type, and the pages you use the Software on, go from your browser to the AI and web services that you choose. Those services act under their own rules, on your own accounts and keys.
- The Software is free, open source and provided as is. AI output can be wrong, and the Agent can act on web pages. You use the Software at your own risk, you are responsible for what you do with it, and, to the maximum extent permitted by law, the Maintainer is not liable for anything that follows.
- By downloading, installing, enabling or using the Software, from any source (a store, a GitHub Release, or the source code), you agree to this document. If you do not agree, do not use it, and remove it.

---

# Part 1. Privacy

## 1.1 Who and what this covers

- **The Software** means the two Chrome extensions in this repository, WebMCP Explorer (the **Agent**) and Site Reader Assistant (the **Reader**), and the shared code they use, in any form: the source code, a build downloaded from a GitHub Release, or an install from a store.
- **The Maintainer** means Amrit Shankar Dutta, who publishes the Software and is named in the `LICENSE` file.
- **You** means the person who installs or uses the Software.

## 1.2 What the Maintainer collects

Nothing. The Software has no server of its own, no accounts, no analytics, no telemetry, no advertising, no crash reporting and no cloud sync. Nothing is stored in `chrome.storage.sync`. The Maintainer does not receive, collect, store, sell or share anything you enter, any page you read, any key, or anything you do. The Maintainer keeps no logs of use, has no record of what users do and does not know who uses the Software.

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

When data reaches a provider, that provider is responsible for it, under its own terms and privacy policy and your own account and key. The Maintainer does not control these services, is not a data fiduciary, controller or processor of the data they receive or of anything you process with the Software, and does not see or have access to it. Read their terms before you use them with private data. A provider may keep, log or use what you send, and may charge you for it.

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

By downloading the Software, adding it to your browser (from a store, from a GitHub Release, or by loading an unpacked folder), enabling it, or using it, from any source, you agree to this document. This document applies to every version of the Software, including older releases that stay available to download. If you do not agree, do not download or use the Software, and remove it.

## 2.2 Licence and status

The code is open source under the MIT licence in `LICENSE`. Open-source packages that are bundled into the extensions keep their own licences, which are in `THIRD_PARTY_NOTICES.md`. The Software is provided "as is" and "as available". It was written with an AI coding assistant, has had no independent security review and may contain errors (see `DISCLOSURE.md`). The Maintainer gives no warranty that any part of it is original or free of third-party rights, and gives no indemnity of any kind, including for intellectual property claims. If this document and the MIT licence disagree about the licence of the code, the MIT licence applies.

## 2.3 No warranty

To the maximum extent permitted by law, the Maintainer gives no warranty of any kind, express or implied, including any warranty of merchantability, fitness for a particular purpose, accuracy, reliability, security, availability, or non-infringement.

## 2.4 AI output

A language or decision model can be wrong, incomplete, out of date, biased or unsafe. Its output is not legal, medical, financial or other professional advice. You must check it before you rely on it. You are responsible for the rights in what you put in and in what comes out, and AI output can resemble existing works.

## 2.5 Untrusted content and prompt injection

Web pages, tool descriptions, tool results and web search results come from sources the Maintainer does not control. They can try to steer the model into acting against you, into revealing data, or into calling tools. The Software treats them as data and asks you before a tool that can change a page runs, which reduces this risk but cannot remove it. You bear that risk, so read each approval, and do not use the Software on pages you do not trust.

## 2.6 Actions you approve

You are responsible for every action taken through the Software on your behalf. That includes each tool you approve, each tool that a page marks read-only and that therefore runs without asking, and every purchase, message, change, deletion or loss that follows. Do not use the Software for high-risk or irreversible actions without checking them yourself first. The Software is not designed or intended for use where a failure could cause injury, death, or serious financial or legal harm, for example medical, legal, financial, safety-critical or emergency uses, and you must not use it that way.

## 2.7 Independent use

You act on your own behalf and at your own risk. Using the Software creates no agency, partnership, joint venture, employment, fiduciary or other relationship between you and the Maintainer. Nothing done through the Software is done by, for or on behalf of the Maintainer, and the Maintainer does not control, monitor or know of your actions. You must not state or suggest that the Maintainer approved, endorsed or took part in anything you do with the Software.

## 2.8 Your responsibilities

- **Keys and charges.** You are responsible for your API keys and for every charge made against them, including charges caused by loops, errors, or another person using a key. Set spending limits with each provider, keep your keys secret, and remove a key that you think is exposed.
- **Content and law.** You are responsible for the content you process, for having the right to process it, for following the terms of every website and service you use with the Software, and for following the laws that apply to you. You must not use the Software to break a law, a site's terms or another person's rights, or to harm anyone.
- **Other people's personal data.** If you use the Software with personal data of other people, you decide why and how it is processed. You are therefore solely responsible for every duty that applies to the person who decides that, including notice, consent, security and breach duties under the Digital Personal Data Protection Act, 2023 (India) and any other law, to the extent applicable. The Maintainer does not process that data, is not your processor, and keeps no logs.

## 2.9 Third parties and open-source components

Model, search, decision, dictionary and calculator services, and the websites and tools you use with the Software, are third parties. The Maintainer is not responsible for them, for whether they are available, for what they charge, for what they say, or for what they do with data they receive. The Software includes open-source components that are provided as they are. The Maintainer is not responsible for defects, vulnerabilities or breaches in those components, in your browser, operating system or device, in other extensions, in networks or cloud services, or in third-party APIs, or for their outages.

## 2.10 Modified and unofficial versions

The MIT licence lets anyone modify and redistribute the code. The official sources of the Software are the repository at <https://github.com/AmritSDutta/ai-neev-kit>, including its source and its Releases page, and the official store listing, if there is one. A copy from anywhere else, and any modified or repackaged copy, is not the Maintainer's. The Maintainer is not responsible for it, for what it does, or for any claim made about it. A copy from an official source is the Maintainer's code, and this document applies to it.

## 2.11 Trademarks and no affiliation

Google, Gemini, Chrome, OpenAI, Tavily, Firecrawl, TinyFish, TypeSafe, Jev, math.js, WebMCP, W3C and other product and service names belong to their owners. They are used only to say which services the Software can contact. The Maintainer is not affiliated with, endorsed by or sponsored by any of them.

## 2.12 Assumption of risk and limitation of liability

You use the Software at your own risk. To the maximum extent permitted by law, the Maintainer is not liable for any direct, indirect, incidental, special, consequential, punitive, exemplary or other loss or damage, including loss of data, profit, money, business or business opportunity, goodwill, access or reputation, business interruption, and charges made by third parties, that arises from the Software, its output, or your use of it or inability to use it, under any legal theory, even if the Maintainer was told it could happen. Where the law allows a limit on liability, the Maintainer's total liability to you is zero, or the smallest amount the law allows.

## 2.13 Indemnity

You agree to defend, indemnify and hold harmless the Maintainer from any claim, loss, liability, fine, penalty, cost and expense (including reasonable legal fees) that arises from your use of the Software, your content, the personal data you process, or your breach of this document, of a law, or of another person's rights, whether the loss is caused by your conduct or by anyone acting through you. This is in addition to, and does not limit, the rights the Maintainer has under sections 124 and 125 of the Indian Contract Act, 1872.

The Maintainer may choose its own counsel and control the defence and settlement of any claim, at your cost. You must tell the Maintainer promptly of any claim you learn of, cooperate with the Maintainer, and not settle or admit anything that affects the Maintainer without its written consent.

## 2.14 Statutory rights

Nothing in this document removes a right, or limits a liability, that the law does not allow to be removed or limited.

## 2.15 No support, experimental status, and changes to the Software

There is no support, no service level, no promise of updates and no guarantee of any feature. The Software is experimental. It relies on Chrome features, provider APIs and a draft standard (WebMCP) that can change or be withdrawn, and it can stop working at any time. The Maintainer may change, suspend or stop the Software at any time, without notice, including if a claim is made about it, and without liability.

## 2.16 Age, business use, changes, survival, and general terms

- **Age.** The Software is not for children. You must be at least 18 years old, or the age of majority where you live if that is higher.
- **Business use.** If you use the Software for a business or other organisation, you confirm that you have authority to bind it, and this document binds it too.
- **Changes.** This document can change. The effective date shows the current version, and the current version is the one in the repository's `main` branch at <https://github.com/AmritSDutta/ai-neev-kit/blob/main/PRIVACY_AND_TERMS.md>. It applies to every version of the Software from its effective date. If you keep using the Software after a change, you accept the change.
- **Survival.** The disclaimers, the limits of liability, the indemnity, your responsibilities and this section stay in force after you stop using or remove the Software.
- **Governing law and courts.** This document is governed by the laws of India. The courts at Kolkata, India have exclusive jurisdiction over any dispute about it or the Software, to the extent the law allows.
- **General.** If part of this document cannot be enforced, the rest still applies. Not enforcing a right is not a waiver of it. This document and the MIT licence are the whole agreement between you and the Maintainer about the Software.
