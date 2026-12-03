// The Check tools button and its result region. It follows the tool list and cancels a review the list has outrun.

import { docOf } from "../../shared/ui/dom.js";
import { MAX_REVIEWED_TOOLS } from "./prompt.js";
import { runToolCheck } from "./run.js";
import { renderCheckCard } from "./view.js";

export const TITLE_READY = "Check these tools against the current WebMCP standard";
export const TITLE_NO_TOOLS = "No page tools to check";
export const TITLE_PAUSED = "This tab is paused";
export const TITLE_RUNNING = "Checking the tools…";

const MAX_ORIGINS_SHOWN = 3;

/** A short stable fingerprint (djb2) of text. Only used to notice that the tool list changed. */
function hash(text) {
  let h = 5381;
  for (let i = 0; i < text.length; i++) h = ((h << 5) + h + text.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}

function signatureOf(tools) {
  let text = "";
  for (const t of tools) {
    let schema = "";
    try { schema = JSON.stringify(t.inputSchema ?? null); } catch { schema = "?"; }
    text += `${t.origin}|${t.frameId}|${t.name}|${t.description}|${schema}|${t.annotations?.readOnlyHint === true}|${t.annotations?.consequentialHint === true}\n`;
  }
  return `${tools.length}:${hash(text)}`;
}

/**
 * @param {object} options
 * @param {HTMLElement} options.button      the Check tools button
 * @param {HTMLElement} options.host        the empty region the card goes in
 * @param {() => object} options.getSettings the latest settings
 * @param {(settings: object) => boolean} options.isReady whether a language model is set up
 * @param {(request: object) => Promise<string>} options.requestApproval shows the approval bar
 * @param {() => boolean} [options.isBusy] true while a chat reply is being written. The review shares the web budget with chat, so it waits
 * @param {{ save(record: object): Promise<boolean> }} [options.store] saves a successful review for the settings page. A failing or missing store never stops the short card from showing its own result
 * @param {() => void} [options.onOpenFull] opens the settings page at the full result. Omitting it shows the review in full, with no link (used when the card is not in the side panel)
 * @param {{ runToolCheck?: Function }} [options.deps]
 * @returns {{ update(state: { tools: object[], paused: boolean }): void }}
 */
export function mountToolCheck({ button, host, getSettings, isReady, requestApproval, isBusy = () => false, store, onOpenFull, deps = {} }) {
  const doc = docOf(button);
  const run = deps.runToolCheck ?? runToolCheck;
  let tools = [];
  let signature = "";
  let paused = false;
  let running = null; // { controller }
  let runId = 0;

  function setButton() {
    const blocked = running ? TITLE_RUNNING : paused ? TITLE_PAUSED : !tools.length ? TITLE_NO_TOOLS : null;
    button.disabled = blocked !== null;
    button.setAttribute("title", blocked ?? TITLE_READY);
    button.setAttribute("aria-busy", String(Boolean(running)));
  }

  function clear() {
    host.replaceChildren();
    host.hidden = true;
  }

  function abort() {
    if (running) running.controller.abort();
    running = null;
    runId += 1; // a result that arrives later is for a list that is gone
  }

  function show(state, { focus = false } = {}) {
    const { card, heading } = renderCheckCard(doc, state, { onClose: () => { abort(); clear(); setButton(); }, onOpenFull });
    host.replaceChildren(card);
    host.hidden = false;
    if (focus) heading.focus?.();
  }

  async function start() {
    if (button.disabled) return;
    if (isBusy()) {
      show({ kind: "busy" }, { focus: true });
      return;
    }
    const id = ++runId;
    const controller = new AbortController();
    running = { controller };
    setButton();
    const settings = getSettings();
    if (!isReady(settings)) {
      running = null;
      setButton();
      show({ kind: "setup" }, { focus: true });
      return;
    }
    show({ kind: "running" });
    const snapshot = tools.slice();
    try {
      const out = await run({ settings, tools: snapshot, requestApproval, signal: controller.signal });
      if (id !== runId) return;
      running = null;
      setButton();
      const origins = [...new Set(snapshot.map((t) => t.origin).filter(Boolean))];
      const shown = origins.length > MAX_ORIGINS_SHOWN ? [...origins.slice(0, MAX_ORIGINS_SHOWN), "…"] : origins;
      const checked = Math.min(snapshot.length, MAX_REVIEWED_TOOLS);
      if (out.review) {
        // The stored record keeps the full origin list; only the side panel's own display truncates it.
        store?.save({ review: out.review, checked, origins, hostsRead: out.hostsRead, webToolCount: out.webToolCount, baseline: out.baseline ?? null }).catch(() => {});
      }
      show(
        out.review
          ? { kind: "review", review: out.review, checked, origins: shown, hostsRead: out.hostsRead, webToolCount: out.webToolCount, baseline: out.baseline ?? null }
          : { kind: "unreadable", raw: out.raw },
        { focus: true },
      );
    } catch (err) {
      if (id !== runId || err?.cancelled) return; // the list changed or the tab paused: nothing to show
      running = null;
      setButton();
      show({ kind: "error", message: String(err?.message || err) }, { focus: true });
    }
  }

  button.addEventListener("click", () => { start(); });
  host.hidden = true;

  return {
    /** Called whenever the panel shows a tool list. A new list, a pause, or no tools removes the card and cancels a review. */
    update({ tools: next, paused: isPaused }) {
      const list = Array.isArray(next) ? next : [];
      const nextSignature = list.length ? signatureOf(list) : "";
      const changed = nextSignature !== signature;
      tools = list;
      signature = nextSignature;
      paused = Boolean(isPaused);
      if (changed || paused || !list.length) {
        abort();
        clear();
      }
      setButton();
    },
  };
}
