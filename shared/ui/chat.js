// Chat window. Every value is rendered with textContent.

import { docOf, el } from "./dom.js";

const MAX_CARD_CHARS = 20000;

function formatNumber(n) {
  return Number.isFinite(n) ? String(n) : "–";
}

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
 * @param {(info: { text: string, usage?: object }) => string | undefined} [options.getAssistantMeta]
 */
export function mountChat({ container, emptyState = "", onSend, onClear, onTrace, getAssistantMeta } = {}) {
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

  function usageBadge(usage) {
    const badge = el(
      doc, "span", "badge token-badge",
      `${formatNumber(usage.totalTokens)} total · ${formatNumber(usage.promptTokens)} in · ${formatNumber(usage.completionTokens)} out · ${formatNumber(usage.cachedTokens)} cached`,
    );
    badge.setAttribute("title", "Token usage: total, input, output, cached");
    return badge;
  }

  function appendUser(text) {
    trace({ kind: "user", text: String(text) });
    return add(el(doc, "div", "msg msg-user", text));
  }

  function appendAssistant(text, usage) {
    const bubble = el(doc, "div", "msg msg-assistant");
    bubble.append(el(doc, "div", "msg-text", text));
    const footer = el(doc, "div", "msg-footer");
    if (usage && typeof usage === "object") footer.append(usageBadge(usage));
    let meta;
    if (typeof getAssistantMeta === "function") {
      try {
        meta = getAssistantMeta({ text: String(text), usage });
      } catch {
        meta = undefined;
      }
    }
    if (typeof meta === "string" && meta) footer.append(el(doc, "span", "badge meta-badge", meta));
    if (footer.children.length) bubble.append(footer);
    trace({ kind: "assistant", text: String(text), usage });
    return add(bubble);
  }

  function card({ kind, name, badges, body, isError }) {
    const details = el(doc, "details", `card card-${kind}${isError ? " card-error" : ""}`);
    const summary = el(doc, "summary");
    summary.append(el(doc, "span", "card-title", `${kind === "call" ? "Tool call" : isError ? "Tool error" : "Tool result"}: ${name}`));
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
