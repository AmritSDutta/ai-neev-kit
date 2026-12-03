# Requirements: The Kiro theme's haunting

## Introduction

Kiroween is a Halloween hackathon. The owner asked for something special and spooky in the UI, beyond colors, for the Kiro theme only, so the other themes stay professional. The idea chosen: every spooky element marks something the app already does (where a fact comes from, when the user must decide, what is outside data, when a tab is private).

User decisions: Kiro becomes the default theme and keeps its palette; 🎃 before the app names; 👻 only for general knowledge; 💀, 🕯️ and 🦉 placed as proposed; the ward is in, the lantern is left for later; the other themes stay as they are.

## Requirements

1. **Default.** The default theme SHALL be `kiro`: in the shared settings defaults, in `applyTheme`'s fallback for an unknown id, in the `:root` palette, and in the `data-theme` every page starts with. A theme already saved is kept.
2. **Scope.** Every haunting rule SHALL start with `[data-theme="kiro"]`, in `shared/ui/theme.css` and `reader/ontology.css`. The only exception is the plain Skeleton Crew line's layout. No other theme gets a glyph, a glow, or motion from this work.
3. **Headings.** In the Kiro theme, `h1` SHALL get 🎃 (the app names, Topics, the settings titles), `h2` 🕯️, `h3` 🦉, and `h4` nothing. Headings inside a model's reply (`.msg-text`) SHALL get nothing.
4. **Ghost knowledge (Topics).** A relation the page does not state SHALL glow faintly and fade slowly; the five best topics SHALL glow and a selected one more; a faint web of rings and spokes SHALL sit behind the graph. 👻 SHALL mark general knowledge in the details (annotations, general relations) and the legend, and SHALL be used nowhere else. Annotations SHALL get a misty edge.
5. **Summoning circle.** The approval bar SHALL get a dashed rune ring and a pulsing glow.
6. **Cursed scrolls.** A tool result SHALL get a dashed spectral edge. An error result SHALL keep its red edge.
7. **Ward.** WHEN the tab is paused (the pause button's `aria-pressed="true"`) THEN the panel's edge and the pause button SHALL glow. It SHALL not catch clicks.
8. **Skeleton Crew line.** Both settings pages SHALL end with "Built on the ai-neev-kit skeleton · two apps, one shared core" in every theme; the Kiro theme SHALL put 💀 before it.
9. **Accessibility.** Glyphs SHALL come from CSS `content` with empty alternative text. All motion SHALL run only under `prefers-reduced-motion: no-preference`. No haunting rule SHALL change a text color; the new variables (`--ghost`, `--wisp`, `--ward`, `--web`, `--mist`) are glows, defined once, in the Kiro palette.
10. No new file, dependency, font, image, remote resource, or permission. Colors in `reader/ontology.css` stay theme variables. Docs (settings, Topics, both manuals) and DECISIONS SHALL describe it.
