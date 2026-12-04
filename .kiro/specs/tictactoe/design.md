# Design: Tic-Tac-Toe app

## Constraint

Only `tictactoe/` (new) and `.kiro/` change, and `shared/` is reused as much as possible. The shared settings store only accepts the storage names `reader` and `explorer` (`STORAGE_APPS`), and `scripts/build.mjs` only builds listed apps. Neither file may change, so the app wraps the shared store with a small storage adapter and calls the exported `buildApp` from its own build script. Starting version: `1.1.0`.

## Layout

```
tictactoe/
  manifest.json   background.js   sidebar.html   sidebar.js   app.css
  store.js        game.js         move.js        build.mjs    .gitignore
  make-icons.mjs  icons/          (dist/ is built, ignored)
```

| File | Role | Imports |
| --- | --- | --- |
| `game.js` | Pure rules: winner, legal cells, minimax, safe moves, fallback move (the Local engine) | none |
| `move.js` | Builds the decision state and `choice` question, asks `decide()`, validates the answer (a legal empty cell) and returns it as given | `game.js`, `shared/decision/index.js` |
| `store.js` | Shared settings store over a name-mapping storage adapter, `tictactoe_` names, encrypted keys | `shared/data/crypto.js`, `shared/data/settings.js` |
| `sidebar.js` | Panel UI, game flow, scores, setup section | `game.js`, `move.js`, `store.js`, `shared/ui/theme.js` (`mountThemeSelector`), `shared/ui/version.js`, `shared/ui/turn.js`, `shared/ui/dom.js`, `shared/ui/settings.js` (`defaultDeps`), `shared/decision/index.js`, `shared/web/http.js` (`redact`) |
| `background.js` | Opens the panel from the toolbar click | none |
| `build.mjs` | Calls the existing `buildApp` (esbuild bundle and `dist/theme.css`) and `missingRefs` for this folder | `scripts/build.mjs` (`buildApp`, `missingRefs`) |

`shared/` never imports from `tictactoe/`, and `tictactoe/` never uses `chrome.*` outside `background.js`, `store.js` (storage) and `sidebar.js`.

## Storage (`store.js`)

`createSettingsStore` is used as is. It checks the app name against `STORAGE_APPS`, so `store.js` passes `app: "reader"` and a `storage` and `changeSource` adapter that rename on the way through. The adapter is the only place the name differs, about 20 lines:

- `get(keys)`: renames each `reader_<x>` to `tictactoe_<x>`, calls `chrome.storage.local.get`, and renames the result keys back.
- `set(obj)`: renames each `reader_<x>` to `tictactoe_<x>`, then `chrome.storage.local.set`.
- `changeSource.addListener(fn)`: wraps `chrome.storage.onChanged`, renaming `tictactoe_<x>` keys to `reader_<x>` before calling `fn`. `removeListener` removes the wrapper.

What reaches `chrome.storage.local` is only `tictactoe_*` names, for example `tictactoe_jevApiKey`. The extension's storage is private to it, so the `reader` name never meets the Reader's data. If the shared allowlist later gains `"tictactoe"`, the adapter and the `reader` value are deleted and nothing else changes.

- Defaults: `{ ...TICTACTOE_DEFAULTS }` merged by the store over `SHARED_DEFAULTS`, where `TICTACTOE_DEFAULTS = { theme: "kiro", opponent: "local" }`. Shared defaults already supply `decisionProvider`, the three keys, `jevDecisionModel`, `decisionGeminiModel` and `decisionOpenaiModel`. Sanitising, the type check, the Gemini model allowlist, encryption of `SENSITIVE_KEYS`, the "unreadable key stays" rule, `loadSettingsWithStatus` and `onChanged` all come from the shared store.
- Only what the app saves is written: the decision settings, `theme` and `opponent`. Other shared defaults (language model, web search) are never written.
- Vault: `createVault({ dbName: "ai_neev_kit_tictactoe", storeName: "keys", keyId: "master", prefix: "enc:v1:", requirePersistentKey: true })`.
- The game and the scores are never stored.

## Game logic (`game.js`)

Board: array of 9 entries, each `""`, `"X"` or `"O"`. Cell index is row*3+col.

- `winnerOf(board)` returns `{ mark, line }` or `null`. `isFull`, `emptyCells`, `nextMark(board)` (X when counts are equal).
- `scoreMoves(board, me)` runs full minimax (at most 9! nodes, with no pruning needed) for the side `me` to move, and returns `{ cell: value }` for each empty cell, where value is `+1` (extension forces a win), `0` (draw) or `-1` (user forces a win), assuming best play from both.
- `safeMoves(board, me)` returns the cells with the best value from `scoreMoves`. Used only by the Local engine. Because the extension can always secure at least a draw from any position it can reach by safe play, the best value is never `-1` for a game that started from an empty board.
- `fallbackMove(board, me)` returns: an immediate winning cell if any, else the cell that blocks an immediate user win if it is safe, else the first safe cell in the order `4, 0, 2, 6, 8, 1, 3, 5, 7`.

### Never lose applies to Local only

Local plays only cells in `safeMoves`, which keep the best forced result, so by induction it wins or draws every game. Tic-tac-toe is a draw under perfect play, so the Local engine cannot lose from the start position, whichever side starts. The decision model has no such check by request: its valid moves are played as given, however bad.

## Asking the model (`move.js`)

`askMove({ settings, board, me, signal? })`:

1. `state` is plain text, for example:

   ```
   Tic-tac-toe. Cells are numbered 0 to 8, row by row.
   Board:
   X . O
   . X .
   . . .
   You play O. The opponent plays X. It is your turn.
   Empty cells: 3, 5, 6, 7, 8
   ```
2. `question` is `{ type: "choice", instructions, options }`. `options` has one entry per empty cell: `{ value: "3", description: "row 2, column 1" }`. `instructions` carries the priority list from requirement 19 in under 2,000 characters.
3. `decide({ settings, state, question })` is called once. The result `value` is parsed as an integer.
4. Validation only: if the parsed value is an integer from 0 to 8 and that cell is empty, `askMove` returns `{ cell }` unchanged. There is no quality check and no replacement. Otherwise it throws `Error("The decision model did not give a valid move.")`.
5. Errors from `decide()` and from validation are not caught here. The caller shows the message with Retry. No local move is substituted.

## Panel (`sidebar.html`, `sidebar.js`)

Top to bottom:

1. Header: title, a theme `<select>` wired with `mountThemeSelector` (saves `theme` through the store, applies at once, reverts on a save error) and a one-line summary of the opponent in use. `sidebar.html` loads `dist/theme.css` first, then `app.css`; `app.css` only uses the shared CSS variables (`--bg`, `--surface`, `--text`, `--accent`, `--border`, `--ok`, `--danger`, and so on, from `shared/ui/theme.css`).
2. **Decision model** section (a `<details>`, built with `el` and `uniqueId`, styled with the shared `settings-section`, `field` and `muted` classes, open when `decisionReady` is false): provider select (from `DECISION_PROVIDERS`), the selected provider's key (password) and model fields, Save, Test, result line. Fields for other providers are hidden but kept. Save calls `saveSettings`, reloads settings, collapses the section when ready. Test calls `defaultDeps.testDecision(settings)` and prints latency or the error (through `redact`).
3. **Game**: "Opponent" radios (Decision model, Local), "Who starts?" radios (Me, Extension), New game button, score line ("You 2 · Extension 1 · Draws 3", plus the opponent in use) with a Reset scores button, mark line ("You are X · Extension is O"), status line (`aria-live="polite"`), the board, Retry button (hidden unless a call failed).
4. Banner shown when the opponent is Decision model and it is not ready. The board is disabled then. In Local mode there is no banner.
5. Footer: version span and the Privacy & Terms link, then the one-line data notice.

Everything is built with `createElement` and `textContent`. Board cells are `<button>` elements, label `Row r, column c, empty|X|O`. The winning line gets a CSS class. No inline style.

### Game flow

State: `{ board, me, human, turn, phase, pending, scores: { human, extension, draws } }` where `phase` is `idle | human | thinking | over | error`.

- New game: `gate.cancel()` (drops any pending model answer), clear the board, set marks from "Who starts". If the extension starts, call `extensionMove()`, else `phase = human`.
- Click on cell: ignored unless `phase === "human"` and the cell is empty. Place the human mark, check end, then `extensionMove()`.
- `extensionMove()`: `phase = thinking`, `const turn = gate.begin()`, `game.mode` is fixed at game start. In `local` mode the cell is `fallbackMove(board, me)` with no await and no network. In `model` mode, `await askMove(...)`. If `!gate.isCurrent(turn)` drop the answer. Otherwise place the mark, check end, set `phase = human`. On error: `phase = error`, show message and Retry, which calls `extensionMove()` again.
- End check: `winnerOf` gives the status and winning line, full board gives Draw. The end check runs once per finished game and adds one to `scores.human`, `scores.extension` or `scores.draws`, then re-renders the score line. The turn gate (`createTurnGate`) guards against a double count and a stale answer. New game on an unfinished board adds nothing. Reset scores zeroes the three counts only.
- Opponent per game: `newGame()` reads `settings.opponent` once into `game.mode`, and every `extensionMove()` of that game uses `game.mode`. The opponent radios are disabled while `phase` is not `idle` and not `over` (a game is in progress, from the first move to the end), and are enabled again at game end. A change made while enabled is saved and used by the next New game.
- Settings changes elsewhere (`onChanged`) refresh readiness, and an in-flight game keeps its current board.

## Build (`build.mjs`)

About ten lines: `await buildApp(root, "tictactoe", ["background", "sidebar"])`, then `missingRefs(join(root, "tictactoe"))`, and a non-zero exit when anything is missing. `buildApp` is already exported by `scripts/build.mjs`; it bundles with esbuild and writes `dist/theme.css` from the shared CSS. Run: `node tictactoe/build.mjs`. `scripts/build.mjs` itself is unchanged and does not list this app, so `npm run build`, `check` and `package` skip it.

## Manifest

Copied from `reader/manifest.json` and cut down: name "Tic-Tac-Toe Decision Model Player", `version` `1.1.0` (shown in the footer by `showVersion`), permissions `["sidePanel", "storage"]`, `host_permissions` as in requirement 2, no `optional_host_permissions`, no `options_ui`, same CSP, icons and action, `side_panel.default_path` `sidebar.html`, service worker `dist/background.js`.

## Icons

`make-icons.mjs` writes `icon-16/24/32/48/128.png` (a `#` grid with an X and an O) with `node:zlib`, no new dependency. It is run once; the PNGs are committed.

## Privacy

`PRIVACY_AND_TERMS.md` is not edited. The panel links to it with the same URL as the other apps. The only data that leaves the device is the board text and the selected provider's key in its documented header, via `decide()`.

## Local engine

`fallbackMove` plays an immediate win, then a block, then the first safe cell in the order centre, corners, edges. It never loses and is deterministic, so Local games with the same user moves repeat. That is acceptable; no randomness is added.

## Risks and notes

- The `reader` value passed to `createSettingsStore` is a workaround for the allowlist. It never reaches storage, because the adapter renames every name to `tictactoe_`.
- The existing tests and `npm run check` walk the repo. They should ignore the new folder, and the verification task confirms it.
- Each extension move costs one decision request. Responses can take seconds, so the panel shows the thinking status.
- The privacy document describes the Agent and Reader. It is left unchanged by request, so it does not mention this app by name.
