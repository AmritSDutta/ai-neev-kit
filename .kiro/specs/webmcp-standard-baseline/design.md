# Design

## What changes and why

Check tools judges a page's WebMCP tools by what the model reads at the two standard URLs. Three gaps follow. Without web search, or when a page cannot be read, the model has nothing to read and judges from memory. The report stops at 5 items even when more are worth saying. And nothing in the card tells the user which rules the verdict leaned on.

The three wins are independent, in this order of risk: the cap (constants), the baseline tool (one new module and a small wiring change), the card line (a field passed through).

## Win 1: the cap

`agent/tool-check/parse.js`: `MAX_SUGGESTIONS = 10`, `MAX_REASONS = 10`. The slicing and the "more" counters already use the constants (lines 85, 86, 94, 95), so nothing else in the parser changes.

`agent/tool-check/prompt.js`: in the "Decide one of two things" paragraph, "give at most 5 short suggestions" becomes "at most 10". Nothing else in that paragraph changes.

The short card keeps `SHORT_CARD_MAX_ITEMS = 2`. `reviewBody` already folds the rest into "and N more … not shown", and the settings page renders the full list. A 10-item reply is about 10 x 110 characters, so it adds a few hundred tokens to the reply.

## Win 2: the baseline tool

### New file `agent/tool-check/standard.js`

Agent only, because only the tool check uses it. It has no `chrome.*` and no imports beyond `READ_ONLY_ANNOTATIONS` from `shared/web/result.js`.

```js
// Refreshing: re-read the spec, edit RULES, and update SPEC_COMMIT, SAVED_ON and RULES_REVISION together.
export const STANDARD_TOOL_NAME = "builtin_webmcp_standard";
export const SPEC_COMMIT = "7567116";          // webmachinelearning/webmcp, latest commit when saved
export const SAVED_ON = "2026-12-03";
export const RULES_REVISION = 1;
export const MAX_RULE_CHARS = 160;

export const RULES = Object.freeze([
  { id: "one-job", rule: "Each tool does one job. Do not register tools that overlap.", source: "spec README, Best Practices" },
  // ... about 10 rules, each with a source
]);

export const LINKS = Object.freeze([ /* spec, Chrome overview, best practices, secure tools */ ]);

const DEFINITION = {
  name: STANDARD_TOOL_NAME,
  description: "Returns a saved, dated set of basic WebMCP rules and links to the live standard. No arguments.",
  inputSchema: { type: "object", properties: {} },
};

export function getStandardTools() { return [{ ...DEFINITION, annotations: { ...READ_ONLY_ANNOTATIONS } }]; }
export function isStandardTool(name) { return name === STANDARD_TOOL_NAME; }
export function executeStandardTool(name) {
  if (!isStandardTool(name)) throw new Error(`Unknown tool: ${name}`);
  return { standard: "...", specCommit: SPEC_COMMIT, savedOn: SAVED_ON, rulesRevision: RULES_REVISION, rules: RULES, links: LINKS, note: "..." };
}
```

The description follows the `fix-tool-descriptions` rule: it says what the tool returns and repeats nothing from the system prompt or the schema. The `note` tells the model the rules are a saved baseline and that the live pages win.

### The first revision of the rules

| Id | Rule | Source |
| --- | --- | --- |
| one-job | Each tool does one job. Do not register tools that overlap. | spec README, Best Practices |
| precise-name | Name a tool with a precise verb that says what happens. | spec README, Best Practices |
| clear-description | Say what the tool does and when to use it, in positive wording. | spec README, Best Practices |
| param-docs | Describe every input parameter. Use plain words in enums, not internal IDs. | spec README, Best Practices |
| raw-input | Accept raw user input where reasonable, so the model does not compute or convert. | spec README, Best Practices |
| validate-in-code | Keep the schema loose, check strictly in `execute`, and return clear, actionable errors. | spec README, Best Practices |
| few-tools | Keep the tool count small and register tools for the current page state. | spec README, Best Practices |
| re-register | When the name, description or schema change, unregister and register the tool again. | spec README, Best Practices |
| read-only-hint | Set `readOnlyHint` to true only for a tool that changes no state. | spec, ToolAnnotations |
| consequential-hint | Set `consequentialHint` to true for a significant, real-world or non-reversible action. | spec, ToolAnnotations |

Left out on purpose: `untrustedContentHint` and `debugging` (the reviewer is never given them, see below), the declarative form API (the agent does not read it), and any safety rule that is the extension's own policy and not the spec's. The existing "dangerous" criteria stay in `REVIEWER_INSTRUCTION`, where they are today.

### Wiring in `agent/tool-check/run.js`

```js
const webTools = d.getWebTools(settings);
const standardTools = d.getStandardTools();            // new
let baseline = null;                                   // new

const reply = await d.sendChat({
  ...,
  tools: [...webTools, ...standardTools],              // was: webTools
  executeTool: async (tool, args) => {
    if (d.isStandardTool(tool.name)) {                 // new: before the egress guard, no budget used
      baseline = { savedOn: SAVED_ON, rulesRevision: RULES_REVISION };
      return d.executeStandardTool(tool.name, args);
    }
    const result = await egress.run(...);              // unchanged
    ...
  },
});
return { review: parseReview(raw), raw, hostsRead: [...read].sort(), webToolCount: webTools.length, baseline };
```

`webToolCount` stays the count of web tools only, so `standardLine` keeps its meaning: "web search is off" is still detected by `webToolCount === 0`. `deps` gets `getStandardTools`, `isStandardTool` and `executeStandardTool` so tests can replace them, as they do for the web tools.

### The prompt

`REVIEWER_INSTRUCTION` gets one sentence after the "The standard changes" paragraph: call `builtin_webmcp_standard` first, treat its rules as a baseline, and follow the live pages where they differ. The sentence names the tool and nothing else, so the rule texts stay out of the prompt, and the existing prompt tests (each URL once, the phrases, no hint names) still hold.

### Why a tool and not prompt text

The instruction forbids the hint names and the extension's earlier decision was "no copy of the rules in the prompt". A tool keeps the rules out of the instruction, lets the model fetch them only when it wants them, and gives one place to date and version them. The cost is one model step.

## Win 3: the card line

- `run.js` returns `baseline` (see above).
- `controller.js` passes `baseline: out.baseline` into `store.save(...)` and into the `show({ kind: "review", ... })` state.
- `store.js` `cleanRecord` keeps `baseline` only if it is `{ savedOn: string, rulesRevision: integer }` (clipped), else `null`. `save` and the stored shape gain one field. An older record loads with `baseline: null`.
- `view.js` `reviewBody` reads `baseline` from the state. After the standard line it adds, when set, `el(doc, "p", "tool-check-standard", baselineLine(baseline))`:
  "Also used the saved WebMCP rules from 2026-12-03 (revision 1). The live pages are the current standard."
- `settings-section.js` passes `record.baseline` into the state it already builds, so the settings page shows the same line.

`standardLine` is not edited, so what it says about reading the live pages cannot be affected by the tool call.

## Risks and how each is handled

| Risk | Handling |
| --- | --- |
| The saved rules go stale | They carry a date, a spec commit and a revision. The links are in every result. The note and the prompt say the live pages win. The docs say how to refresh. |
| A baseline rule is not in the spec | Each rule has a `source`, and a rule is included only if its wording was confirmed in the spec text on the save date. |
| The model over-trusts the baseline | The prompt sentence ranks the live pages above it. The card says "also used". |
| The reviewer cites a hint it cannot see | Rules about `untrustedContentHint` and `debugging` are excluded until the reviewer is given those fields. |
| Chat or the reader gets a new tool | The tool is declared only in `runToolCheck`. A test checks `buildToolsWithReport` and `buildReaderTools` do not contain it. |
| One more model step | The tool-check loop has 8 steps. The usual path is the baseline call, two page reads and the answer. |
| A bigger reply breaks parsing | The parser does not depend on the item count. A test with 14 suggestions and 13 reasons covers the new cap. |
| An old stored record fails to load | `cleanRecord` treats a missing `baseline` as `null`. A test loads a record without it. |
| Saved-rules text changes the prompt tests | Prompt tests check the instruction, which only gains one sentence. |

## Estimate

About 200 lines in total, 11 files:

| Part | Lines |
| --- | --- |
| Win 1: `parse.js`, `prompt.js` | about 4 |
| Win 2: `standard.js` (new), `run.js`, `prompt.js` | about 85 |
| Win 3: `store.js`, `controller.js`, `view.js`, `settings-section.js` | about 20 |
| Tests (a new file and edits) | about 80 |
| Docs and DECISIONS | about 30 |

## Open points for the owner

- The tool is declared only in Check tools. Declaring it in chat too would take one of the 8 built-in slots in the agent.
- "Rule of the day" is read as the live links in every result.
- The 10 cap applies to suggestions and reasons.
- The first revision has 10 rules, all confirmed in the spec text on 2026-12-03.
