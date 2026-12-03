// Chat window. Every value is rendered with textContent.
// Assistant replies are formatted as Markdown by markdown.js, which also sets text with textContent only.

import { docOf, el } from "./dom.js";
import { renderMarkdown } from "./markdown.js";

const MAX_CARD_CHARS = 20000;

/** Icon and display name for each language model provider. Anything else gets the fallback. */
export const PROVIDER_DISPLAY = Object.freeze({
  gemini: { icon: "✨", name: "Gemini" },
  openai: { icon: "⚡", name: "OpenAI" },
  custom: { icon: "🤖", name: "OpenAI-compatible" },
});
const FALLBACK_ICON = "🤖";

export function providerDisplay(id) {
  const known = PROVIDER_DISPLAY[id];
  if (known) return known;
  return { icon: FALLBACK_ICON, name: typeof id === "string" && id ? id : "Model" };
}

/** Adds or removes one class name. Works with plain `className` strings. */
function setClass(node, name, on) {
  const names = String(node.className || "").split(/\s+/).filter((n) => n && n !== name);
  if (on) names.push(name);
  node.className = names.join(" ");
}

/** Footer labels longer than this are cut, with the full text on hover. */
export const FOOTER_LABEL_CHARS = 12;
export const CACHED_ICON = "♻️";

/** The first `max` characters (by code point, so an emoji is never split), plus "…" when cut. */
export function shorten(text, max = FOOTER_LABEL_CHARS) {
  const chars = [...String(text ?? "")];
  return chars.length > max ? `${chars.slice(0, max).join("")}…` : chars.join("");
}

const isCount = (n) => typeof n === "number" && Number.isFinite(n);
const formatCount = (n) => (isCount(n) ? n.toLocaleString() : "0");

function stringify(value) {
  let text;
  if (typeof value === "string") text = value;
  else {
    try {
      text = JSON.stringify(value, null, 2);
    } catch {
      text = String(value);
    }
    if (text === undefined) text = String(value);
  }
  return text.length > MAX_CARD_CHARS ? `${text.slice(0, MAX_CARD_CHARS)}\n…[truncated for display]` : text;
}

/**
 * @param {object} options
 * @param {HTMLElement} options.container
 * @param {string} [options.emptyState] text shown while the log is empty
 * @param {(text: string) => void | Promise<void>} [options.onSend]
 * @param {() => void} [options.onClear]
 * @param {(event: object) => void} [options.onTrace] called for every item added to the log
 */
export function mountChat({ container, emptyState = "", onSend, onClear, onTrace } = {}) {
  if (!container) throw new Error("mountChat requires a container.");
  const doc = docOf(container);

  const root = el(doc, "div", "chat");
  const log = el(doc, "div", "chat-log");
  log.setAttribute("role", "log");
  log.setAttribute("aria-live", "polite");
  const thinking = el(doc, "div", "chat-thinking");
  thinking.hidden = true;
  const form = el(doc, "form", "chat-form");
  const input = el(doc, "textarea", "chat-input");
  input.setAttribute("rows", "1");
  input.setAttribute("aria-label", "Message");
  const sendButton = el(doc, "button", "primary", "Send");
  sendButton.type = "submit";
  const clearButton = el(doc, "button", "", "Clear");
  clearButton.type = "button";
  form.append(input, sendButton, clearButton);
  root.append(log, thinking, form);
  container.replaceChildren(root);

  let sendEnabled = true;
  let emptyNode = null;

  function showEmpty() {
    if (!emptyState || emptyNode) return;
    emptyNode = el(doc, "p", "chat-empty", emptyState);
    log.append(emptyNode);
  }

  function add(node) {
    if (emptyNode) {
      emptyNode.remove();
      emptyNode = null;
    }
    log.append(node);
    log.scrollTop = log.scrollHeight;
    return node;
  }

  function trace(event) {
    if (typeof onTrace !== "function") return;
    try {
      onTrace(event);
    } catch {
      // tracing must never break the chat
    }
  }

  /** Provider, model, and token usage. Null when there is nothing to show. */
  function attribution({ usage, provider, model }) {
    const hasUsage = usage && typeof usage === "object" && [usage.totalTokens, usage.promptTokens, usage.completionTokens].some(isCount);
    const hasModel = typeof model === "string" && model.trim() !== "";
    if (!hasUsage && !hasModel) return null;
    const box = el(doc, "span", "msg-attribution");
    // The provider is only its icon, and the model is cut to 12 characters. Hovering either shows both in full.
    const { icon, name } = providerDisplay(provider);
    const full = hasModel ? `${name} · ${model.trim()}` : name;
    if (provider || hasModel) {
      const chip = el(doc, "span", "provider-chip", icon);
      chip.setAttribute("title", full);
      chip.setAttribute("aria-label", name);
      chip.setAttribute("role", "img");
      box.append(chip);
    }
    if (hasModel) {
      const pill = el(doc, "span", "model-pill", shorten(model.trim()));
      pill.setAttribute("title", full);
      box.append(pill);
    }
    if (hasUsage) {
      const total = isCount(usage.totalTokens) ? usage.totalTokens : (usage.promptTokens || 0) + (usage.completionTokens || 0);
      box.append(el(doc, "span", "token-summary", `${formatCount(total)} tokens (${formatCount(usage.promptTokens)} in / ${formatCount(usage.completionTokens)} out)`));
      if (isCount(usage.cachedTokens) && usage.cachedTokens > 0) box.append(el(doc, "span", "cached-pill", `${CACHED_ICON} ${formatCount(usage.cachedTokens)} cached`));
    }
    return box;
  }

  /**
   * A quiet star toggle. `onToggle(next)` returns (or resolves to) true when the change took effect; anything else,
   * or a thrown error, leaves the star as it was.
   */
  function starButton(bubble, { saved = false, onToggle, savedLabel = "Saved as a note", unsavedLabel = "Save as a note" }) {
    const button = el(doc, "button", "msg-star");
    button.type = "button";
    let state = Boolean(saved);
    const render = (tooltip) => {
      button.textContent = state ? "★" : "☆";
      button.setAttribute("aria-pressed", String(state));
      button.setAttribute("aria-label", state ? savedLabel : unsavedLabel);
      button.setAttribute("title", tooltip || (state ? savedLabel : unsavedLabel));
      setClass(button, "is-saved", state);
      setClass(bubble, "is-starred", state);
    };
    render();
    button.addEventListener("click", async () => {
      if (button.disabled) return;
      button.disabled = true;
      const next = !state;
      let tooltip;
      try {
        const ok = await onToggle?.(next);
        if (ok === true) state = next;
        else tooltip = "Could not change this. Try again.";
      } catch (err) {
        tooltip = `Could not change this: ${err?.message || err}`;
      }
      button.disabled = false;
      render(tooltip);
    });
    return button;
  }

  /**
   * Shows a reply as formatted Markdown. If formatting fails for any reason, or comes out empty, the original
   * text is shown instead. Nothing is added to `node` until the whole formatted view has been built.
   */
  function setReplyContent(node, text) {
    const raw = String(text ?? "");
    try {
      const blocks = [...renderMarkdown(doc, raw).children];
      if (raw.trim() && !blocks.length) throw new Error("Nothing to show.");
      node.append(...blocks);
      node.className = "msg-text md";
    } catch {
      node.textContent = raw;
    }
  }

  function appendUser(text) {
    trace({ kind: "user", text: String(text) });
    return add(el(doc, "div", "msg msg-user", text));
  }

  /**
   * `info` is `{ provider, model, star }`. `provider` is gemini, openai, or custom. `star` adds the note toggle:
   * `{ saved?, onToggle(next), savedLabel?, unsavedLabel? }`. The footer is one line: attribution on the left,
   * the star on the right. It is left out when there is neither.
   */
  function appendAssistant(text, usage, info = {}) {
    const bubble = el(doc, "div", "msg msg-assistant");
    const body = el(doc, "div", "msg-text");
    setReplyContent(body, text);
    bubble.append(body);
    const meta = attribution({ usage, provider: info?.provider, model: info?.model });
    const star = info?.star ? starButton(bubble, info.star) : null;
    if (meta || star) {
      const footer = el(doc, "div", meta ? "msg-footer" : "msg-footer msg-footer-bare");
      if (meta) footer.append(meta);
      if (star) footer.append(star);
      bubble.append(footer);
    }
    trace({ kind: "assistant", text: String(text), usage, provider: info?.provider, model: info?.model });
    return add(bubble);
  }

  function card({ kind, name, badges, body, isError }) {
    const details = el(doc, "details", `card card-${kind}${isError ? " card-error" : ""}`);
    const summary = el(doc, "summary");
    // ↗ is a request (the model's tool call), ↙ is the response. The title text already says which, so the sign is decoration.
    const sign = el(doc, "span", "card-sign", kind === "call" ? "↗" : "↙");
    sign.setAttribute("aria-hidden", "true");
    summary.append(sign, el(doc, "span", "card-title", `${kind === "call" ? "Tool call" : isError ? "Tool error" : "Tool result"}: ${name}`));
    for (const badge of Array.isArray(badges) ? badges : []) summary.append(el(doc, "span", "badge", badge));
    details.append(summary, el(doc, "pre", "card-body", stringify(body)));
    return add(details);
  }

  /** `badges` is a list of short strings, for example an origin or "read-only". */
  function appendToolCall({ name, args, badges } = {}) {
    trace({ kind: "tool_call", name, args });
    return card({ kind: "call", name: String(name), badges, body: args ?? {} });
  }

  function appendToolResult({ name, result, isError = false, badges } = {}) {
    trace({ kind: "tool_result", name, isError });
    return card({ kind: "result", name: String(name), badges, body: result, isError });
  }

  /** A row of short labels, such as the sources behind the next answer. */
  function appendChips(chips) {
    const list = (Array.isArray(chips) ? chips : []).filter((c) => typeof c === "string" && c);
    if (!list.length) return null;
    const row = el(doc, "div", "chips");
    for (const chip of list) row.append(el(doc, "span", "badge chip", chip));
    trace({ kind: "chips", chips: list });
    return add(row);
  }

  function appendError(message) {
    trace({ kind: "error", message: String(message) });
    const node = el(doc, "div", "msg msg-error", message);
    node.setAttribute("role", "alert");
    return add(node);
  }

  function showThinking(label = "Thinking…") {
    thinking.textContent = label;
    thinking.hidden = false;
  }

  function hideThinking() {
    thinking.hidden = true;
    thinking.textContent = "";
  }

  function clear() {
    log.replaceChildren();
    emptyNode = null;
    hideThinking();
    showEmpty();
  }

  function setSendEnabled(enabled) {
    sendEnabled = Boolean(enabled);
    sendButton.disabled = !sendEnabled;
  }

  async function submit() {
    const text = input.value.trim();
    if (!text || !sendEnabled) return;
    input.value = "";
    appendUser(text);
    try {
      await onSend?.(text);
    } catch (err) {
      appendError(err?.message || err);
    }
  }

  form.addEventListener("submit", (event) => {
    event.preventDefault?.();
    submit();
  });
  input.addEventListener("keydown", (event) => {
    if (event.key === "Enter" && !event.shiftKey && !event.isComposing) {
      event.preventDefault?.();
      submit();
    }
  });
  clearButton.addEventListener("click", () => {
    clear();
    onClear?.();
  });

  showEmpty();

  return {
    appendUser,
    appendAssistant,
    appendToolCall,
    appendToolResult,
    appendError,
    appendChips,
    showThinking,
    hideThinking,
    clear,
    getInput: () => input.value,
    setInput: (text) => {
      input.value = String(text ?? "");
    },
    setSendEnabled,
  };
}
