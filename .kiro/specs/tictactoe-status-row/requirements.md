# Requirements: Tic-Tac-Toe compact status row and live move

## Introduction

Follow-up to `.kiro/specs/tictactoe/`. The side panel spends too much height on separate lines for the status, the marks, the New game button and the scores. This change puts them in one row, shortens their text with emojis, drops the data notice at the bottom, and shows the extension's last move live. It also puts each game choice on one line in small print and makes the decision model setup section tighter, with its state on the right. Only files under `tictactoe/` and `.kiro/` change.

## Requirements

1. The match status, the marks, the New game button, the score line and the Reset scores button SHALL sit in one row, in this order: status, marks, New game, scores, Reset scores. In a panel too narrow for one line the row SHALL wrap in the same order. The row SHALL sit directly above the board.
2. Text SHALL be short, with an emoji where a word would take more space. Human is 🧑 and the extension is 🧠, everywhere they are named in the row:
   - Marks: `🧑 O · 🧠 X` (you play O, the extension plays X).
   - Scores: `🧑 0 · 🧠 0 · 🤝 2 (Local)`, ending with `(Local)` or `(Model)` for the opponent of the current game.
   - Status: `🎯 Your turn`, `🤔 Thinking…`, `⏳ Waiting`, `⚠️ Cannot move`, `🏆 You win`, `🧠 Extension wins`, `🤝 Draw`.
   - Buttons: `🆕 New game` and `🔄 Reset scores`.
3. Every emoji-only or shortened item SHALL keep a full accessible name. Marks: "You are O, Extension is X". Scores: "You 0, Extension 0, Draws 2, opponent Local". Buttons keep "New game" and "Reset scores" as their accessible names. The status keeps its full words inside the text.
4. The note "With the decision model, the board is sent to the provider you select. Keys stay encrypted on this device." SHALL be removed from the panel. The "Privacy & Terms" footer link and version stay.
5. A live line SHALL sit between the row and the board and show the extension's last move only, replaced on every extension move and cleared by New game:
   - Decision model, while waiting: `🧠 Asking <provider> · <model>…`.
   - Decision model, answered: `🧠 <provider> · <model> answered cell 4 (row 2, column 2) · 850 ms`. The cell is the model's answer as given, whether or not it is a good move.
   - Decision model, failed or invalid: `⚠️ <error message>` (keys redacted) with the Retry button next to it.
   - Local: `⚙️ Minimax played cell 4 (row 2, column 2)`.
6. The Retry button SHALL appear only while a model call has failed, next to the live line, and SHALL not be part of the row in requirement 1.
7. The two game choices SHALL each be one line in small print (12 px), one line after the other. First `Opponent  ○ Decision model  ○ Local`, then `Who starts?  ○ Me  ○ AI`. The second choice's extension option is labelled "AI" (its stored value is unchanged). A line wraps only when the panel is too narrow. A choice that is locked during a game (requirement 12b of the first spec) SHALL look dimmed and its radios SHALL be disabled.
8. The "Decision model" setup section SHALL use less vertical space: smaller padding and gaps between its fields, smaller hint text, and no extra space around the summary. Its summary row SHALL show the title on the left and the state on the right, both when the section is collapsed and when it is open: `✅ <provider> · <model>` when the decision model is ready, `⚠️ not set up` otherwise.
9. Nothing else changes: game rules, scores, opponent choice per game, decision model setup, themes, storage, and the privacy document.
10. `npm test`, `npm run check` and `npm run build` SHALL still pass, and `git status` SHALL show only files under `tictactoe/` and `.kiro/`.
