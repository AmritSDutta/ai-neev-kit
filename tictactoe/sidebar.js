// Side panel: decision model setup at the top, then the game. Every value is rendered with textContent.

import { DECISION_PROVIDERS, decisionReady } from "../shared/decision/index.js";
import { DEFAULT_OPENAI_MODEL, GEMINI_DECISION_MODELS, JEV_MODELS } from "../shared/data/settings.js";
import { defaultDeps } from "../shared/ui/settings.js";
import { applyTheme, mountThemeSelector } from "../shared/ui/theme.js";
import { createTurnGate } from "../shared/ui/turn.js";
import { showVersion } from "../shared/ui/version.js";
import { el, uniqueId } from "../shared/ui/dom.js";
import { redact } from "../shared/web/http.js";
import { cellName, emptyBoard, fallbackMove, isFull, otherMark, winnerOf } from "./game.js";
import { askMove } from "./move.js";
import { createTicTacToeStore } from "./store.js";

const PROVIDER_LABELS = { none: "None", jev: "Jev", gemini: "Gemini", openai: "OpenAI" };
const KEY_FIELD = { jev: "jevApiKey", gemini: "geminiApiKey", openai: "openaiApiKey" };
const MODEL_FIELD = { jev: "jevDecisionModel", gemini: "decisionGeminiModel", openai: "decisionOpenaiModel" };
const KEY_HINT = {
  jev: "A TypeSafe API key from console.typesafe.ai. Paste the full key, not the masked one.",
  gemini: "Your Google Gemini API key.",
  openai: "Your OpenAI API key. Decisions always go to api.openai.com.",
};

const $ = (id) => document.getElementById(id);
const opponentOf = (settings) => (settings?.opponent === "model" ? "model" : "local");

function modelSummary(settings) {
  const provider = settings.decisionProvider;
  if (!KEY_FIELD[provider]) return "not set up";
  return `${PROVIDER_LABELS[provider]} · ${settings[MODEL_FIELD[provider]]}`;
}

async function main() {
  showVersion({ ext: chrome, node: $("app-version") });
  const store = createTicTacToeStore();
  let { settings, unreadable } = await loadWithStatus();
  applyTheme(document, settings.theme);

  async function loadWithStatus() {
    const loaded = await store.loadSettingsWithStatus();
    return { settings: loaded.settings, unreadable: loaded.unreadable };
  }

  /* ---------- game state ---------- */

  const scores = { human: 0, extension: 0, draws: 0 };
  // phase: human (your turn) | thinking | blocked (extension's turn, opponent not ready) | error | over
  const game = { board: emptyBoard(), me: "O", human: "X", mode: "local", phase: "human", started: false, winLine: [], result: null, note: "", live: null };
  const gate = createTurnGate({ onBegin: () => render(), onEnd: () => render() });

  const canPlay = () => game.mode === "local" || decisionReady(settings);
  const inProgress = () => game.started && game.phase !== "over";
  const starter = () => document.querySelector('input[name="starter"]:checked')?.value ?? "me";

  function newGame() {
    gate.cancel(); // drops a pending model answer
    const extensionStarts = starter() === "extension";
    game.board = emptyBoard();
    game.mode = opponentOf(settings);
    game.human = extensionStarts ? "O" : "X";
    game.me = otherMark(game.human);
    game.winLine = [];
    game.result = null;
    game.note = "";
    game.live = null;
    game.started = extensionStarts;
    game.phase = extensionStarts ? "blocked" : "human";
    render();
    if (extensionStarts) extensionMove();
  }

  function place(cell, mark) {
    game.board[cell] = mark;
    game.started = true;
    const won = winnerOf(game.board);
    if (won) {
      game.winLine = won.line;
      game.result = won.mark === game.human ? "human" : "extension";
    } else if (isFull(game.board)) {
      game.result = "draw";
    }
    if (game.result) {
      game.phase = "over";
      if (game.result === "human") scores.human += 1;
      else if (game.result === "extension") scores.extension += 1;
      else scores.draws += 1;
    }
    return Boolean(game.result);
  }

  const modelLabel = () => `${PROVIDER_LABELS[settings.decisionProvider] ?? settings.decisionProvider} · ${settings[MODEL_FIELD[settings.decisionProvider]]}`;
  const cellText = (cell) => `cell ${cell} (${cellName(cell)})`;

  async function extensionMove() {
    if (!canPlay()) {
      game.phase = "blocked";
      render();
      return;
    }
    game.note = "";
    if (game.mode === "local") {
      const cell = fallbackMove(game.board, game.me);
      game.phase = "human";
      game.live = { text: `⚙️ Minimax played ${cellText(cell)}`, bad: false };
      place(cell, game.me);
      render();
      return;
    }
    const turn = gate.begin();
    const label = modelLabel();
    game.phase = "thinking";
    game.live = { text: `🧠 Asking ${label}…`, bad: false };
    render();
    try {
      const { cell, provider, model, latencyMs } = await askMove({ settings, board: game.board, me: game.me });
      if (!gate.isCurrent(turn)) return;
      game.phase = "human";
      const who = provider && model ? `${PROVIDER_LABELS[provider] ?? provider} · ${model}` : label;
      game.live = { text: `🧠 ${who} answered ${cellText(cell)}${Number.isFinite(latencyMs) ? ` · ${latencyMs} ms` : ""}`, bad: false };
      place(cell, game.me);
    } catch (err) {
      if (!gate.isCurrent(turn)) return;
      game.phase = "error";
      game.note = redact(err?.message || err, secrets());
      game.live = { text: `⚠️ ${game.note}`, bad: true };
    } finally {
      gate.finish(turn);
    }
  }

  function humanMove(cell) {
    if (game.phase !== "human" || !canPlay() || game.board[cell] !== "") return;
    if (!place(cell, game.human)) extensionMove();
    render();
  }

  const secrets = () => [settings.jevApiKey, settings.geminiApiKey, settings.openaiApiKey, settings.customApiKey];

  /* ---------- rendering ---------- */

  const boardEl = $("board");
  const cells = [];
  for (let i = 0; i < 9; i += 1) {
    const button = el(document, "button", "ttt-cell");
    button.type = "button";
    button.addEventListener("click", () => humanMove(i));
    boardEl.append(button);
    cells.push(button);
  }

  function statusText() {
    switch (game.phase) {
      case "thinking": return "🤔 Thinking…";
      case "blocked": return "⏳ Waiting";
      case "error": return "⚠️ Cannot move";
      case "over": return game.result === "human" ? "🏆 You win" : game.result === "extension" ? "🧠 Extension wins" : "🤝 Draw";
      default: return "🎯 Your turn";
    }
  }

  function render() {
    const boardOn = game.phase === "human" && canPlay();
    cells.forEach((button, i) => {
      const mark = game.board[i];
      button.textContent = mark;
      button.className = `ttt-cell${mark ? ` mark-${mark}` : ""}${game.winLine.includes(i) ? " win" : ""}`;
      button.disabled = !boardOn || mark !== "";
      button.setAttribute("aria-label", `${cellName(i).replace(/^r/, "R")}, ${mark || "empty"}`);
    });
    $("marks").textContent = `🧑 ${game.human} · 🧠 ${game.me}`;
    $("marks").setAttribute("aria-label", `You are ${game.human}, Extension is ${game.me}`);
    $("status").textContent = statusText();
    const opponent = game.mode === "model" ? "Model" : "Local";
    $("scores").textContent = `🧑 ${scores.human} · 🧠 ${scores.extension} · 🤝 ${scores.draws} (${opponent})`;
    $("scores").setAttribute("aria-label", `You ${scores.human}, Extension ${scores.extension}, Draws ${scores.draws}, opponent ${opponent}`);
    const live = $("live");
    live.hidden = !game.live;
    live.textContent = game.live?.text ?? "";
    live.className = `ttt-live${game.live?.bad ? " bad" : ""}`;
    $("retry").hidden = game.phase !== "error";

    const lock = inProgress();
    for (const radio of document.querySelectorAll('input[name="opponent"]')) radio.disabled = lock;
    $("opponent-choice").classList.toggle("locked", lock);
    for (const radio of document.querySelectorAll('input[name="opponent"]')) radio.checked = radio.value === opponentOf(settings);

    const banner = $("banner");
    const needSetup = game.mode === "model" && !decisionReady(settings);
    banner.hidden = !needSetup;
    banner.textContent = needSetup ? "The decision model is not set up. Set it up above, or start a new game with the Local opponent." : "";

    const choice = opponentOf(settings) === "model" ? `Decision model (${modelSummary(settings)})` : "Local";
    $("opponent-summary").textContent = `Opponent for new games: ${choice}`;
    const state = $("setup-state");
    const ready = decisionReady(settings);
    state.textContent = ready ? `✅ ${modelSummary(settings)}` : "⚠️ not set up";
    state.className = `ttt-setup-state${ready ? " ready" : ""}`;
  }

  /** Brings the game in line with settings that changed (a Save, or a change from elsewhere). */
  function settingsChanged() {
    if (game.phase === "blocked" && canPlay()) extensionMove(); // the extension was waiting for its opponent to be ready
    render();
  }

  /* ---------- controls ---------- */

  $("new-game").addEventListener("click", newGame);
  $("retry").addEventListener("click", extensionMove);
  $("reset-scores").addEventListener("click", () => {
    scores.human = 0;
    scores.extension = 0;
    scores.draws = 0;
    render();
  });
  for (const radio of document.querySelectorAll('input[name="opponent"]')) {
    radio.addEventListener("change", async () => {
      try {
        settings = await store.saveSettings({ opponent: radio.value });
      } catch (err) {
        say(redact(err?.message || err, secrets()), false);
      }
      // Before the first move nothing is committed yet, so the next game starts at once with the new opponent.
      if (!inProgress() && !game.started) newGame();
      else render();
    });
  }
  $("starter-choice").addEventListener("change", () => {
    if (!inProgress() && !game.started) newGame();
  });

  const themeSelector = mountThemeSelector({
    select: $("theme-picker"),
    document,
    value: settings.theme,
    save: async (id) => { settings = await store.saveSettings({ theme: id }); },
    onSaveError: (err) => { $("status").textContent = `Could not save the theme: ${err?.message || err}`; },
  });

  /* ---------- decision model setup ---------- */

  const form = {};
  const panels = {};
  const result = el(document, "p", "ttt-result muted");
  result.setAttribute("role", "status");

  function addField(parent, labelText, control, hint) {
    const wrap = el(document, "div", "field");
    control.id = uniqueId("tt");
    const label = el(document, "label", "", labelText);
    label.htmlFor = control.id;
    wrap.append(label, control);
    if (hint) wrap.append(el(document, "span", "muted", hint));
    parent.append(wrap);
  }

  function input(type) {
    const node = el(document, "input");
    node.type = type;
    node.setAttribute("autocomplete", "off");
    node.setAttribute("spellcheck", "false");
    return node;
  }

  function select(values) {
    const node = el(document, "select");
    for (const v of values) {
      const o = el(document, "option", "", PROVIDER_LABELS[v] ?? v);
      o.value = v;
      node.append(o);
    }
    return node;
  }

  const body = $("setup-body");
  body.className = "ttt-setup-body";
  form.provider = select(DECISION_PROVIDERS);
  addField(body, "Provider", form.provider);
  form.provider.addEventListener("change", showPanel);

  for (const provider of ["jev", "gemini", "openai"]) {
    const panel = el(document, "div", "ttt-setup-body");
    form[KEY_FIELD[provider]] = input("password");
    addField(panel, "API key", form[KEY_FIELD[provider]], KEY_HINT[provider]);
    if (provider === "openai") form[MODEL_FIELD[provider]] = input("text");
    else form[MODEL_FIELD[provider]] = select(provider === "jev" ? JEV_MODELS : GEMINI_DECISION_MODELS);
    addField(panel, "Model", form[MODEL_FIELD[provider]]);
    panels[provider] = panel;
    body.append(panel);
  }
  const unreadableNote = el(document, "p", "muted");
  body.append(unreadableNote);

  const row = el(document, "div", "ttt-actions");
  const save = el(document, "button", "primary", "Save");
  save.type = "button";
  const test = el(document, "button", "", "Test");
  test.type = "button";
  row.append(save, test);
  body.append(row, result);

  function fillForm() {
    form.provider.value = settings.decisionProvider;
    for (const provider of ["jev", "gemini", "openai"]) {
      form[KEY_FIELD[provider]].value = settings[KEY_FIELD[provider]] ?? "";
      form[MODEL_FIELD[provider]].value = settings[MODEL_FIELD[provider]] ?? (provider === "openai" ? DEFAULT_OPENAI_MODEL : "");
    }
    const names = unreadable.filter((k) => Object.values(KEY_FIELD).includes(k));
    unreadableNote.textContent = names.length ? "A saved key could not be read on this device. Enter it again and save." : "";
    showPanel();
  }

  function showPanel() {
    for (const provider of Object.keys(panels)) panels[provider].hidden = provider !== form.provider.value;
  }

  function formValues() {
    const out = { decisionProvider: form.provider.value };
    for (const provider of ["jev", "gemini", "openai"]) {
      out[KEY_FIELD[provider]] = form[KEY_FIELD[provider]].value.trim();
      out[MODEL_FIELD[provider]] = form[MODEL_FIELD[provider]].value.trim();
    }
    return out;
  }

  function say(text, ok) {
    result.textContent = text;
    result.className = `ttt-result ${ok ? "ok" : "bad"}`;
  }

  save.addEventListener("click", async () => {
    try {
      const values = formValues();
      settings = await store.saveSettings(values);
      ({ unreadable } = await loadWithStatus());
      fillForm();
      say("Saved.", true);
      if (decisionReady(settings)) $("setup").open = false;
      settingsChanged();
    } catch (err) {
      say(redact(err?.message || err, secrets()), false);
    }
  });

  test.addEventListener("click", async () => {
    const trial = { ...settings, ...formValues() };
    if (!decisionReady(trial)) {
      say("Choose a provider and enter its key.", false);
      return;
    }
    test.disabled = true;
    say("Testing...", true);
    try {
      const res = await defaultDeps.testDecision(trial);
      say(`OK in ${res.latencyMs} ms (${res.detail}).`, true);
    } catch (err) {
      say(redact(err?.message || err, [trial.jevApiKey, trial.geminiApiKey, trial.openaiApiKey]), false);
    } finally {
      test.disabled = false;
    }
  });

  /* ---------- start ---------- */

  fillForm();
  $("setup").open = !decisionReady(settings);
  newGame();

  // A change made elsewhere (another panel, a restore) follows. The form is not rewritten, so typing is never lost.
  store.onChanged((next) => {
    settings = next;
    themeSelector.sync(next.theme);
    settingsChanged();
  });
}

main();
