// A gate for chat turns. It lets a sidebar cancel the running turn (for example, when the tab changes) and be sure
// that the cancelled turn cannot touch the screen afterwards. No DOM and no extension API in here.

/**
 * @param {object} [options]
 * @param {(turn: object) => void} [options.onBegin] runs when a turn starts (disable Send, show "thinking")
 * @param {(turn: object) => void} [options.onEnd] runs when the current turn finishes (enable Send, hide "thinking")
 */
export function createTurnGate({ onBegin, onEnd } = {}) {
  let current = null;

  return {
    /** Starts a turn. A turn that is still running is cancelled first. Returns `{ signal }`. */
    begin() {
      if (current) current.controller.abort();
      const controller = new AbortController();
      const turn = { controller, signal: controller.signal };
      current = turn;
      onBegin?.(turn);
      return turn;
    },
    /** Cancels the running turn, if there is one. It stops being current at once, so its `finish` does nothing. */
    cancel() {
      if (!current) return false;
      const turn = current;
      current = null;
      turn.controller.abort();
      return true;
    },
    /** True while `turn` is the running turn and has not been cancelled. */
    isCurrent(turn) {
      return current === turn;
    },
    /** Ends `turn`. Only the current turn can end: a cancelled or replaced turn changes nothing and returns false. */
    finish(turn) {
      if (current !== turn) return false;
      current = null;
      onEnd?.(turn);
      return true;
    },
    get busy() {
      return current !== null;
    },
  };
}
