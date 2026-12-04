# Implementation Plan

- [x] 1. Scaffold `tictactoe/`: `manifest.json` (version `1.1.0`), `background.js`, `sidebar.html`, `.gitignore` (`dist/`), `make-icons.mjs` and the five icons. _1, 2, 3_
- [x] 2. `tictactoe/game.js`: winner, empty cells, minimax scores, safe moves, fallback move (Local engine). _23, 25_
- [x] 3. `tictactoe/store.js`: shared `createSettingsStore` over a name-mapping storage adapter (`tictactoe_` names), own vault, `theme` and `opponent` defaults. _5, 6, 7, 10_
- [x] 4. `tictactoe/move.js`: state text, `choice` question, `decide()` call, answer validation only (no quality check). _18, 19, 20, 21, 22, 24_
- [x] 5. `tictactoe/sidebar.js` and `app.css`: decision model section at the top, theme selector (shared themes), opponent choice per game (Decision model or Local, locked during a game), score line with Reset scores, reuse of shared modules (12f), Test and Save, game board, who-starts choice, status, winning line, Retry, banner, footer with the Privacy & Terms link. _8, 9, 11–17, 12a–12e, 24_
- [x] 6. `tictactoe/build.mjs`: call `buildApp` and `missingRefs` from `scripts/build.mjs`. Run `node tictactoe/build.mjs`. _4_
- [x] 7. Throwaway Node check (not committed): the Local engine never loses against every user move sequence, from both starting sides. A fake model's valid bad move is played as given, and an invalid answer takes the Retry path. Also check the score counts add up. _25_
- [x] 8. Confirm nothing outside the allowed paths changed: `git status` shows only `tictactoe/` and `.kiro/`. `npm test`, `npm run check` and `npm run build` pass. _26_
- [x] 9. Push the branch, open a PR, and wait for the GitHub Actions run to finish green before reporting done.
