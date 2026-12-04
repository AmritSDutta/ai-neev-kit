# Requirements: More protection in the Privacy and Terms

## Introduction

`PRIVACY_AND_TERMS.md` (spec `privacy-and-terms`) is merged. A review against a checklist of protections for a software maker in India found gaps. The checklist was written for a vendor that sells to business clients and gives an indemnity. This Software is free and open source, the Maintainer gives no indemnity and holds no user data, and users are anonymous individuals. So the checklist is applied here in the direction that fits: the Maintainer gives no indemnity, and the user indemnifies the Maintainer.

This feature changes the wording of the document, its tests and its docs. It changes no code and no behaviour of the extensions.

I am not a lawyer, and the Indian-law points below have not been checked by one. The owner should have the final text reviewed by counsel before a public release or a store submission.

## Decisions by the owner

| # | Decision |
| --- | --- |
| 1 | Governing law is the law of India. The courts at **Kolkata** have exclusive jurisdiction. |
| 2 | The liability cap stays at **zero** (or the smallest amount the law allows). |
| 3 | No acceptance screen. Acceptance is by adding the Software to the browser (installing it), enabling it, or using it. The Chrome Web Store listing text will say so and link the document. |
| 4 | Age: at least 18, or the age of majority where the user lives if higher. |
| 5 | The Digital Personal Data Protection Act, 2023 is named in the user-responsibility clause, "to the extent applicable". |
| 6 | The unofficial-builds, trademark and prompt-injection clauses are added, because each covers a real risk of this product (a fork or repackaged copy, third-party names used on the pages, and pages that try to steer the model). |
| 7 | Spec first, then implementation, in one pull request. |
| 8 | The terms also protect the Maintainer when someone downloads a build from the GitHub Releases page (or the source) and uses it, not only an install from a store. |

Changes to earlier decisions (spec `privacy-and-terms`): decision 2 (governing law) now names India and Kolkata. Decision 7 (acceptance) is now "installing, enabling or using". Decision 8 (age) is now 18 or the age of majority. Nothing else changes.

## Requirements

### 1. Acceptance
1.1 The "In short" list and section 2.1 SHALL say that by downloading the Software, adding it to the browser (from a store, from a GitHub Release, or by loading an unpacked folder), enabling it, or using it, from any source, the user agrees to the document, and that a user who does not agree must not use it and must remove it.
1.3 The document SHALL say that it applies to every version of the Software, including older releases that stay available to download, and that the current version of the document applies from its effective date.
1.4 The release zips written by `npm run package` SHALL carry the legal files at the root of each zip: `LICENSE`, `PRIVACY_AND_TERMS.md` and `THIRD_PARTY_NOTICES.md`, so the terms and licence notices travel with every download. They SHALL NOT change the extension files in the zip.
1.5 `THIRD_PARTY_NOTICES.md` SHALL hold the licence text of each open-source package that is bundled into the extensions, copied from the package, and a test SHALL check that it names each of them.
1.6 The README, `docs/installation.mdx` and `docs/build-and-test.mdx` SHALL say that downloading or loading a build means accepting the document, and `docs/build-and-test.mdx` SHALL give a one-line notice for the release notes of each GitHub Release.
1.7 The existing releases (v0.1.0, v0.2.0, v1.0.0) are not edited by this change, because that changes the repository's public release pages. The owner decides whether to add the notice to them.
1.2 The Chrome Web Store page in the docs SHALL give a one-line listing text that says installing the extension means accepting Privacy & Terms, with the link.

### 2. Intellectual property
2.1 The Terms SHALL say that the Maintainer gives no indemnity of any kind, including for intellectual property, and no warranty that any part is original or free of third-party rights.
2.2 The Terms SHALL say that the code includes open-source components used as they are, and that part of it was written with an AI coding assistant.
2.3 The Terms SHALL say that the user is responsible for the rights in what they put in and in what comes out of a model, and that AI output can resemble existing works.
2.4 The Terms SHALL say that if a claim is made about the Software, the Maintainer may change, remove or stop it at any time without liability. No refund clause is added, because the Software is free.
2.5 A trademarks clause SHALL say that product and service names (Google, Gemini, Chrome, OpenAI, Tavily, Firecrawl, TinyFish, TypeSafe, Jev, math.js, WebMCP, W3C and others) belong to their owners, are used only to say which services the Software can contact, and that the Maintainer is not affiliated with, endorsed or sponsored by them.

### 3. Damages and liability
3.1 The waiver of damages SHALL also name punitive damages, loss of business or business opportunity, loss of goodwill, and business interruption, and SHALL say it applies even if the Maintainer was told the loss could happen.
3.2 The cap SHALL stay at zero, or the smallest amount the law allows.
3.3 The terms SHALL NOT shorten the period in which a claim may be brought.

### 4. Indemnity
4.1 The indemnity SHALL be in addition to, and not limited by, sections 124 and 125 of the Indian Contract Act, 1872, and SHALL cover loss caused by the user's conduct or by anyone acting through the user.
4.2 The Maintainer SHALL be able to choose its own counsel and control the defence and settlement of a claim at the user's cost. The user SHALL tell the Maintainer promptly of a claim the user learns of, cooperate, and not settle or admit anything that affects the Maintainer without the Maintainer's written consent.

### 5. Personal data of others
5.1 The Terms SHALL say that when the user processes other people's personal data with the Software, the user decides why and how, and so is solely responsible for every duty that applies to the person who decides that, including notice, consent, security and breach duties under the Digital Personal Data Protection Act, 2023 (India) and any other law, to the extent applicable.
5.2 The Terms SHALL say that the Maintainer does not process that data, is not the user's processor, and has no logs, and SHALL include the fines, penalties and third-party claims arising from that processing in the user's indemnity.
5.3 Section 1.6 SHALL say the Maintainer is not a data fiduciary, controller or processor of what providers receive or of what the user processes with the Software.
5.4 The document SHALL NOT claim compliance with the DPDP Act, CERT-In directions or any other law or standard.

### 6. Exclusions and new risks
6.1 **Third-party components.** The Maintainer SHALL NOT be responsible for defects, vulnerabilities or breaches in open-source components, the browser, the operating system, the device, other extensions, networks, cloud services, or third-party APIs and their outages.
6.2 **Unofficial versions.** The official sources are the repository at <https://github.com/AmritSDutta/ai-neev-kit>, including its source and its Releases page, and the official store listing if there is one. A modified, repackaged or unofficial copy, or a copy not taken from an official source, SHALL NOT be the Maintainer's. The Maintainer SHALL NOT be responsible for it or for any claim made about it.
6.3 **Untrusted content and prompt injection.** The Terms SHALL say that pages, tool descriptions, tool results and web results are untrusted, can try to steer the model into acting against the user or revealing data, and that the Software reduces but cannot remove this. The user bears this risk.
6.4 **Keys and spend.** The user SHALL set spending limits with each provider, keep keys secret, remove a key they think is exposed, and bear every charge, including charges caused by loops, errors or another person using the key.
6.5 **Experimental status.** The Terms SHALL say that the Software relies on Chrome features, provider APIs and a draft standard (WebMCP) that can change, and can stop working at any time.
6.6 **High-risk use.** The Terms SHALL say that the Software is not designed for use where a failure could cause injury, death or serious financial or legal harm (for example medical, legal, financial, safety-critical or emergency uses), and the user SHALL NOT use it that way.

### 7. General
7.1 **Age.** At least 18 years old, or the age of majority where the user lives, if higher.
7.2 **Business use.** A user who uses the Software for an organisation confirms they have authority to bind it, and the document binds the organisation too.
7.3 **Survival.** The disclaimers, the limits of liability, the indemnity, the user's responsibilities and the governing-law clause SHALL survive the user removing the Software.
7.4 **Governing law and courts.** The law of India governs. The courts at Kolkata, India have exclusive jurisdiction, to the extent the law allows. No arbitration clause is added.
7.5 The document's effective date SHALL be the date of the change.
7.6 Section 1.2 SHALL also say that the Maintainer keeps no logs of use.

### 8. Tests and docs
8.1 `tests/privacy-and-terms.test.mjs` SHALL be updated to the new section numbers and SHALL check every clause above by its key words (Kolkata, laws of India, sections 124 and 125, control of the defence, written consent, prompt injection, spending limits, the DPDP Act, no indemnity of any kind, punitive, goodwill, unofficial, not affiliated, survive, 18 years, authority). It SHALL still forbid claims of compliance, certification or security, and SHALL check that the document does not call the Maintainer the user's processor.
8.2 The test SHALL NOT compare the effective date with today's date.
8.3 `docs/DECISIONS.md`, `docs/chrome-web-store.mdx`, `README.md`, `DISCLOSURE.md` and both user manuals SHALL use "installing or using" where they say how the document is accepted.
8.4 No extension code, manifest, permission or page changes. The only script change is in `scripts/package.mjs`, which adds the three legal files to each zip.
8.5 `tests/scripts.test.mjs` SHALL check that the packaging adds the three files at the root and leaves the extension files unchanged, and the document test SHALL check the new clauses in 1.1 and 1.3.
