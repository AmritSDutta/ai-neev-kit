# Design

## What changes and why

The merged document protects the Maintainer in the common ways (as is, no warranty, risk on the user, a cap of zero, an indemnity). A review found gaps where this product has real exposure: a copy of the code that is not the Maintainer's, pages that try to steer the model, runaway provider charges, other people's personal data, and an indemnity with no control of the defence. The change is wording, tests and docs.

## How the checklist was applied

The checklist assumes a vendor that gives an indemnity to a paying business client. Here the Maintainer gives none, so:

| Checklist item | Applied as |
| --- | --- |
| IP carve-outs, "right to cure" | No indemnity at all, no warranty of originality, and a right to change, remove or stop on any claim. No refund, because there are no fees. |
| Exclude indirect and consequential damages | Already present. Add punitive, business opportunity, goodwill and business interruption. |
| Liability cap | Zero, as the owner chose. |
| DPDP and IT Act | The user, who decides the purpose and means, answers for other people's data. The Maintainer is not a processor, and has no logs. No compliance claim. |
| Open source, third-party APIs, client modifications | Open-source components as is. Third-party services and platforms excluded. Modified and unofficial copies are not the Maintainer's. |
| Notice and control of defence | The direction is reversed: the Maintainer controls the defence and settlement, and the user gives notice, cooperates and does not settle without consent. |
| Indian Contract Act sections 124 and 125 | The indemnity is stated to be in addition to them. |

Not added, on purpose: a processor role (it would create duties and contradict "we collect nothing"), a refund, an IP indemnity, a shortened period for claims (likely ineffective in India, to be confirmed by counsel), and any DPDP or CERT-In compliance claim. The DPDP Rules were notified on 13 November 2025 and most duties start on 13 May 2027, which is why the clause says "to the extent applicable".

## New Part 2 layout

Headings are fixed, because the tests and the links use them.

```
## 2.1 Acceptance
## 2.2 Licence and status
## 2.3 No warranty
## 2.4 AI output
## 2.5 Untrusted content and prompt injection
## 2.6 Actions you approve
## 2.7 Independent use
## 2.8 Your responsibilities
## 2.9 Third parties and open-source components
## 2.10 Modified and unofficial versions
## 2.11 Trademarks and no affiliation
## 2.12 Assumption of risk and limitation of liability
## 2.13 Indemnity
## 2.14 Statutory rights
## 2.15 No support, experimental status, and changes to the Software
## 2.16 Age, business use, changes, survival, and general terms
```

Where each requirement lands:

| Section | Adds |
| --- | --- |
| In short, 2.1 | Acceptance by adding, enabling or using (1.1). |
| 2.2 | No IP indemnity or originality warranty, open-source components, AI-written code (2.1, 2.2). |
| 2.4 | Rights in input and output (2.3). |
| 2.5 (new) | Prompt injection and untrusted content (6.3). |
| 2.6 | Not for high-risk use (6.6). |
| 2.8 | Keys and spend (6.4), personal data of others and the DPDP Act (5.1, 5.2), authority for organisations (7.2 lives in 2.16). |
| 2.9 | Open-source, platform and API exclusions (6.1). |
| 2.10 (new) | Unofficial versions (6.2). |
| 2.11 (new) | Trademarks (2.5). |
| 2.12 | Extra damages words (3.1), cap at zero (3.2). |
| 2.13 | Sections 124 and 125, loss by anyone acting through the user, DPDP fines and claims, notice and control of the defence (4, 5.2). |
| 2.15 | Experimental status (6.5), right to change or remove on any claim (2.4). |
| 2.16 | Age 18 (7.1), business use (7.2), survival (7.3), law of India and Kolkata courts (7.4). |
| 1.2, 1.6 | No logs (7.6), the Maintainer is not a data fiduciary, controller or processor (5.3). |

## Downloads from GitHub Releases

The repository has releases (v0.1.0, v0.2.0, v1.0.0), each with the two zips from `npm run package`. A zip holds only the extension folder, with `manifest.json` at the root. A person who downloads one and loads it unpacked never sees the terms, and receives the MIT-licensed `markdown-it` code without its licence notice. This change closes both gaps:

- **Acceptance** covers downloading, installing, loading an unpacked folder, enabling or using, from any source (1.1), and the document applies to every version, old releases included (1.3).
- **The zips** carry `LICENSE`, `PRIVACY_AND_TERMS.md` and `THIRD_PARTY_NOTICES.md` at the root (1.4). `scripts/package.mjs` reads the three files from the repository root and adds them next to the extension files. Extra files at the root do not change how Chrome loads the extension.
- **`THIRD_PARTY_NOTICES.md`** is written once from the licence files of the bundled packages (`markdown-it` and the packages it brings in), and a test checks that it names each one, so a new bundled library without a notice fails the test.
- **Release notes.** `docs/build-and-test.mdx` gives one line to paste into each release's notes. Old releases are left as they are. Adding the line to them is a one-minute change on GitHub, and I can do it if the owner asks.
- **Official sources** in the unofficial-versions clause are the repository (source and Releases page) and an official store listing. A release downloaded from there is the Maintainer's code, but the same terms apply to it.

## Tests

`tests/privacy-and-terms.test.mjs` changes:

- the heading list follows the new numbering;
- new checks for each clause by its key words (requirement 8.1), and that the document does not call the Maintainer the user's processor;
- the old "old enough to form a binding contract" and "place of residence" checks become "18 years" and "laws of India" and "Kolkata";
- the ban list still forbids compliance claims. Naming the DPDP Act is allowed, and "compliant" and "certified" stay forbidden.

## Risks

| Risk | Handling |
| --- | --- |
| Indian-law wording is not checked by a lawyer | Stated in the document's PR and in `DECISIONS.md`. Counsel should review before a public release or a store submission. |
| A zero cap may be read as illusory | The owner chose it. The statutory-rights clause and "to the maximum extent permitted by law" remain, and `DECISIONS.md` records the trade-off. |
| Naming a law implies it applies | The clause says "to the extent applicable" and assigns the duty to the user. It makes no compliance claim. |
| A one-sided indemnity is read as unfair by a court | Accepted by the owner. It is limited to claims from the user's use, content or breach, and the statutory-rights clause stays. |
| Link-only acceptance is weak evidence of agreement | The owner chose it. It is tightened to installing, enabling or using, and the store listing line states it. A first-run acknowledgement can be added later. |

## Estimate

About 70 lines in the document, 50 in tests, 190 in `THIRD_PARTY_NOTICES.md` (copied licence text), 40 in docs and `DECISIONS.md`, about 10 in `scripts/package.mjs`, and this spec. The extensions' code does not change.
