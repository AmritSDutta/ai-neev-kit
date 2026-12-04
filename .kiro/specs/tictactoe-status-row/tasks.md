# Implementation Plan

- [x] 1. `tictactoe/move.js`: `askMove` also returns `provider`, `model`, `latencyMs`. _5_
- [x] 2. `tictactoe/sidebar.html` and `app.css`: one row (status, marks, New game, scores, Reset scores), live line with Retry, remove the bottom notice. _1, 4, 6_
- [x] 3. `tictactoe/sidebar.js`: short emoji texts with accessible names, `game.live` set for model and Local moves. _2, 3, 5_
- [x] 4. Check the panel in a simulated browser and a fake model: row order, texts, live line for Local, model, bad answer and error. _1, 2, 5_
- [x] 5. `npm test`, `npm run check`, `npm run build`, `git status` only `tictactoe/` and `.kiro/`. _7, 8_
- [x] 6. Opponent and Who starts as single small-print lines (AI label), tighter decision model section with its state on the right of the summary. _7, 8_
- [x] 7. Push the branch, open a PR, and wait for the GitHub Actions run to finish green.
