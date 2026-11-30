import test from "node:test";
import assert from "node:assert/strict";
import { createTurnGate } from "../shared/ui/turn.js";
import { sendChat } from "../shared/llm/providers.js";

function setup() {
  const screen = { sendEnabled: true, thinking: false, log: [] };
  const gate = createTurnGate({
    onBegin: () => { screen.sendEnabled = false; screen.thinking = true; screen.log.push("begin"); },
    onEnd: () => { screen.sendEnabled = true; screen.thinking = false; screen.log.push("end"); },
  });
  return { gate, screen };
}

test("begin starts a turn with a live signal, and finish ends the current turn once", () => {
  const { gate, screen } = setup();
  assert.equal(gate.busy, false);
  const turn = gate.begin();
  assert.equal(gate.busy, true);
  assert.equal(gate.isCurrent(turn), true);
  assert.equal(turn.signal.aborted, false);
  assert.deepEqual([screen.sendEnabled, screen.thinking], [false, true]);
  assert.equal(gate.finish(turn), true);
  assert.deepEqual([screen.sendEnabled, screen.thinking, gate.busy], [true, false, false]);
  assert.equal(gate.finish(turn), false);
  assert.deepEqual(screen.log, ["begin", "end"]);
});

test("cancel aborts the signal and the turn stops being current at once", () => {
  const { gate } = setup();
  assert.equal(gate.cancel(), false);
  const turn = gate.begin();
  assert.equal(gate.cancel(), true);
  assert.equal(turn.signal.aborted, true);
  assert.equal(gate.isCurrent(turn), false);
  assert.equal(gate.busy, false);
  assert.equal(gate.cancel(), false);
});

test("finishing a cancelled turn changes nothing, so it cannot reset the next turn's screen", () => {
  const { gate, screen } = setup();
  const old = gate.begin();
  gate.cancel();
  const next = gate.begin(); // the new tab's turn
  assert.deepEqual([screen.sendEnabled, screen.thinking], [false, true]);
  assert.equal(gate.finish(old), false);
  assert.deepEqual([screen.sendEnabled, screen.thinking], [false, true], "the old turn must not touch the new turn's Send button or thinking line");
  assert.equal(gate.isCurrent(next), true);
  assert.equal(gate.finish(next), true);
  assert.deepEqual([screen.sendEnabled, screen.thinking], [true, false]);
});

test("begin while a turn is running cancels that turn first", () => {
  const { gate } = setup();
  const first = gate.begin();
  const second = gate.begin();
  assert.equal(first.signal.aborted, true);
  assert.equal(second.signal.aborted, false);
  assert.equal(gate.isCurrent(first), false);
  assert.equal(gate.isCurrent(second), true);
});

test("a callback is optional", () => {
  const gate = createTurnGate();
  const turn = gate.begin();
  assert.equal(gate.finish(turn), true);
});

/* A whole turn, driven the way the sidebars drive it. */

const realFetch = globalThis.fetch;
function geminiCallReply(name) {
  const body = { candidates: [{ content: { role: "model", parts: [{ functionCall: { name, args: {} } }] } }], usageMetadata: {} };
  return { ok: true, status: 200, statusText: "OK", text: async () => JSON.stringify(body) };
}
function geminiTextReply(text) {
  const body = { candidates: [{ content: { role: "model", parts: [{ text }] } }], usageMetadata: {} };
  return { ok: true, status: 200, statusText: "OK", text: async () => JSON.stringify(body) };
}
const settings = { llmProvider: "gemini", geminiApiKey: "test-key", geminiModel: "gemini-3.8-flash" };
const tool = { name: "slow", description: "d", inputSchema: { type: "object", properties: {} } };

test("B2: a tab switch mid-turn ends the old turn quietly and leaves the new tab's screen alone", async () => {
  const { gate, screen } = setup();
  const requests = [];
  globalThis.fetch = async () => {
    requests.push(1);
    return requests.length === 1 ? geminiCallReply("slow") : geminiTextReply("late answer");
  };
  try {
    let releaseTool;
    const toolGate = new Promise((resolve) => { releaseTool = resolve; });
    const shown = [];
    async function runTurn(label) {
      const turn = gate.begin();
      try {
        const reply = await sendChat({
          settings, message: label, tools: [tool], signal: turn.signal,
          executeTool: async () => { await toolGate; return "done"; },
        });
        if (gate.isCurrent(turn)) shown.push(`${label}: ${reply.text}`);
        return "completed";
      } catch (err) {
        if (!err?.cancelled && gate.isCurrent(turn)) shown.push(`${label} error: ${err.message}`);
        return err?.cancelled ? "cancelled" : "failed";
      } finally {
        gate.finish(turn);
      }
    }

    const first = runTurn("first");
    await new Promise((r) => setTimeout(r, 5)); // the model asked for the tool and it is running
    assert.deepEqual(screen.log, ["begin"]);

    gate.cancel(); // the user switches tabs
    screen.sendEnabled = true; // the sidebar resets its own screen for the new tab
    screen.thinking = false;

    releaseTool(); // the old tool finishes
    assert.equal(await first, "cancelled");
    assert.equal(requests.length, 1, "no second model call after the cancel");
    assert.deepEqual(shown, []);
    assert.deepEqual([screen.sendEnabled, screen.thinking], [true, false]);
    assert.deepEqual(screen.log, ["begin"], "the old turn must not run the end handler");
  } finally {
    globalThis.fetch = realFetch;
  }
});
