# Bugfix Requirements Document

## Introduction

Follow-up to `.kiro/specs/tictactoe/` and `.kiro/specs/tictactoe-status-row/` (PR #91 and #92, merged). Five problems remain in the Tic-Tac-Toe side panel. Only files under `tictactoe/` and `.kiro/` change.

## Bug Analysis

### Current Behavior (Defect)

1.1 WHEN the status row is shown THEN the New game and Reset scores buttons carry their words ("🆕 New game", "🔄 Reset scores") and sit in the middle of the row, between the marks and the scores.

1.2 WHEN the Decision model section is shown THEN its title has no sign that it can be expanded or collapsed.

1.3 WHEN a game is played THEN the last-move line can be missing: it is hidden until the first extension move, so a panel with no move yet shows nothing there and the feature looks absent.

1.4 WHEN the panel is taller than its content THEN the footer ("v1.1.0 | Privacy & Terms") ends up under the content, not at the bottom edge of the panel.

1.5 WHEN a game ends THEN the status reads "🏆 You win" or "🧠 Extension wins".

### Expected Behavior (Correct)

2.1 The New game and Reset scores buttons SHALL show only their emoji, `🆕` and `🔄`. Each SHALL show its words as a tooltip on hover (`title`) and keep them as its accessible name (`aria-label`). They SHALL be the last two items of the row, in the order New game, Reset scores. The row order SHALL be status, marks, scores, New game, Reset scores.

2.2 The Decision model summary SHALL start with a triangle: `▸` when collapsed and `▾` when open, drawn by CSS and hidden from screen readers. The browser's own marker SHALL not also show.

2.3 The last-move line SHALL always be visible. Before any extension move in the current game it SHALL read `📋 Last move: none yet`. After one it SHALL show that move as described in `.kiro/specs/tictactoe-status-row/` (requirement 5), prefixed by nothing else. New game SHALL reset it to the placeholder.

2.4 The footer SHALL be the last item in the panel and sit at the bottom edge, below the board and every other element, whatever the panel's height.

2.5 A finished game SHALL read `🏆 U win` when the user wins and `🧠 AI wins` when the extension wins. A draw stays `🤝 Draw`.

### Unchanged Behavior (Regression Prevention)

3.1 The game rules, scores, opponent choice per game, decision model setup, themes, storage names and the privacy document SHALL stay as they are.

3.2 The marks, scores and status SHALL keep their accessible names, and the winning line highlight SHALL stay.

3.3 `npm test`, `npm run check` and `npm run build` SHALL still pass, and `git status` SHALL show only files under `tictactoe/` and `.kiro/`.
