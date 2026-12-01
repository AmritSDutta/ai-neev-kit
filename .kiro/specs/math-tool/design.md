# Design

`shared/math/index.js` (no extension APIs), shaped like `shared/dictionary/index.js`:

- `MATH_TOOL_NAME = "builtin_calculate"`, `MATH_URL = "https://api.mathjs.org/v4/"`, `MATH_BUDGET = { maxCalls: 10 }`, `MATH_LIMITS = { maxExpressions: 10, maxExpression: 500, maxResult: 2000, timeoutMs: 15000 }`.
- `getMathTools()`, `isMathTool`, `resetMathToolBudget`, `cleanExpressions(args)` → `{ expr, precision }` or throws.
- `executeMathTool(name, args, settings)`: budget, validation, `requestJson({ provider: "math.js", url, method: "POST", body, timeoutMs })`. On HTTP 400 the error body is math.js's JSON `{ result: null, error }`; the message carries it, and the tool parses the `error` out (falls back to the raw text). On 200 with `error` set, the same evaluation message. Otherwise pairs `result[i]` with `expr[i]`.
- Gemini's schema converter already supports `array` with `items`, `minItems`, and `maxItems`.

Apps: same wiring as the dictionary (tool lists, routing, prompts, budget reset, badges, reader host). `TOOL_BUDGETS` in `shared/llm/schema.js` holds two separate budgets, page `{ 15, 32000 }` and built-in `{ 8, 12000 }`; `TOOL_LIMITS` is their sum. `agent/tools.js` uses them for `PAGE_TOOL_LIMITS` and `BUILTIN_TOOL_LIMITS`, and `reader/tools.js` caps with the built-in budget.
