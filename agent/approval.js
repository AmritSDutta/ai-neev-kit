// The approval bar for tool calls that can change a page. DOM only, no chrome.* here.
// Shows Tool, From, and the full arguments, with Allow once, Always allow from this origin, and Deny.

import { docOf, el } from "../shared/ui/dom.js";
import { APPROVAL_CHOICES } from "./guard.js";

function stringify(value) {
  try {
    return JSON.stringify(value ?? {}, null, 2);
  } catch {
    return String(value);
  }
}

/** `container` is an element that stays in the page. Returns `{ request }`. */
export function createApprovalBar({ container }) {
  const doc = docOf(container);
  container.hidden = true;
  let queue = Promise.resolve();

  function show({ tool, origin, args, signal }) {
    return new Promise((resolve) => {
      const root = el(doc, "div", "approval");
      root.setAttribute("role", "alertdialog");
      root.setAttribute("aria-label", "Approval needed");
      root.append(el(doc, "p", "approval-title", "This tool can change the page. Allow it?"));

      const rows = el(doc, "dl", "approval-rows");
      rows.append(el(doc, "dt", "", "Tool"), el(doc, "dd", "approval-tool", tool.name));
      rows.append(el(doc, "dt", "", "From"), el(doc, "dd", "approval-origin", origin));
      rows.append(el(doc, "dt", "", "Arguments"), el(doc, "dd", ""));
      rows.lastChild.append(el(doc, "pre", "approval-args", stringify(args)));
      root.append(rows);

      const actions = el(doc, "div", "actions");
      const allowOnce = el(doc, "button", "primary", "Allow once");
      const always = el(doc, "button", "", "Always allow from this origin");
      const deny = el(doc, "button", "danger", "Deny");
      for (const b of [allowOnce, always, deny]) b.type = "button";
      actions.append(allowOnce, always, deny);
      root.append(actions);
      root.append(el(doc, "p", "muted", "Always allow lasts for this tab only. No answer within 60 seconds counts as Deny."));

      let done = false;
      function finish(choice) {
        if (done) return;
        done = true;
        signal?.removeEventListener?.("abort", onAbort);
        container.replaceChildren();
        container.hidden = true;
        resolve(choice);
      }
      function onAbort() {
        finish(APPROVAL_CHOICES.DENY);
      }
      allowOnce.addEventListener("click", () => finish(APPROVAL_CHOICES.ONCE));
      always.addEventListener("click", () => finish(APPROVAL_CHOICES.ALWAYS));
      deny.addEventListener("click", () => finish(APPROVAL_CHOICES.DENY));
      if (signal?.aborted) return finish(APPROVAL_CHOICES.DENY);
      signal?.addEventListener?.("abort", onAbort);

      container.replaceChildren(root);
      container.hidden = false;
      deny.focus?.();
    });
  }

  /** Asks the user. Requests are shown one at a time. Resolves to "once", "always", or "deny". */
  function request(details) {
    const next = queue.then(() => show(details));
    queue = next.catch(() => {});
    return next;
  }

  return { request };
}
