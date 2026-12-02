// Provider-neutral question validation and legends for decisions.

export const MAX_JEV_STATE_CHARS = 100000;
export const MAX_TOOL_STATE_CHARS = 20000;

const MAX_INSTRUCTIONS = 2000;
const MAX_OPTION_VALUE = 100;
const MAX_OPTION_DESCRIPTION = 500;
const MAX_TIER = 200;

const fail = (message) => new Error(`Decision: ${message}`);
const isObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);

export function validateState(state, max) {
  if (typeof state !== "string" || !state.trim()) throw fail("state must be a non-empty string.");
  if (state.length > max) throw fail(`state must be at most ${max} characters.`);
  return state;
}

/** Returns a clean copy of the question or throws `Decision: ...`. */
export function validateQuestion(question) {
  if (!isObject(question)) throw fail("question must be an object.");
  let instructions;
  if (question.instructions !== undefined && question.instructions !== null) {
    if (typeof question.instructions !== "string" || question.instructions.length > MAX_INSTRUCTIONS) {
      throw fail(`instructions must be a string of at most ${MAX_INSTRUCTIONS} characters.`);
    }
    instructions = question.instructions.trim() || undefined;
  }
  const base = instructions ? { instructions } : {};
  switch (question.type) {
    case "yes_no":
      return { type: "yes_no", ...base };
    case "choice": {
      const options = question.options;
      if (!Array.isArray(options) || options.length < 2 || options.length > 24) throw fail("options must be an array of 2 to 24 items.");
      const seen = new Set();
      const clean = options.map((o) => {
        if (!isObject(o) || typeof o.value !== "string" || !o.value.trim() || o.value.length > MAX_OPTION_VALUE) {
          throw fail(`each option needs a non-empty string value of at most ${MAX_OPTION_VALUE} characters.`);
        }
        if (typeof o.description !== "string" || o.description.length > MAX_OPTION_DESCRIPTION) {
          throw fail(`each option needs a string description of at most ${MAX_OPTION_DESCRIPTION} characters.`);
        }
        if (seen.has(o.value)) throw fail(`option value "${o.value}" is repeated.`);
        seen.add(o.value);
        return { value: o.value, description: o.description };
      });
      return { type: "choice", ...base, options: clean };
    }
    case "score": {
      const tiers = question.tiers;
      if (!Array.isArray(tiers) || tiers.length < 2 || tiers.length > 10) throw fail("tiers must be an array of 2 to 10 strings.");
      const clean = tiers.map((t) => {
        if (typeof t !== "string" || !t.trim() || t.length > MAX_TIER) throw fail(`each tier must be a non-empty string of at most ${MAX_TIER} characters.`);
        return t;
      });
      return { type: "score", ...base, tiers: clean };
    }
    default:
      throw fail("question.type must be yes_no, choice, or score.");
  }
}

export function legendFor(question) {
  return Object.fromEntries(question.tiers.map((t, i) => [String(i + 1), t]));
}
