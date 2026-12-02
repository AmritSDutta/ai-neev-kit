# Requirements: the Kiro theme

## Introduction

Both apps offer a set of color themes, chosen from the side panel's theme selector. The user asked to turn the **Mono** theme into a **Kiro** theme, in both apps, with Kiro's brand purple **`#7c3aed`** (the brand purple named in the theming contract of Kiro's own KiroCrew repository).

User decisions: rename Mono to Kiro; accent `#7c3aed`. Assumptions: the theme stays dark, like Kiro's interface; no migration, since nothing was released (a stored `mono` reads as the default theme once).

## Requirements

1. WHEN the theme list is shown THEN it SHALL list **Kiro** (id `kiro`) where Mono was, and Mono SHALL be gone from both apps.
2. WHEN the Kiro theme is applied THEN the pages SHALL use a dark, purple-tinted palette: a near-black violet background, violet-tinted surfaces and borders, light lavender text, and `#7c3aed` as the accent, with white text on accent fills (5.7:1). It SHALL be a dark theme for the browser (`color-scheme: dark`).
3. WHEN text or a muted label is drawn on the Kiro background or surfaces THEN its contrast SHALL be at least 4.5:1 (text, muted, danger, ok, warn).
4. WHEN a stored theme is `mono` THEN it SHALL read as the default theme (`aurora`), as any unknown theme does today. No migration.
5. WHEN the work ships THEN the docs that name the themes (`docs/settings.mdx`, `docs/DECISIONS.md`) SHALL say Kiro instead of Mono, and the tests that use `mono` SHALL use `kiro`. Only theme variables in the stylesheet; no new dependency or permission.

## Known limit (to raise with the user)

`#7c3aed` is a deep purple. On the dark background it reaches about 3.4:1, under the 4.5:1 that normal text needs. It is fine for buttons, borders, focus rings and graph fills. Where the accent is a text color (links in replies, the saved-note star, Study and Check tools links) it is harder to read. A lighter tint of the same purple for those uses (for example `#a78bfa`, 7.2:1) would need one more theme variable, which is a larger change. Not done unless the user asks.
