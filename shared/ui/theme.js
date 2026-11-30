// Themes: the list, applying one to the page, and a picker for a <select>.

import { THEMES } from "../data/settings.js";

export { THEMES };
export const DEFAULT_THEME = "aurora";

function resolveId(id) {
  return THEMES.some((t) => t.id === id) ? id : DEFAULT_THEME;
}

/**
 * Sets `data-theme` on `<html>` and `<body>`. `root` is a document (or any node in one).
 * An unknown id falls back to the default theme. Returns the id that was applied.
 */
export function applyTheme(root, id) {
  const theme = resolveId(id);
  const doc = root?.documentElement ? root : root?.ownerDocument;
  if (!doc) return theme;
  doc.documentElement?.setAttribute("data-theme", theme);
  doc.body?.setAttribute("data-theme", theme);
  return theme;
}

/**
 * Fills a `<select>` with the themes and reports changes.
 * Returns `{ setValue, destroy }`.
 */
export function mountThemePicker(selectEl, { value = DEFAULT_THEME, onChange } = {}) {
  const doc = selectEl.ownerDocument || globalThis.document;
  const options = THEMES.map((theme) => {
    const option = doc.createElement("option");
    option.value = theme.id;
    option.textContent = theme.label;
    return option;
  });
  selectEl.replaceChildren(...options);
  selectEl.value = resolveId(value);

  const listener = () => onChange?.(selectEl.value);
  selectEl.addEventListener("change", listener);

  return {
    setValue(id) {
      selectEl.value = resolveId(id);
    },
    destroy() {
      selectEl.removeEventListener("change", listener);
    },
  };
}
