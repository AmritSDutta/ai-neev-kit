// The approval bar. DOM only, no extension API. Every value is set with textContent.
//
// kind "page-tool" (default): the model wants to run a tool that can change a page.
//   request({ tool, origin, args, signal })  -> "once" | "always" | "deny"
//   Shows Tool, From, and the full arguments, with Allow once, Always allow from this origin, and Deny.
// kind "egress": the model chose a web address to fetch.
//   request({ kind: "egress", tool, urls, reason, signal })  -> "once" | "deny"
//   Shows Tool, the full URLs, and the reason, with Allow once and Deny only.

import { docOf, el } from "./dom.js";
import { APPROVAL_CHOICES } from "../approval/ask.js";
import { OPAQUE_ORIGIN } from "../webmcp/protocol.js";

function stringify(value) {
  try {
    return JSON.stringify(value ?? {}, null, 2);
  } catch {
    return String(value);
  }
}

/** `container` is an element that stays in the page. Returns `{ request, cancelAll }`. */
export function createApprovalBar({ container }) {
  const doc = docOf(container);
  container.hidden = true;
  const queue = []; // requests waiting for their turn
  let active = null; // { finish(choice) } for the request on screen

  function render(item) {
    const { details } = item;
    const egress = details.kind === "egress";
    const root = el(doc, "div", `approval approval-${egress ? "egress" : "page-tool"}`);
    root.setAttribute("role", "alertdialog");
    root.setAttribute("aria-label", "Approval needed");
    root.append(el(doc, "p", "approval-title", egress ? "The model wants to fetch a web page. Allow it?" : "This tool can change the page. Allow it?"));

    const rows = el(doc, "dl", "approval-rows");
    rows.append(el(doc, "dt", "", "Tool"), el(doc, "dd", "approval-tool", details.tool.name));
    if (egress) {
      rows.append(el(doc, "dt", "", "Addresses"));
      const list = el(doc, "dd", "");
      const ul = el(doc, "ul", "approval-urls");
      for (const url of details.urls) ul.append(el(doc, "li", "approval-url", url));
      list.append(ul);
      rows.append(list);
      rows.append(el(doc, "dt", "", "Why you are asked"), el(doc, "dd", "approval-reason", details.reason || "This address is not the page you are on and was not in your message."));
    } else {
      rows.append(el(doc, "dt", "", "From"), el(doc, "dd", "approval-origin", details.origin));
      rows.append(el(doc, "dt", "", "Arguments"), el(doc, "dd", ""));
      rows.lastChild.append(el(doc, "pre", "approval-args", stringify(details.args)));
    }
    root.append(rows);

    const actions = el(doc, "div", "actions");
    const allowOnce = el(doc, "button", "primary", "Allow once");
    // A frame with no named origin shares the origin "null" with every other such frame, so "Always" is not offered.
    const opaque = !egress && details.origin === OPAQUE_ORIGIN;
    const always = egress || opaque ? null : el(doc, "button", "", "Always allow from this origin");
    const deny = el(doc, "button", "danger", "Deny");
    for (const b of [allowOnce, always, deny]) if (b) b.type = "button";
    actions.append(...[allowOnce, always, deny].filter(Boolean));
    root.append(actions);
    root.append(
      el(doc, "p", "muted", egress
        ? "No answer within 60 seconds counts as Deny."
        : opaque
          ? "This frame has no named origin, so every call asks. No answer within 60 seconds counts as Deny."
          : "Always allow lasts for this tab only. No answer within 60 seconds counts as Deny."),
    );

    allowOnce.addEventListener("click", () => item.finish(APPROVAL_CHOICES.ONCE));
    always?.addEventListener("click", () => item.finish(APPROVAL_CHOICES.ALWAYS));
    deny.addEventListener("click", () => item.finish(APPROVAL_CHOICES.DENY));

    container.replaceChildren(root);
    container.hidden = false;
    deny.focus?.();
  }

  function pump() {
    if (active || !queue.length) return;
    const item = queue.shift();
    if (item.signal?.aborted) {
      item.finish(APPROVAL_CHOICES.DENY);
      return;
    }
    active = item;
    render(item);
  }

  /** Asks the user. Requests are shown one at a time. Resolves to "once", "always", or "deny". */
  function request(details) {
    return new Promise((resolve) => {
      const signal = details.signal;
      let done = false;
      const item = {
        details,
        signal,
        finish(choice) {
          if (done) return;
          done = true;
          signal?.removeEventListener?.("abort", onAbort);
          const index = queue.indexOf(item);
          if (index >= 0) queue.splice(index, 1);
          if (active === item) {
            active = null;
            container.replaceChildren();
            container.hidden = true;
          }
          resolve(choice);
          pump();
        },
      };
      function onAbort() {
        item.finish(APPROVAL_CHOICES.DENY);
      }
      if (signal?.aborted) {
        item.finish(APPROVAL_CHOICES.DENY);
        return;
      }
      signal?.addEventListener?.("abort", onAbort);
      queue.push(item);
      pump();
    });
  }

  /** Denies the request on screen and every request waiting behind it, and hides the bar. */
  function cancelAll() {
    for (const item of [...queue]) item.finish(APPROVAL_CHOICES.DENY);
    if (active) active.finish(APPROVAL_CHOICES.DENY);
  }

  return { request, cancelAll };
}
