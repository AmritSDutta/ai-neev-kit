# Design: Tic-Tac-Toe icons, triangle, last-move line and footer fixes

- `sidebar.html`: the row order becomes `#status`, `#marks`, `#scores`, `#new-game`, `#reset-scores`. The buttons hold only `🆕` and `🔄`, with `title` and `aria-label` set to "New game" and "Reset scores". The footer is already the last child of `.ttt-app`.
- `app.css`:
  - `.ttt-setup > summary` gets `list-style: none` and `::-webkit-details-marker { display: none }`. A `::before` with `content: "▸" / ""` (alt text empty) is the closed sign, and `.ttt-setup[open] > summary::before` uses `"▾" / ""`.
  - `.ttt-app` keeps `min-height: 100%` as a flex column, and `.ttt-app > .legal-line` gets `margin-top: auto` so the footer is pushed to the bottom edge.
  - `.ttt-live` is never hidden.
- `sidebar.js`: `render()` writes `game.live?.text ?? "📋 Last move: none yet"` and no longer toggles `hidden`. `statusText()` returns `🏆 U win` and `🧠 AI wins`.
