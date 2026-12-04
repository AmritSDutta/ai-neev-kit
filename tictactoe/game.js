// Tic-tac-toe rules and the Local engine. Pure: no DOM, no extension API.
// A board is an array of 9 entries: "", "X" or "O". Cell numbers run 0 to 8, row by row.

export const LINES = Object.freeze([
  [0, 1, 2], [3, 4, 5], [6, 7, 8],
  [0, 3, 6], [1, 4, 7], [2, 5, 8],
  [0, 4, 8], [2, 4, 6],
]);

/** Order for choosing among equal moves: centre, corners, edges. */
export const PREFERRED_ORDER = Object.freeze([4, 0, 2, 6, 8, 1, 3, 5, 7]);

export const emptyBoard = () => Array(9).fill("");
export const otherMark = (mark) => (mark === "X" ? "O" : "X");
export const emptyCells = (board) => board.flatMap((v, i) => (v === "" ? [i] : []));
export const isFull = (board) => board.every((v) => v !== "");

/** The mark that moves next: X when both marks have been played equally often. */
export function nextMark(board) {
  const x = board.filter((v) => v === "X").length;
  const o = board.filter((v) => v === "O").length;
  return x <= o ? "X" : "O";
}

/** `{ mark, line }` for a finished line, or null. */
export function winnerOf(board) {
  for (const line of LINES) {
    const [a, b, c] = line;
    if (board[a] && board[a] === board[b] && board[a] === board[c]) return { mark: board[a], line: [...line] };
  }
  return null;
}

/** "row 2, column 1" for a cell number. */
export const cellName = (cell) => `row ${Math.floor(cell / 3) + 1}, column ${(cell % 3) + 1}`;

function withMark(board, cell, mark) {
  const next = board.slice();
  next[cell] = mark;
  return next;
}

/** Result for `me` of a position with `toMove` to play, under best play by both sides: 1 win, 0 draw, -1 loss. */
function solve(board, toMove, me, memo) {
  const key = board.join("|") + toMove;
  if (memo.has(key)) return memo.get(key);
  let result;
  const won = winnerOf(board);
  if (won) result = won.mark === me ? 1 : -1;
  else if (isFull(board)) result = 0;
  else {
    const values = emptyCells(board).map((cell) => solve(withMark(board, cell, toMove), otherMark(toMove), me, memo));
    result = toMove === me ? Math.max(...values) : Math.min(...values);
  }
  memo.set(key, result);
  return result;
}

/** `{ [cell]: 1 | 0 | -1 }` for every empty cell: what `me` gets by playing it, when both sides play best afterwards. */
export function scoreMoves(board, me) {
  const memo = new Map();
  const scores = {};
  for (const cell of emptyCells(board)) scores[cell] = solve(withMark(board, cell, me), otherMark(me), me, memo);
  return scores;
}

/** The empty cells that keep the best result `me` can still force. */
export function safeMoves(board, me) {
  const scores = scoreMoves(board, me);
  const cells = Object.keys(scores).map(Number);
  if (!cells.length) return [];
  const best = Math.max(...cells.map((c) => scores[c]));
  return cells.filter((c) => scores[c] === best);
}

const completes = (board, cell, mark) => winnerOf(withMark(board, cell, mark)) !== null;

/**
 * The Local engine's move for `me`: an immediate win, else a block of an immediate win by the other side (when it is safe),
 * else the first safe cell in centre, corners, edges order. Returns null on a full board.
 */
export function fallbackMove(board, me) {
  const empty = emptyCells(board);
  if (!empty.length) return null;
  const win = empty.find((c) => completes(board, c, me));
  if (win !== undefined) return win;
  const safe = safeMoves(board, me);
  const block = empty.find((c) => completes(board, c, otherMark(me)));
  if (block !== undefined && safe.includes(block)) return block;
  return PREFERRED_ORDER.find((c) => safe.includes(c)) ?? empty[0];
}
