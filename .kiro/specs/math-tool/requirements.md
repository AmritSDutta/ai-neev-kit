# Requirements: Math tool

## Introduction

Add a shared built-in tool, `builtin_calculate`, that evaluates math expressions with the math.js web service (`POST https://api.mathjs.org/v4/`, JSON `{ expr, precision }`, response `{ result, error }`). Both apps offer it to the model. Language models are unreliable at arithmetic, unit conversion, and matrix work; math.js does these exactly. The free service allows 10 seconds per evaluation and 10,000 requests a day.

## Requirements

1. The tool SHALL be named `builtin_calculate`, take `{ expressions: string[], precision?: integer }`, and be read-only (no approval). It SHALL be offered in both apps on every turn, with no key or setting.
2. `expressions` SHALL hold 1 to 10 strings, each 1 to 500 characters after trimming. Expressions are evaluated in order in one scope, so an earlier one can define a variable a later one uses (for example `a = 1.2 * (2 + 4.5)` then `a / 2`). `precision`, when given, SHALL be an integer from 1 to 64. Anything else SHALL be refused before any request.
3. The request SHALL be one `POST` with `content-type: application/json` and body `{ "expr": [...], "precision": n }` (precision only when given), sent through the shared HTTP helper with a 15 s timeout (the service stops at 10 s), one retry on 429 or 503, and no redirects. HTTPS SHALL be used.
4. On success the tool SHALL return `{ results: [{ expression, result }] }`, pairing each expression with its result string, each result capped at 2,000 characters.
5. WHEN math.js cannot evaluate an expression (HTTP 400, or `error` set) THEN the tool SHALL fail with `math.js could not evaluate the expressions: <error>. Check the math.js syntax (for example 2^3, sqrt(16), 5 cm to inch, det([1, 2; 3, 4])) and try again with a corrected expression.`
6. WHEN the service is unreachable, times out, or answers with another error THEN the tool SHALL fail with `The math service is unavailable (<reason>). Work the calculation out step by step yourself and tell the user it was not checked by the calculator.`
7. Each turn SHALL allow at most 10 calls. Over that: `Calculation limit reached for this turn (10).`
8. Both apps' instructions SHALL tell the model to use `builtin_calculate` for arithmetic, unit conversions, and matrix or complex-number math instead of computing in its head.
9. Tool cards SHALL show `built-in` (agent) or `math` (reader) and `read-only`.
10. Reader: add the host permission `https://api.mathjs.org/*`. Agent: none needed.
11. Tool budgets: page tools and built-in tools SHALL have separate budgets (page 15 tools and 32,000 characters, built-ins 8 tools and 12,000 characters), so adding the math tool, or any later built-in, never takes room from page tools. The overall limit is their sum, 23 tools and 44,000 characters.

## Privacy

The expressions are sent to api.mathjs.org, a free public service run by the math.js project. The tool description and the manuals say so. The model is told not to put personal data in expressions.
