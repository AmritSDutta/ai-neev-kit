# Design

## What changes and why

Users hand the extensions page content and let a model act on pages. The facts about this are spread over several files, and nothing says who carries the risk. This feature adds one reader-friendly document, a link to it at the bottom of five pages, and tests that stop the document from drifting away from the manifests and the code.

The code change is small: five HTML lines, a few CSS rules, and tests. Most of the work is the wording, which is why the wording rules (requirements 1 to 3) are tied to checks wherever a check is possible.

## The document: `PRIVACY_AND_TERMS.md`

Outline. Headings are fixed so tests and links can rely on them.

```
# Privacy and Terms
Effective: YYYY-MM-DD · Contact: <GitHub issues URL>
Short summary (what the Software is, nothing collected, you carry the risk, by using it you agree)

## Part 1. Privacy
1.1 Who we are and what "the Software" means
1.2 What we collect: nothing (no server, accounts, telemetry, ads, sync)
1.3 What the Software does, by use case (Reader, Agent, both)
1.4 What leaves your device (table: data | recipient | when)
1.5 What is stored on your device (table: item | how stored | how to delete)
1.6 Providers you choose (their terms and policies apply; we do not control them)
1.7 Sensitive pages and personal data (your choice where to use it)
1.8 Limited Use statement (Chrome Web Store)
1.9 Your choices (keys, Pause, off switches, delete, uninstall)

## Part 2. Terms
2.1 Acceptance                         2.8 Third parties
2.2 Licence and status                 2.9 Assumption of risk, limitation of liability
2.3 No warranty                        2.10 Indemnity
2.4 AI output                          2.11 Statutory rights
2.5 Actions you approve                2.12 No support, changes to the Software
2.6 Independent use (no agency)        2.13 Age, changes to these terms, general, governing law
2.7 Your responsibilities
```

### Data flow table (1.4), from the code

| Data | Recipient | When |
| --- | --- | --- |
| Your question, the page text (and your selection when that option is on), chat history | The language model provider you selected | Each message you send. In the Agent, also the page tool list and tool results. |
| The same, plus tool arguments and results | The web search or fetch provider you selected | Only when the model uses a web tool. A fetch of an address outside the page and your message asks you first. |
| Page text, or the topics and relations built from it | Your language model, and the decision provider if you set one | Only when you click Analyze topics, Annotate or Study, or use routing or the decision tool. |
| The page's tool list (names, descriptions, schemas, hints, origin) | Your language model, and your search provider if it fetches the WebMCP standard pages | Only when you click Check tools. |
| A word | `api.dictionaryapi.dev` | When the model looks up a word. No key, no off switch. |
| Expressions the model wrote | `api.mathjs.org` | When the model calculates. No key, no off switch. |
| Your API key | The provider it belongs to, in the request header only | With each request to that provider. |

Anything not in the table is not sent anywhere. The Maintainer is not a recipient of any row.

### Stored on the device (1.5)

API keys (encrypted, non-extractable key in IndexedDB); settings; saved notes and saved topic graphs (not encrypted); the last tool check (not encrypted); per-tab pause state and the unsaved topic draft (browser session). Nothing is in `chrome.storage.sync`.

### Wording rules

- Facts in Part 1 are copied from the code or from `docs/security.mdx`, and each is covered by a test where a test can check it (hosts, permissions, extension names).
- Terms use "to the maximum extent permitted by law" for every waiver and limit, and a statutory-rights clause (3.10), because some rights cannot be waived. That is the standard way to make the strongest limit that still holds.
- No claim of compliance with any law or standard, and no security or accuracy promise.
- The limitation of liability sets the cap at zero where the law allows, and says so once, in one place.
- The document is written for a reader who is not a lawyer: short sentences, one idea each, defined terms.

## The link

### Side panels

```html
<footer class="legal-line muted"><a href="https://github.com/AmritSDutta/ai-neev-kit/blob/main/PRIVACY_AND_TERMS.md" target="_blank" rel="noopener noreferrer">Privacy &amp; Terms</a></footer>
```

It is the last child of the app container in `agent/sidebar.html` and `reader/sidebar.html`, after the chat and the approval host, so the chat keeps its space. The panel's CSP is unchanged: an `<a href>` is navigation, not a resource load.

### Settings pages

The same footer is added in `agent/options.html` and `reader/options.html`, right after the existing `<footer class="skeleton-line muted">…</footer>`. That footer is not edited, because `tests/kiro-haunting.test.mjs` pins its exact text.

### Topics page

The same footer is added to `reader/ontology.html` as the last element of the body, after the page's main `</div>` and before the `<script>`. The page's other markup is not touched, so the tests that pin its start (`tests/reader-page-switch.test.mjs`) still hold.

### CSS (`shared/ui/theme.css`, outside the Kiro haunting block)

```css
.legal-line { margin: 0; padding: 4px 12px; font-size: 11px; text-align: center; border-top: 1px solid var(--border); }
.legal-line a { color: var(--link); }
```

Theme variables only. In the side panel the line sits at the bottom of the flex column and does not grow. `.skeleton-line` keeps its own rules.

### No behaviour change

No script is added or changed. There is no flag, screen or checkbox.

## Keeping it true (tests)

New `tests/privacy-and-terms.test.mjs`:

- reads both manifests and checks the document names each `host_permissions` host, each permission, and both manifest names;
- checks the Limited Use statement, the contact URL, an effective date in `YYYY-MM-DD` form, the phrase "maximum extent permitted by law", the indemnity and the age clauses, and the headings above;
- checks the document contains no sentence claiming compliance (a short list of banned phrases such as "GDPR compliant", "HIPAA", "SOC 2", "guarantee");
- checks the five pages (two side panels, two settings pages, the Topics page) carry exactly one link each, with the URL, `target="_blank"` and `rel="noopener noreferrer"`, and that the link is not built by a script;
- checks the existing skeleton footer is unchanged;
- checks `docs/chrome-web-store.mdx` names every permission and host in each manifest, and is listed in `docs/docs.json`.

None of these compares a date with today's date.

## Chrome Web Store preparation page (`docs/chrome-web-store.mdx`)

A page in the docs site, not linked from the extensions. Sections: one single-purpose sentence per extension; a table of permissions and hosts with a plain justification each; the data-usage answers; remote code (none); the privacy policy URL; review risks (requirement 6.2); and "not submitted, re-check the dashboard at submission". Facts it relies on come from the manifests and the document, and the test ties the lists to the manifests.

What is known about the store's rules, from its own pages: a listing needs a privacy policy URL; the policy must match what is declared in the Privacy practices tab; data may only be used for the extension's disclosed single purpose; web browsing activity may be used only for a user-facing feature described to the user; data must not be sold or used for personalised advertising, credit decisions or data brokers. The Limited Use statement in 2.7 is written to that. The dashboard's exact fields change, so the page tells the owner to re-check.

## Risks

| Risk | Handling |
| --- | --- |
| Wording is legally weak or not enforceable everywhere | "Maximum extent permitted by law", a statutory-rights clause, and a recommendation that counsel reviews it before a public release. The document makes no compliance claim. |
| A statement becomes false when code changes | Tests tie hosts, permissions and names to the manifests. A change that adds a host fails the test until the document is updated. |
| The link changes meaning silently (it points to `main`) | The effective date and the changes clause. The document is versioned by git history. |
| The repository is renamed or moved | One URL, written in five HTML files and checked by a test, so a rename is one edit and the test finds every copy. |
| A footer breaks a narrow side panel | One short line, one font size, no wrapping rule needed; checked by a CSS test that it uses variables and does not set a height. |
| A store reviewer questions single purpose or the Agent's wide content script | Listed in the preparation page as decisions for the owner. This feature does not change the extensions. |
| The Maintainer is an individual | The document names the Maintainer as in `LICENSE`. The owner can change the name in one place. |
| Users read "by using it, you agree" as weak acceptance | The owner chose link-only. A first-run acknowledgement can be added later without changing the document. |

## Estimate

| Part | Lines |
| --- | --- |
| `PRIVACY_AND_TERMS.md` | about 190 |
| `docs/chrome-web-store.mdx`, `docs.json` | about 80 |
| Five HTML pages, CSS | about 14 |
| `tests/privacy-and-terms.test.mjs` | about 100 |
| README, DISCLOSURE, manuals, security, DECISIONS | about 25 |

About 400 lines in about 14 files, mostly documentation. No behaviour changes.

## Open points for the owner

- Please have a lawyer review the document before wider or public release, and before a store submission. It is written to be accurate and strong, but it is not legal advice.
- Name a country or court for governing law if you want one. The document currently says "the laws applicable at the Maintainer's place of residence".
- Review the single-purpose wording for each extension before a store submission.
