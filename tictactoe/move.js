// Asks the decision model for the extension's move. The answer is checked only for being a legal cell.
// A legal move is played as given, however weak: nothing here rates or replaces it.

import { decide } from "../shared/decision/index.js";
import { cellName, emptyCells, otherMark } from "./game.js";

export const INVALID_MOVE_MESSAGE = "The decision model did not give a valid move.";

const INSTRUCTIONS = [
  "You play tic-tac-toe. Choose the cell for your next mark.",
  "1. If a cell completes three of your marks in a line, choose it.",
  "2. Otherwise, if the opponent could complete a line on their next move, choose the cell that blocks it.",
  "3. Otherwise prefer a cell that creates two lines you could complete, then the centre (4), then a corner (0, 2, 6, 8), then an edge.",
  "Never choose a cell that lets the opponent force a win. Do not lose.",
].join("\n");

/** Plain-text description of the position for the decision model. */
export function buildState(board, me) {
  const rows = [0, 1, 2].map((r) => board.slice(r * 3, r * 3 + 3).map((v) => v || ".").join(" "));
  return [
    "Tic-tac-toe. Cells are numbered 0 to 8, row by row.",
    "Board:",
    ...rows,
    `You play ${me}. The opponent plays ${otherMark(me)}. It is your turn.`,
    `Empty cells: ${emptyCells(board).join(", ")}`,
  ].join("\n");
}

/** A `choice` question with one option per empty cell. */
export function buildQuestion(board) {
  return {
    type: "choice",
    instructions: INSTRUCTIONS,
    options: emptyCells(board).map((cell) => ({ value: String(cell), description: cellName(cell) })),
  };
}

/** The cell number in a model answer, or null when it is not an empty cell of the board. */
export function parseCell(value, board) {
  const text = String(value ?? "").trim();
  if (!/^[0-8]$/.test(text)) return null;
  const cell = Number(text);
  return board[cell] === "" ? cell : null;
}

/**
 * One decision call. Resolves to `{ cell, provider, model, latencyMs }`. Throws the call's own error, or INVALID_MOVE_MESSAGE when the answer is not
 * an empty cell. No other move is ever substituted.
 */
export async function askMove({ settings, board, me, decideFn = decide }) {
  const answer = await decideFn({ settings, state: buildState(board, me), question: buildQuestion(board) });
  const cell = parseCell(answer?.value, board);
  if (cell === null) throw new Error(INVALID_MOVE_MESSAGE);
  return { cell, provider: answer.provider, model: answer.model, latencyMs: answer.latencyMs };
}
