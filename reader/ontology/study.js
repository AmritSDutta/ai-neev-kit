// Shown as Deliberation on the Topics page; the code keeps the name `study` (this file, the `study-*` classes and ids).
// Study: further questions and reading links for the topics the user selected on the Topics page.
//
// One model call suggests questions (the prompt carries only the selected topics, their definitions, and the sentences that
// link them, never the page). When web search is on and ready, up to 3 searches by topic name give the links. Both run at
// once, and one failing does not hide the other. The links come only from the search provider, never from the model, and they
// are only shown: nothing here fetches, scrapes, or previews a link. Nothing is saved.

import { sendChat } from "../../shared/llm/providers.js";
import { activeWebIntegration, getWebTools, executeWebTool, resetWebToolBudget } from "../../shared/web/registry.js";
import { decisionReady, decideMany } from "../../shared/decision/index.js";
import { buildStudyPrompt, parseStudy, studyQueries, normalizeLinks, selectTerms, STUDY_LIMITS } from "../../shared/ontology/study.js";
import { buildGraphState, buildQuestionScoring, rankQuestions } from "../../shared/ontology/score.js";

export const WEB_OFF_MESSAGE = "Web search is off. Turn it on in Settings to see reading links.";
export const NO_DECISION_MESSAGE = "Set a decision model in Settings to rank these questions.";
export const NO_QUESTIONS_MESSAGE = "The model did not suggest any usable questions. Try again.";

/** The web search calls, behind four small functions so tests can replace them. */
export const defaultWeb = Object.freeze({
  reset: resetWebToolBudget,
  isReady: (settings) => Boolean(activeWebIntegration(settings)),
  searchTool: (settings) => getWebTools(settings).find((tool) => /_search$/.test(tool.name))?.name ?? null,
  run: (name, args, settings) => executeWebTool(name, args, settings),
});

/** The decision calls, replaceable in tests. */
export const defaultDecision = Object.freeze({ isReady: decisionReady, decideMany });

const message = (err, fallback) => String(err?.message || err || fallback);

/**
 * @param {object} args
 * @param {object} args.record the open ontology record
 * @param {string[]} args.keys the selected topics
 * @param {object} args.settings
 * @param {AbortSignal} [args.signal]
 * @param {Function} [args.send] the chat call (defaults to `sendChat`)
 * @param {object} [args.web] see `defaultWeb`
 * @param {object} [args.decision] see `defaultDecision`
 * @returns {Promise<{
 *   keys: string[], capped: boolean,
 *   questions: { items: { question: string, keys: string[] }[] } | { error: string },
 *   links: { off: true } | { error: string } | { groups: { query: string, links: object[], error?: string }[] },
 *   scores: { off: true } | { none: true } | { pending: true },
 *   scoring: Promise<{ items: object[], unscored: number } | { error: string }> | null,
 * }>}
 * Throws `OntologyError` only when nothing is selected. Everything else is reported inside the result.
 */
export async function runStudy({ record, keys, settings, signal, send = sendChat, web = defaultWeb, decision = defaultDecision }) {
  const wanted = (Array.isArray(keys) ? keys : []).filter((k) => record.terms.some((t) => t.key === k));
  const prompt = buildStudyPrompt(record, wanted); // throws when nothing is selected
  const capped = wanted.length > STUDY_LIMITS.maxSelected;
  web.reset(); // one click starts with a fresh web budget

  const questionsTask = (async () => {
    const reply = await send({ settings, message: prompt.message, history: [], tools: [], systemInstruction: prompt.systemInstruction, signal });
    return parseStudy(reply?.text, record, prompt.keys);
  })();

  const linksTask = (async () => {
    if (!web.isReady(settings)) return { off: true };
    const tool = web.searchTool(settings);
    if (!tool) return { off: true };
    const queries = studyQueries(record, prompt.keys);
    const settled = await Promise.allSettled(queries.map((query) => web.run(tool, { query }, settings)));
    const groups = settled.map((outcome, i) => (outcome.status === "fulfilled"
      ? { query: queries[i], links: normalizeLinks(outcome.value) }
      : { query: queries[i], links: [], error: message(outcome.reason, "The search failed.") }));
    return { groups };
  })();

  // the questions are rated in ONE decision request, started as soon as they are parsed. The result does not wait for it:
  // `scoring` settles later, with the ranked questions or an error, and never rejects.
  const scoring = decision.isReady(settings)
    ? questionsTask.then(async (items) => {
        if (!items.length) return { items, unscored: 0 };
        try {
          const { results } = await decision.decideMany({ settings, state: buildGraphState(record, prompt.keys), questions: buildQuestionScoring(items) });
          const ranked = rankQuestions(items, results);
          return { items: ranked, unscored: ranked.filter((item) => !item.score).length };
        } catch (err) {
          return { error: message(err, "The decision model call failed.") };
        }
      }, () => ({ error: "There were no questions to rate." }))
    : null;

  const [q, l] = await Promise.allSettled([questionsTask, linksTask]);
  const rated = scoring && q.status === "fulfilled" && q.value.length > 0;
  return {
    keys: prompt.keys,
    capped,
    questions: q.status === "fulfilled" ? { items: q.value } : { error: message(q.reason, "The model call failed.") },
    links: l.status === "fulfilled" ? l.value : { error: message(l.reason, "The search failed.") },
    scores: rated ? { pending: true } : decision.isReady(settings) ? { none: true } : { off: true },
    scoring: rated ? scoring : null,
  };
}

export { selectTerms, STUDY_LIMITS };
