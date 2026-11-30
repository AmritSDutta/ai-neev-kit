// Month-resolution date for prompts. Pure: no chrome.*, no dependencies.
// Prompts end with DATE_LINE, and web search queries start with QUERY_PREFIX. fillDate swaps the placeholders for the real
// month and year just before the text is sent.

export const DATE_LINE = "as of {current_month}, {current_year}";
export const QUERY_PREFIX = "as of {current_month}, {current_year}, ";

const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

/** `{ month: "December", year: "2026" }` for `date` (default: now). An invalid date falls back to now. */
export function monthYear(date = new Date()) {
  let d = date instanceof Date ? date : new Date(date);
  if (Number.isNaN(d.getTime())) d = new Date();
  return { month: MONTHS[d.getMonth()], year: String(d.getFullYear()) };
}

/** Replaces `{current_month}` and `{current_year}` in `text`. Text without them comes back unchanged. */
export function fillDate(text, date) {
  const { month, year } = monthYear(date);
  return String(text ?? "").replaceAll("{current_month}", month).replaceAll("{current_year}", year);
}

/** The search query actually sent: `as of December, 2026, <query>`. */
export function datedQuery(query, date) {
  return fillDate(QUERY_PREFIX + String(query ?? ""), date);
}
