import test from "node:test";
import assert from "node:assert/strict";
import { DATE_LINE, QUERY_PREFIX, monthYear, fillDate, datedQuery } from "../shared/llm/date-suffix.js";
import { buildSystemInstruction as agentPrompt } from "../agent/tools.js";
import { buildSystemInstruction as readerPrompt } from "../reader/prompt.js";
import { sendChat } from "../shared/llm/providers.js";

const DEC = new Date(2026, 11, 15);

test("monthYear gives the month name and the year, nothing finer", () => {
  assert.deepEqual(monthYear(DEC), { month: "December", year: "2026" });
  assert.deepEqual(monthYear(new Date(2027, 0, 31, 23, 59)), { month: "January", year: "2027" });
});

test("fillDate replaces both placeholders and leaves other text alone", () => {
  assert.equal(DATE_LINE, "as of {current_month}, {current_year}");
  assert.equal(fillDate(DATE_LINE, DEC), "as of December, 2026");
  assert.equal(fillDate("no placeholders here", DEC), "no placeholders here");
});

test("the agent and reader prompts end with the date line", () => {
  assert.ok(agentPrompt().endsWith(`\n${DATE_LINE}`));
  assert.ok(readerPrompt({ snapshot: null }).endsWith(`\n${DATE_LINE}`));
});

test("sendChat fills the date just before sending, so no placeholder reaches the model", async () => {
  const realFetch = globalThis.fetch;
  const sent = [];
  globalThis.fetch = async (url, init) => {
    sent.push(JSON.parse(init.body));
    return { ok: true, status: 200, statusText: "OK", text: async () => JSON.stringify({ candidates: [{ content: { parts: [{ text: "hi" }] } }] }) };
  };
  try {
    await sendChat({ settings: { llmProvider: "gemini", geminiApiKey: "K", geminiModel: "m" }, message: "hello", systemInstruction: agentPrompt() });
  } finally {
    globalThis.fetch = realFetch;
  }
  const text = sent[0].systemInstruction.parts[0].text;
  const { month, year } = monthYear();
  assert.ok(text.endsWith(`as of ${month}, ${year}`), text.slice(-60));
  assert.ok(!text.includes("{current_"));
});

test("web search queries get the date as a prefix", () => {
  assert.equal(QUERY_PREFIX, "as of {current_month}, {current_year}, ");
  assert.equal(datedQuery("whale diet", DEC), "as of December, 2026, whale diet");
  assert.ok(!datedQuery("x").includes("{current_"));
});

/* ---- the date line on the OpenAI path and across tool steps ---- */

function mockFetch(replies) {
  const realFetch = globalThis.fetch;
  const sent = [];
  globalThis.fetch = async (url, init) => {
    sent.push(JSON.parse(init.body));
    const body = replies.shift();
    return { ok: true, status: 200, statusText: "OK", text: async () => JSON.stringify(body) };
  };
  return { sent, restore: () => { globalThis.fetch = realFetch; } };
}

const dateLine = () => { const { month, year } = monthYear(); return `as of ${month}, ${year}`; };
const count = (text, part) => text.split(part).length - 1;

test("OpenAI-compatible chat: the system message ends with the filled date line", async () => {
  const mock = mockFetch([{ choices: [{ message: { role: "assistant", content: "hi" } }] }]);
  try {
    await sendChat({
      settings: { llmProvider: "openai", openaiApiKey: "K", openaiBaseUrl: "https://api.openai.com/v1", openaiModel: "m" },
      message: "hello",
      systemInstruction: readerPrompt({ snapshot: null }),
    });
  } finally {
    mock.restore();
  }
  const system = mock.sent[0].messages.find((m) => m.role === "system").content;
  assert.ok(system.endsWith(dateLine()), system.slice(-60));
  assert.ok(!system.includes("{current_"));
});

test("a turn with a tool call sends the same date line, exactly once, in every model request", async () => {
  const mock = mockFetch([
    { candidates: [{ content: { role: "model", parts: [{ functionCall: { name: "echo", args: {} } }] } }] },
    { candidates: [{ content: { role: "model", parts: [{ text: "done" }] } }] },
  ]);
  const echo = { name: "echo", description: "Echo", inputSchema: { type: "object", properties: {} } };
  try {
    await sendChat({
      settings: { llmProvider: "gemini", geminiApiKey: "K", geminiModel: "m" },
      message: "hello",
      tools: [echo],
      executeTool: async () => ({ ok: true }),
      systemInstruction: agentPrompt(),
    });
  } finally {
    mock.restore();
  }
  assert.equal(mock.sent.length, 2);
  const [first, second] = mock.sent.map((b) => b.systemInstruction.parts[0].text);
  assert.equal(first, second);
  assert.equal(count(first, dateLine()), 1);
  assert.ok(!first.includes("{current_"));
});
