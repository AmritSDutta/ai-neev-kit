// Per-turn limits on what the model can do to the page. Pure: no chrome.* and no DOM.
// Web, decision, dictionary, and math tools have their own budgets of 10 calls per turn.

export const PAGE_READ_BUDGET = 10;
export const PAGE_TOOL_BUDGET = 20;

/** One budget per turn. Counts every attempt, so a refused call also uses up a slot. */
export function createPageBudget({ reads = PAGE_READ_BUDGET, tools = PAGE_TOOL_BUDGET } = {}) {
  let readCalls = 0;
  let toolCalls = 0;
  return {
    useRead() {
      readCalls += 1;
      if (readCalls > reads) throw new Error("Page read budget exceeded for this turn.");
    },
    useTool() {
      toolCalls += 1;
      if (toolCalls > tools) throw new Error("Page tool budget exceeded for this turn.");
    },
  };
}
