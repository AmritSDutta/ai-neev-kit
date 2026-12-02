# Bugfix Requirements Document

## Introduction

The docs say, in several places, that the extensions were never run in a real Chrome, for example in the README's Known limits: "The extensions have not been tested in a real Chrome by the author of this change set. The code was exercised with Node tests and fake pages only."

That is wrong. The maintainer loads and uses both extensions in Chrome and has reported real problems from that use (the agent's tab scan, the reader's panel, the Topics graph, the lost OpenAI settings, a Windows test run). The sentences describe what the coding agent could do in its sandbox, at the time it wrote them. That is a fact about one work session. It belongs in the pull request that the session opened, not in the project's documentation, where it reads as a statement about the project and is now false.

**Rule (from the user).** The docs describe the project, not the limits of the tool that edited it. A statement of what was or was not checked goes in the pull request description. The docs may say what is checked automatically (tests, CI), what needs a manual check in Chrome or a live service, and what is an assumption about an outside API, without saying who did or did not do it.

**Found (search over README, manuals, docs/, KIRO_USAGE, SUBMISSION, DISCLOSURE, steering).**

| File | Text | Problem |
| --- | --- | --- |
| `README.md` Known limits | "have not been tested in a real Chrome by the author of this change set … Node tests and fake pages only" | False now, and about a session, not the project |
| `KIRO_USAGE.md` §7 | "Nothing was run in a real browser. … the Chrome behavior of `activeTab`, the side panel, and optional host permissions are untested." | False now |
| `docs/acceptance.mdx` | "'Open' means nobody has checked it yet", "Open, needs Chrome: …", and 14 rows marked **Open in Chrome** | Claims nobody checked them, which is not known and likely false |
| `docs/agent/try-it.mdx`, `docs/reader/try-it.mdx` | "Acceptance status shows which of these checks have been verified in a real browser." | Depends on the acceptance wording above |
| `docs/DECISIONS.md`, entries written by the coding agent | "**Checked in a browser** (headless Chromium …)", "**Not checked:** … the extension in Chrome", "`tests/ui.test.mjs`, which cannot run without `markdown-it` here" | Session notes in a design log |

**Kept as they are (not this problem).**

- Statements about outside services that are assumptions, not about who tested: "Not checked against the live APIs" for Firecrawl and TinyFish response fields, "modelled on Chrome's documented `Tool` interface", the custom endpoint `reasoning_effort` note, "tested by hand by the maintainer (reported 2026-12-01)".
- `KIRO_USAGE.md` §6, which tells the history of how Kiro was used, including what its sandbox blocked. It is a usage report, so the history stays, written in the past tense with a date.
- `.kiro/specs/*`: dated working documents. They keep their "UNVERIFIED" and confirmation steps.
- `docs/contributing.mdx`: "say what you could not check" in a pull request. That is the rule, not a claim.

## Bug Analysis

### Current Behavior (Defect)

1.1 WHEN a reader opens the README THEN the system says the extensions were never tested in a real Chrome, which is false.

1.2 WHEN a reader opens `KIRO_USAGE.md` §7 THEN the system says nothing was run in a real browser and the Chrome behavior is untested, which is false.

1.3 WHEN a reader opens the acceptance page THEN the system says "Open" means nobody has checked an item, and marks the Chrome items as open, although the maintainer checks them in Chrome.

1.4 WHEN a reader opens a decision log entry written by the coding agent THEN the system mixes the design decision with notes about the agent's own session (headless Chromium, stand-ins, a test that could not run "here").

### Expected Behavior (Correct)

2.1 WHEN the README lists its known limits THEN it SHALL NOT say who did or did not test the extensions. The line SHALL be removed. The other known limits (provider formats from the plan, the young WebMCP API, the extra manifest keys) SHALL stay.

2.2 WHEN `KIRO_USAGE.md` §7 describes verification THEN it SHALL say what the tests and CI check automatically, and what depends on Chrome or on live services (manual checks in Chrome, assumed provider fields), without saying that nothing was run in a browser. §6 keeps its dated history.

2.3 WHEN the acceptance page gives a status THEN it SHALL use these kinds only: **Automated** (a test in `tests/`, run by CI), **Manual, in Chrome** (needs the extension loaded in Chrome, with the steps on the try-it pages), **Manual, live service** (needs a real key), and **Owner** (the demo video, a stranger's setup time). It SHALL NOT say whether anyone has done a manual check or claim that nobody has. "Open" and "nobody has checked it yet" SHALL go. The per-item notes about outside APIs (2.6) SHALL stay.

2.4 WHEN the try-it pages point to the acceptance page THEN they SHALL say it shows which checks are automated and which are manual in Chrome.

2.5 WHEN a decision log entry was written by the coding agent THEN its session notes SHALL be removed: "Checked in a browser (headless Chromium …)", "Not checked: … in Chrome", and "cannot run … here" lines. The decision, its reasons, and its known risks SHALL stay. A risk that is about the outside world (for example "a general relation can be wrong", "Gemini's `score` shape follows the owner's example") SHALL stay.

2.6 WHEN the docs state an assumption about an outside API or browser behavior THEN that statement SHALL stay, worded as an assumption about the API, not as a statement about who tested it.

2.7 WHEN the work ships THEN `.kiro/steering/project.md` SHALL get one rule, so future changes follow it: "Docs describe the project. What a change was or was not checked with goes in its pull request description, never in the docs." Nothing else SHALL change: no code and no tests apart from any test that checks the removed wording.

### Unchanged Behavior (Regression Prevention)

3.1 WHEN a pull request is opened THEN its description SHALL CONTINUE TO say what was checked and what was not, plainly.

3.2 WHEN a page documents a real limit of the project (a provider format that is assumed, a young browser API, a fixed cap) THEN it SHALL CONTINUE TO say so.

3.3 WHEN the docs drift test, the docs links, and the acceptance page structure are checked THEN they SHALL CONTINUE TO pass.
