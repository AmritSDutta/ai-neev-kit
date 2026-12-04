# Design: Tic-Tac-Toe compact status row and live move

## Markup (`tictactoe/sidebar.html`)

The `.ttt-actions` block, the `#marks` and `#status` paragraphs, and the `.ttt-scores` block become one `<div class="ttt-row">` above `#board`, holding in order: `#status`, `#marks`, `#new-game`, `#scores`, `#reset-scores`. Below it, `<div class="ttt-live-row">` holds `<p id="live" role="status" aria-live="polite">` and `#retry`. The bottom `.ttt-notice` paragraph is deleted.

## CSS (`tictactoe/app.css`)

`.ttt-row` is `display: flex; flex-wrap: wrap; align-items: center; gap: var(--gap)`. Text items do not shrink below their content (`white-space: nowrap`), so the row wraps between items. The unused `.ttt-actions`, `.ttt-scores`, `.ttt-score-line` and `.ttt-notice` rules are removed. `.ttt-live-row` is a flex row, the live text grows and wraps (`overflow-wrap: anywhere`). Colours come from the shared theme variables.

## Move result (`tictactoe/move.js`)

`askMove` also returns what `decide()` gave: `{ cell, provider, model, latencyMs }`. The validation rules do not change.

## Panel (`tictactoe/sidebar.js`)

- `statusText()` returns the short texts in requirement 2. The long reason for an error or a waiting game now lives in the live line, or in the banner.
- `render()` writes `#marks` as `🧑 ${human} · 🧠 ${me}` with `aria-label`, `#scores` as `🧑 n · 🧠 n · 🤝 n (Local|Model)` with `aria-label`, and the two buttons' `textContent` with their emoji (their `aria-label` is the plain name).
- `game.live` holds `{ icon, text }` or null. It is set in `extensionMove()`: before the call (`🧠 Asking …`), after an answer (provider, model, cell, latency), on error (`⚠️` plus the redacted message), and in Local mode (`⚙️ Minimax played cell …`). `newGame()` sets it to null. `#live` is hidden while it is null. Each new extension move replaces it, so only the last move shows.
- `game.note` is no longer shown in the status line.

## Choices and setup section (same change, second round)

- `sidebar.html`: the two `<fieldset>` blocks become `<div class="ttt-choice" role="radiogroup" aria-label="...">`, each with a `.ttt-choice-label` span and its radio labels on one line. The extension starter option reads "AI" (value `extension`). The setup `<summary>` holds two spans: the title and `#setup-state`.
- `app.css`: `.ttt-options` is a 12 px column with a 2 px gap. `.ttt-choice` is a wrapping flex line. `.ttt-setup` has 6 px 10 px padding and no gap, its fields use a 2 px gap, 11 px hints and tighter inputs, and `#setup-body` uses a 4 px gap. The summary is a flex row with `justify-content: space-between`.
- `sidebar.js`: `render()` disables the opponent radios and toggles `.locked` instead of disabling a fieldset, and writes `#setup-state` (`✅ provider · model` with the `ready` class, or `⚠️ not set up`).
