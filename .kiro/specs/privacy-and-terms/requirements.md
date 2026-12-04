# Requirements: Privacy and Terms, linked from both apps

## Introduction

The two extensions send page text, questions and tool results to services the user chooses, can act on web pages through a page's own tools, and keep some data on the user's device. Today this is described in `DISCLOSURE.md`, `docs/security.mdx` and each settings page's notice. There is no single document a user can read and accept, and none that states who carries the risk.

This feature adds one combined document, `PRIVACY_AND_TERMS.md`, written from what the code really does. It states that the Maintainer collects nothing, and that the user carries the risk of using the software, to the maximum extent permitted by law. Each app links to it from the bottom of its side panel and of its settings page. It is also written so it can serve as the privacy policy for a later Chrome Web Store listing, and a short preparation page maps the extensions' permissions and data use to the store's privacy fields.

Nothing changes in how the extensions behave. The change is a document, a link, and tests that keep the document true.

## Decisions by the owner

| # | Decision |
| --- | --- |
| 1 | The party is Amrit Shankar Dutta (as in `LICENSE`), called "the Maintainer". The contact is the repository's GitHub issues page. |
| 2 | Governing law is "the laws applicable at the Maintainer's place of residence". No country or court is named. |
| 3 | One combined file, one link. |
| 4 | The link is on the side panel and on the settings page of each app, and on the Reader's Topics page. (The owner answered "sidepanel and option". The Topics page is also a page of the Reader that handles page data, so it is included. Say if it should be left out.) |
| 5 | The document is written so it can be the privacy policy for the Chrome Web Store, and the preparation page is included. Nothing is submitted. |
| 6 | The user agrees to hold the Maintainer harmless for claims arising from the user's use (an indemnity clause). |
| 7 | The link alone is enough. There is no first-run screen. The terms say that using the software means agreeing to them. |
| 8 | The software is not for children, and the user must be old enough to form a binding contract. |

## Requirements

### 1. The document
1.1 `PRIVACY_AND_TERMS.md` SHALL exist at the repository root, with a title, an effective date (`YYYY-MM-DD`), a **Privacy** part and a **Terms** part, and the contact from decision 1.
1.2 It SHALL be written in plain business English, in the third person ("the Maintainer", "you"), and SHALL define "the Software" as the two extensions in this repository, WebMCP Explorer and Site Reader Assistant, and the shared code they use.
1.3 It SHALL NOT claim compliance with any law, certification or standard, SHALL NOT promise security, accuracy or availability, and SHALL NOT state counts of tools, tests, providers or similar inventory.
1.4 Every statement of fact in the Privacy part SHALL be true of the code at the time of writing. A statement that cannot be checked in the code SHALL be left out.

### 2. Privacy part
2.1 It SHALL say that the Maintainer runs no server for the Software, has no accounts, telemetry, analytics, advertising or cloud sync, and does not receive, collect, store, sell or share any user data.
2.2 It SHALL list what the Software does with data on the user's device, by use case:
- **Reader:** reads the page the user opened it on, after the user clicks the toolbar icon, with the text the user selected when that option is on; answers questions; can search or fetch the web; can mark passages on the page; can build a topic graph from the page text; can save answers as notes.
- **Agent:** runs on `https` pages, `localhost` and loopback addresses, discovers the tools a page registers through WebMCP, lets the model call them, and asks the user before a tool that can change the page runs. A tool the page itself marks read-only runs without asking. It can also read the page text, and review a page's tool list when the user asks.
- **Both:** a word lookup and a calculator that the model can use without a key.
2.3 It SHALL list, as a table, what leaves the device: the data, the recipient, and when. The recipients are the language model provider the user selects (Google Gemini, OpenAI, or an OpenAI-compatible endpoint the user enters), the web search or fetch provider (Tavily, Firecrawl, TinyFish), the decision provider (Jev by TypeSafe, Gemini, OpenAI), `api.dictionaryapi.dev` (the word only), and `api.mathjs.org` (the expressions only). It SHALL say that these services receive data under their own terms and privacy policies, that the Maintainer does not control them, and that the user chooses them.
2.4 It SHALL say that page content can include personal or confidential information (for example on a logged-in page), that what the user asks about or lets a tool read can be sent to the selected providers, and that the user decides where to use the Software.
2.5 It SHALL list what is stored on the device and how: API keys (encrypted with a non-extractable key), settings, saved notes, saved topic graphs and the last tool check result (stored without encryption), and per-tab pause state (kept for the browser session). It SHALL say that the user can delete these in the settings pages, and that removing the extension removes its stored data.
2.6 It SHALL say that no data is stored in `chrome.storage.sync` and none is sent to the Maintainer.
2.7 It SHALL contain a **Limited Use** statement for the Chrome Web Store: data from pages and from the user is used only to provide the user-facing features described in the document; it is not sold; it is not used or transferred for personalised advertising, credit or lending decisions, or to data brokers; and no person at the Maintainer reads it, because the Maintainer never receives it.
2.8 It SHALL say who is responsible for the data once it reaches a provider (the provider, under the user's own account and key), and that the Maintainer is not a controller or processor of it, without citing any specific law.
2.9 It SHALL say that the Maintainer has no record of what users do, and does not know who uses the Software.

### 3. Terms part
3.1 **Acceptance.** Using the Software means accepting the terms. If the user does not agree, the user must not use it and must uninstall it.
3.2 **Licence and status.** The Software is open source under the MIT licence in `LICENSE`. It is provided "as is" and "as available". It was written with an AI coding assistant, has had no independent security review, and may contain errors (see `DISCLOSURE.md`).
3.3 **No warranty.** To the maximum extent permitted by law, the Maintainer disclaims all warranties, express or implied, including merchantability, fitness for a purpose, accuracy, security, availability and non-infringement.
3.4 **AI output.** Output from a language or decision model can be wrong, incomplete, biased or unsafe, and is not professional advice (legal, medical, financial or other). The user must check it before relying on it.
3.5 **Actions.** The user is responsible for every action taken through the Software on the user's behalf, including each tool the user approves, each tool a page marks read-only that therefore runs without asking, and any purchase, message, change or loss that follows. The user must not use the Software for high-risk or irreversible actions without checking them.
3.5a **Independent use.** The user acts on their own behalf and at their own risk. Using the Software creates no agency, partnership, joint venture, employment, fiduciary or other relationship between the user and the Maintainer. Nothing done through the Software is done by, for or on behalf of the Maintainer, and the Maintainer does not control, monitor or know of the user's actions. The user SHALL NOT state or suggest that the Maintainer approved, endorsed or took part in anything the user does with the Software.
3.6 **User responsibilities.** The user is responsible for their API keys and the costs charged for them, for the content they process, for having the right to process it, for following the terms of every website and service they use with the Software, and for following the laws that apply to them. The user must not use the Software to break a law, a site's terms, or someone's rights.
3.7 **Third parties.** Model, search, decision, dictionary and calculator services, websites and their tools are third parties. The Maintainer is not responsible for them, their availability, their charges, their content, or what they do with data they receive.
3.8 **Assumption of risk and limitation of liability.** The user uses the Software at the user's own risk. To the maximum extent permitted by law, the Maintainer is not liable for any direct, indirect, incidental, special, consequential, exemplary or other loss or damage (including lost data, profit, money, access, reputation, or charges from third parties) arising from the Software, its output, or its use or inability to use, whatever the legal theory. Where a limit is allowed, the Maintainer's total liability SHALL be zero (or the smallest amount the law allows).
3.9 **Indemnity.** The user agrees to defend, indemnify and hold harmless the Maintainer from claims, losses and costs arising from the user's use of the Software, the user's content, or the user's breach of these terms or of a law or third party's rights.
3.10 **Statutory rights.** Nothing in the terms removes a right or limits a liability that the law does not allow to be removed or limited.
3.11 **No support.** There is no support, service level, update commitment or guarantee of any feature. The Maintainer may change or stop the Software at any time.
3.12 **Age.** The Software is not for children. The user must be old enough to form a binding contract where they live.
3.13 **Changes.** The document can change. The effective date shows the current version, and continued use after a change means acceptance. The current version is the one on the repository's `main` branch.
3.14 **General.** Governing law (decision 2), severability, no waiver, and that the document is the whole agreement about its subject, together with the MIT licence.
3.15 The terms SHALL be consistent with the MIT licence. Where they conflict about the licence of the code, the MIT licence wins.

### 4. The link
4.1 The side panel of each app (`agent/sidebar.html`, `reader/sidebar.html`) SHALL end with one short line containing a link, **Privacy & Terms**. The settings page of each app (`agent/options.html`, `reader/options.html`) and the Reader's Topics page (`reader/ontology.html`) SHALL show the same link at the bottom.
4.2 The link SHALL go to `https://github.com/AmritSDutta/ai-neev-kit/blob/main/PRIVACY_AND_TERMS.md`, SHALL open in a new tab (`target="_blank"`) with `rel="noopener noreferrer"`, and SHALL be written in the HTML file, not built by script.
4.3 The line SHALL be small and muted, SHALL fit on one line in a narrow side panel, SHALL use theme variables only, and SHALL NOT push the chat input out of view or add a scroll bar to the panel.
4.4 The line SHALL be added next to, not inside, the existing "Built on the ai-neev-kit skeleton" footer on the settings pages, so that line is unchanged.
4.5 On the Topics page the line SHALL be the last element in the body, after the page content and before the script, and the rest of that page SHALL NOT change.
4.6 There SHALL be no first-run screen, no checkbox and no stored flag. No new permission, host permission, script or network request SHALL be added.

### 5. Keeping it true
5.1 A test SHALL check that `PRIVACY_AND_TERMS.md` names every host in both manifests' `host_permissions`, both extensions by their manifest names, and every manifest permission.
5.2 A test SHALL check that it contains the Limited Use statement, the independent-use clause (the words agency, partnership and "on behalf of the Maintainer"), the contact URL, an effective date in `YYYY-MM-DD` form, and the words "maximum extent permitted by law".
5.3 A test SHALL check that the five pages carry the same link, with the attributes in 4.2, and that the URL points at the file in the repository root.
5.4 A test SHALL check that no page script builds the link, and that `shared/` still has no `chrome.*`.
5.5 The tests SHALL NOT compare the effective date with today's date.

### 6. Preparing for the Chrome Web Store
6.1 A docs page, `docs/chrome-web-store.mdx`, SHALL record, for each extension: a one-sentence single-purpose statement; each manifest permission and host with a plain justification; the data-usage answers the store's Privacy practices tab asks for (what is handled, why, and that nothing is sold, used for advertising or credit, or sent to the Maintainer); that no remote code is loaded (all code is bundled); and the privacy policy URL from 4.2.
6.2 The page SHALL list the points a store review is likely to question, so the owner can decide before submitting: the Agent's content script on every `https` page and loopback address; two extensions with several features each, against the single-purpose rule; the broad list of provider hosts; and the optional broad host permission the Reader asks for a custom endpoint.
6.3 The page SHALL say that nothing has been submitted and that the store's dashboard wording and policies change, so the owner must re-check them at submission.
6.4 A test SHALL check that every permission and host in each manifest appears on that page.
6.5 The page SHALL be listed in `docs/docs.json`, and SHALL begin with a `Source:` line.

### 7. Unchanged behaviour
7.1 No code path, setting, permission, request, stored value or UI behaviour changes, apart from the new footer lines.
7.2 `LICENSE` and the existing `DISCLOSURE.md` text are unchanged, except for one pointer sentence in `DISCLOSURE.md` to the new document.

### 8. Documentation
8.1 `README.md` SHALL link to `PRIVACY_AND_TERMS.md`. Both user manuals SHALL end with one sentence and the link.
8.2 `docs/security.mdx` and `docs/DECISIONS.md` SHALL mention the document, and the decisions above SHALL be recorded in `docs/DECISIONS.md`.
8.3 The docs SHALL NOT state exact inventory counts.
