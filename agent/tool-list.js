// The page tools accordion with manual execution. DOM only, no chrome.* here.
// Every value that came from a page is set with textContent.

import { docOf, el, uniqueId } from "../shared/ui/dom.js";
import { generateTemplateFromSchema } from "../shared/llm/schema.js";
import { isReadOnly } from "../shared/webmcp/index.js";

const MAX_SCHEMA_CHARS = 8000;

function pretty(value, max = MAX_SCHEMA_CHARS) {
  let text;
  try {
    text = JSON.stringify(value, null, 2);
  } catch {
    text = String(value);
  }
  if (text === undefined) text = String(value);
  return text.length > max ? `${text.slice(0, max)}\n…[truncated for display]` : text;
}

/**
 * Renders `tools` into `container`.
 * @param {object} options
 * @param {HTMLElement} options.container
 * @param {object[]} options.tools tools with `name`, `description`, `inputSchema`, `annotations`, `origin`, `frameId`
 * @param {number} [options.hidden] how many cross-origin tools are hidden
 * @param {string} [options.notice] shown when there are no tools
 * @param {(tool: object, args: object) => Promise<any>} options.onExecute manual execution (not guarded; the user chose it)
 */
export function renderToolList({ container, tools, hidden = 0, notice = "", onExecute }) {
  const doc = docOf(container);
  const nodes = [];

  if (!tools.length) nodes.push(el(doc, "p", "muted", notice || "No page tools found on this tab."));

  for (const tool of tools) {
    const row = el(doc, "details", "tool-row");
    const summary = el(doc, "summary");
    summary.append(el(doc, "span", "tool-name", tool.name));
    summary.append(el(doc, "span", "badge origin-badge", tool.origin));
    // "read-only" is what the page says about its own tool, so the badge says so on hover.
    const badge = isReadOnly(tool) ? el(doc, "span", "badge ok", "read-only") : el(doc, "span", "badge warn", "can change the page");
    if (isReadOnly(tool)) badge.setAttribute("title", "The page says this tool is read-only");
    summary.append(badge);
    row.append(summary);

    const body = el(doc, "div", "tool-body");
    body.append(el(doc, "p", "tool-description", tool.description || "(no description)"));

    body.append(el(doc, "p", "panel-title", "Annotations"));
    body.append(
      el(
        doc, "p", "tool-annotations",
        `readOnlyHint: ${tool.annotations?.readOnlyHint === true} · consequentialHint: ${tool.annotations?.consequentialHint === true}`,
      ),
    );

    body.append(el(doc, "p", "panel-title", "Input schema"));
    body.append(el(doc, "pre", "tool-schema", pretty(tool.inputSchema)));

    body.append(el(doc, "p", "panel-title", "Run manually"));
    const input = el(doc, "textarea", "tool-args");
    input.id = uniqueId("args");
    input.value = pretty(generateTemplateFromSchema(tool.inputSchema), 4000);
    input.setAttribute("rows", "4");
    input.setAttribute("aria-label", `Arguments for ${tool.name}`);
    input.setAttribute("spellcheck", "false");
    const run = el(doc, "button", "", "Execute");
    run.type = "button";
    const output = el(doc, "pre", "tool-output");
    output.hidden = true;

    run.addEventListener("click", async () => {
      let args;
      try {
        args = input.value.trim() ? JSON.parse(input.value) : {};
        if (!args || typeof args !== "object" || Array.isArray(args)) throw new Error("Arguments must be a JSON object.");
      } catch (err) {
        output.textContent = `Invalid arguments: ${err.message}`;
        output.className = "tool-output error";
        output.hidden = false;
        return;
      }
      run.disabled = true;
      output.textContent = "Running…";
      output.className = "tool-output";
      output.hidden = false;
      try {
        output.textContent = pretty(await onExecute(tool, args), 20000);
      } catch (err) {
        output.textContent = `Error: ${err?.message || err}`;
        output.className = "tool-output error";
      } finally {
        run.disabled = false;
      }
    });

    body.append(input, run, output);
    row.append(body);
    nodes.push(row);
  }

  if (hidden > 0) {
    nodes.push(
      el(doc, "p", "muted", `${hidden} tool${hidden === 1 ? "" : "s"} from cross-origin frames ${hidden === 1 ? "is" : "are"} hidden. Turn them on in Settings.`),
    );
  }
  container.replaceChildren(...nodes);
}
