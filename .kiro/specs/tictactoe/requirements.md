# Requirements: Tic-Tac-Toe app (third extension)

## Introduction

Add a third Chrome extension, `tictactoe/`, that plays tic-tac-toe against the user in the side panel. The top of the panel sets up the decision model and the theme. The user chooses an opponent: the decision model or a local engine. With the decision model, the extension sends the board to it and asks for a move. The Local engine never loses. The decision model's moves are played as given, however weak, so the model can lose. The user plays by clicking cells on the board, and the panel keeps a running score.

All code lives in the new `tictactoe/` folder. The only other files this work touches are under `.kiro/`. Nothing in `shared/`, `agent/`, `reader/`, `scripts/`, `tests/`, `docs/`, the root `.gitignore`, `package.json`, the README or `PRIVACY_AND_TERMS.md` changes. The new app imports from `shared/` (and reads `scripts/build.mjs`) but does not modify them.

## Requirements

### App shell

1. The extension SHALL live only in `tictactoe/`: a Manifest V3 manifest (`version` `1.1.0`, the same as the other apps, and `minimum_chrome_version` 116), `background.js`, `sidebar.html`, `sidebar.js`, `app.css`, and `icons/` at 16, 24, 32, 48 and 128 px. It SHALL have a side panel and no options page.
2. Clicking the toolbar icon SHALL open the side panel. The manifest SHALL request only `sidePanel` and `storage`, and host permissions only for the three decision providers: `https://api.typesafe.ai/*`, `https://generativelanguage.googleapis.com/*`, `https://api.openai.com/*`. It SHALL not read or script any web page.
3. The manifest CSP SHALL be the same as the Reader's. Pages SHALL use no inline script or style and SHALL render every value with `textContent`.
4. The app SHALL have a small build script, `tictactoe/build.mjs`, run as `node tictactoe/build.mjs`. It SHALL reuse `buildApp` and `missingRefs` from `scripts/build.mjs` to bundle `background` and `sidebar` into `tictactoe/dist/`, write `dist/theme.css`, and fail when the manifest or `sidebar.html` points at a file that does not exist. `tictactoe/.gitignore` SHALL ignore `dist/`.

### Storage and privacy

5. Every value the app stores SHALL have a name that starts with `tictactoe_` (for example `tictactoe_jevApiKey`, `tictactoe_decisionProvider`). The app SHALL use its own encryption vault with database name `ai_neev_kit_tictactoe`. The settings SHALL be handled by the shared `createSettingsStore`, through a thin storage adapter that maps the store's names to `tictactoe_` names, so that `shared/` needs no change.
6. API keys SHALL be encrypted at rest with the shared vault (`createVault` with `requirePersistentKey: true`) before they are written. A key that cannot be unlocked SHALL read as empty, and saving an empty field SHALL not erase it. Keys SHALL never appear in the page text, an error, or a log.
7. The app SHALL store only settings: the decision provider, the three keys, the three model names, the theme (`tictactoe_theme`) and the opponent choice (`tictactoe_opponent`). It SHALL not store games, moves, board history or scores. The board and the scores live in the panel's memory and are gone when the panel closes.
8. `PRIVACY_AND_TERMS.md` SHALL stay as it is. The side panel SHALL show the same footer link, "Privacy & Terms", to the same address (`POLICY_URL` in `tests/policy-link.mjs`, written out as a constant in the app), and a one-line notice that the board is sent to the selected decision provider.

### Decision model setup (top of the panel)

9. The top of the side panel SHALL hold a "Decision model" section with: provider (`none`, Jev, Gemini, OpenAI), the key field for that provider (type password), the model field for that provider, a Save button, and a Test button. Only the selected provider's fields SHALL show.
10. Providers and defaults SHALL match `shared/decision/`: `decisionProvider` is one of `none`, `jev`, `gemini`, `openai`. Models: Jev `jev-latest`, Gemini from `GEMINI_DECISION_MODELS` (fixed list), OpenAI a text field defaulting to `DEFAULT_OPENAI_MODEL`. Only the selected provider is called.
11. Test SHALL run the shared check `defaultDeps.testDecision` (the `DECISION_TEST_QUESTION` yes/no question through `decide()`) and show success with latency, or the error message. Save SHALL write the settings and update the panel at once, with no reload.
12. The section SHALL be open when the decision model is not ready (`decisionReady` false) and collapsed after a successful Save, with a header line that names the provider and model in use. The user SHALL be able to reopen it at any time.

### Theme

12a. The panel header SHALL have a theme selector that uses the shared themes (`THEMES` and `mountThemeSelector` from `shared/ui/theme.js`) and the shared `dist/theme.css`. A choice SHALL apply at once and be saved as `tictactoe_theme`. The default SHALL be the shared default theme. The app's own CSS SHALL use the shared theme variables, with no colours of its own.

### Opponent

12b. Above the board the user SHALL be able to choose the opponent: "Decision model" or "Local". The choice SHALL be saved as `tictactoe_opponent` (default `local`). The opponent applies per game: it is fixed when a game starts, the choice SHALL be disabled while a game is in progress (from the first move until the game ends), and a change made between games SHALL apply to the next game. New game SHALL start the next game with whatever is selected, and an abandoned game's opponent SHALL not carry over.
12c. "Local" SHALL pick the extension's move on the device with `fallbackMove` (requirement 23), with no network call, no key and no decision model setup. The decision model section SHALL stay visible, but its setup SHALL not be required in Local mode.

### Scores

12d. The panel SHALL show the running score for the current panel session: "You", "Extension" and "Draws", each a count starting at 0. A finished game SHALL add exactly one to one of them. A New game that abandons an unfinished game SHALL add nothing.
12e. The score line SHALL show the opponent mode in use. A "Reset scores" button SHALL set all three counts to 0 and SHALL not change the board.

### Game

13. Before each game the user SHALL choose who starts: "Me" or "Extension". The starter plays X and moves first. The other side plays O. The marks SHALL be shown on the board and in the status line ("You are X", "Extension is O").
14. The board SHALL be nine buttons in a 3 by 3 grid. The user SHALL place a mark by clicking an empty cell during their turn. Clicks on a filled cell, during the extension's turn, while a move is pending, or after the game ends SHALL do nothing. Cells SHALL be reachable and playable with the keyboard, and each cell SHALL have an accessible name ("Row 1, column 2, empty").
15. The panel SHALL show one status line: whose turn it is, "Extension is thinking...", "You win", "Extension wins", or "Draw". It SHALL also highlight the winning line. A "New game" button SHALL always be available and SHALL discard any pending model answer.
16. WHEN the extension starts, it SHALL make its first move as soon as a game starts. WHEN the user has moved and the game is not over, the extension SHALL make its move, by the chosen opponent.
17. WHEN the opponent is "Decision model" and the decision model is not ready, the board SHALL be disabled and a banner SHALL say to set up the decision model above or switch to Local. The extension SHALL not move without its chosen opponent.

### Asking the decision model for a move

18. For each extension move the app SHALL call `decide()` once, with `state` set to a plain-text description of the position and `question` of type `choice` whose options are the empty cells only (values `0` to `8`, each described as row and column). The state SHALL show the 3 by 3 board, the cell numbers, which mark the extension plays, which mark the user plays, whose turn it is, and the list of empty cells.
19. The question instructions SHALL tell the model to: play the winning cell if one exists; otherwise block the user's winning cell; otherwise prefer a move that creates two winning threats, then the centre, then a corner, then an edge; and never choose a move that lets the user force a win.
20. The state and question SHALL stay within the limits in `shared/decision/common.js`, and the model's answer SHALL be used only as a typed choice. The app SHALL never treat free text from the model as a move.

### Model moves and the Local engine

21. WHEN the opponent is "Decision model", the app SHALL play the model's move as given whenever it is a valid move: an empty cell number from 0 to 8. It SHALL NOT check the move for quality, replace it, or reject it for being a bad move, including a move that lets the user win or that misses a win or a block. The model can lose a game.
22. WHEN the model's answer is not a valid move (not an integer from 0 to 8, or a cell that is already filled), the app SHALL treat it as a failed call (requirement 24) and SHALL NOT play any other move itself.
23. The Local engine SHALL pick the extension's move with `fallbackMove`: an immediate win, else a block of an immediate user win, else the first safe cell in the order centre, corners, edges, where safe means it keeps the best result the extension can force (full minimax search over the game tree). As a result the Local engine SHALL never lose a game, whichever side starts.
24. WHEN the opponent is "Decision model" and the decision call fails or its answer is not a valid move, the app SHALL show the error text, leave the board as it is, and show a "Retry" button that asks the model again. It SHALL not play a local move on its own. The user can choose Local for the next game.

### Reuse of `shared/`

12f. The app SHALL use `shared/` wherever a module does the job, and SHALL NOT copy or rewrite its logic. At least: `createVault` (`shared/data/crypto.js`), `createSettingsStore`, `SHARED_DEFAULTS`, `THEMES`, `GEMINI_DECISION_MODELS`, `JEV_MODELS`, `DEFAULT_OPENAI_MODEL` (`shared/data/settings.js`), `decide`, `decisionReady`, `DECISION_PROVIDERS` (`shared/decision/index.js`), `defaultDeps` and `DECISION_TEST_QUESTION` (`shared/ui/settings.js`), `mountThemeSelector` and `applyTheme` (`shared/ui/theme.js`), `createTurnGate` (`shared/ui/turn.js`), `showVersion` (`shared/ui/version.js`), `el` and `uniqueId` (`shared/ui/dom.js`), `redact` (`shared/web/http.js`) for error text, and the shared CSS (`theme.css`, `settings.css` classes such as `settings-section`, `field` and `muted`). Not reused, because they do not fit a side panel with no page, chat or web access: `mountChat`, `mountSettings` (it always includes the language model and web search sections, so it cannot show the decision section alone), `sendChat`, the web, dictionary and math tools, `extractPage`, the approval bar, and the pause and access banner.

### Verification

25. The rules, minimax and Local engine logic SHALL be pure (no DOM, no `chrome.*`) in `tictactoe/game.js` so it can be checked in Node. Before the work is called done, a throwaway script SHALL play the Local engine against every possible user move sequence, from both starting sides, and confirm it never loses. It SHALL also check with a fake model that a valid but bad move is played as given, and that an invalid answer gives the Retry path. The script is not committed.
26. `npm test`, `npm run check` and `npm run build` SHALL still pass with the new folder present and no existing file changed. `git status` SHALL show only files under `tictactoe/` and `.kiro/`.
