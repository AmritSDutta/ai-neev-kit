// Shared HTTP helper for web, decision, and LLM calls: one timeout that covers the body, one retry on 429/503, key redaction.

/** Mutable so tests can shorten waits. */
export const webHttp = { timeoutMs: 30000, retryDelayMs: 2000 };

/** The longest provider message an error repeats, cut at a word. */
export const ERROR_DETAIL_CHARS = 200;

export function redact(text, secrets = []) {
  let out = String(text);
  for (const secret of secrets) {
    if (secret) out = out.split(secret).join("[redacted]");
  }
  return out;
}

/** Plain words for an HTTP error code, and what to do when the provider gives no reason (or always, for a setup problem). */
const STATUS_WORDS = new Map([
  [400, ["rejected the request", ""]],
  [401, ["rejected the API key", "Check the key in Settings."]],
  [403, ["refused access", "Check the key and its permissions in Settings."]],
  [404, ["could not find the model or address", "Check the model name and address in Settings."]],
  [408, ["timed out", "Try again."]],
  [413, ["found the request too large", ""]],
  [429, ["reached its rate limit or quota", "Wait a moment and try again."]],
  [500, ["had an error on its side", "Try again."]],
  [502, ["had an error on its side", "Try again."]],
  [503, ["is busy or unavailable right now", "Try again in a moment."]],
  [504, ["timed out", "Try again."]],
]);
/** Codes whose hint is about the user's settings, so it is shown even next to the provider's own reason. */
const SETUP_CODES = new Set([401, 403, 404]);

const endSentence = (text) => (/[.!?…]$/.test(text) ? text : `${text}.`);

/** Cuts text at a word boundary to at most `max` characters, with an ellipsis when cut. */
function cutAtWord(text, max) {
  if (text.length <= max) return text;
  const head = text.slice(0, max - 1);
  const space = head.lastIndexOf(" ");
  return `${(space > max / 2 ? head.slice(0, space) : head).replace(/[\s,;:.]+$/, "")}…`;
}

/**
 * The provider's own reason in an error body, in one line, or "" when there is none worth showing. Reads the usual
 * JSON shapes (`error.message`, `error` as text, `message`, `detail`, `title`, `error_description`, also inside a
 * one-item list). Plain text is used, cut; HTML (a proxy or gateway page) is left out.
 */
export function providerReason(body) {
  const text = String(body ?? "").trim();
  if (!text) return "";
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    if (/^</.test(text)) return ""; // an HTML page from a proxy or gateway
    return endSentence(cutAtWord(text.replace(/\s+/g, " "), ERROR_DETAIL_CHARS));
  }
  const root = Array.isArray(parsed) ? parsed[0] : parsed;
  if (typeof root === "string") return endSentence(cutAtWord(root.replace(/\s+/g, " ").trim(), ERROR_DETAIL_CHARS));
  if (!root || typeof root !== "object") return "";
  const found = [root.error?.message, root.error, root.message, root.detail, root.title, root.error_description]
    .find((v) => typeof v === "string" && v.trim());
  return found ? endSentence(cutAtWord(found.replace(/\s+/g, " ").trim(), ERROR_DETAIL_CHARS)) : "";
}

/** One plain message for an HTTP error: who, what happened, the code, the provider's reason, and what to do. */
export function httpErrorMessage(provider, status, body) {
  const [words, hint] = STATUS_WORDS.get(status) ?? ["returned an error", ""];
  const reason = providerReason(body);
  const tail = reason ? (SETUP_CODES.has(status) && hint ? `${reason} ${hint}` : reason) : hint;
  return `${provider} ${words} (HTTP ${status}).${tail ? ` ${tail}` : ""}`;
}

/** The error for a failed response. It keeps `status` and the redacted `body` for callers that look at them. */
export function httpError(provider, status, body) {
  return Object.assign(new Error(httpErrorMessage(provider, status, body)), { status, body: String(body ?? "") });
}

/** The message for a request that could not be sent (no connection, blocked, refused redirect). */
export function unreachableMessage(provider, reason) {
  const text = String(reason ?? "").replace(/\s+/g, " ").trim().replace(/[.]+$/, "");
  return `Could not reach ${provider}${text ? `: ${text}` : ""}. Check the connection and try again.`;
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** The error thrown when a caller cancels a request or a turn. `err.cancelled` is true. It is not a timeout. */
export function cancelledError(message = "The request was cancelled.") {
  return Object.assign(new Error(message), { name: "AbortError", cancelled: true });
}

/**
 * Sends one request and reads the whole response body, all inside one timer. A server that sends headers
 * and then stalls fails with an `AbortError` when the timer runs out. Resolves to `{ ok, status, statusText, text }`.
 * A body that cannot be read (for a reason other than the timeout) comes back as an empty string.
 * An optional `signal` cancels the request early; the error then has `cancelled: true`.
 */
export async function fetchText(url, init, timeoutMs, signal) {
  if (signal?.aborted) throw cancelledError();
  const controller = new AbortController();
  let timer;
  let onAbort;
  // Rejects at the deadline, or on cancel, even if the transport (or a test double) ignores the abort signal.
  const deadline = new Promise((_, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(Object.assign(new Error("The request timed out."), { name: "AbortError" }));
    }, timeoutMs);
    if (signal) {
      onAbort = () => {
        controller.abort();
        reject(cancelledError());
      };
      signal.addEventListener("abort", onAbort, { once: true });
    }
  });
  deadline.catch(() => {});
  try {
    // Redirects are refused after `init`, so no caller can turn them back on: a key header must never reach another host.
    const response = await Promise.race([fetch(url, { ...init, redirect: "error", signal: controller.signal }), deadline]);
    let text = "";
    try {
      text = await Promise.race([response.text(), deadline]);
    } catch (err) {
      if (err?.name === "AbortError") throw err;
      // an unreadable body is handled by the caller
    }
    return { ok: response.ok, status: response.status, statusText: response.statusText, text };
  } finally {
    clearTimeout(timer);
    if (signal && onAbort) signal.removeEventListener("abort", onAbort);
  }
}

/**
 * Sends one request and returns parsed JSON.
 * - An HTTP error reads `<provider> <what happened> (HTTP <code>). <the provider's reason or a hint>`, and keeps `status` and `body`.
 * - The timeout covers the response body too, so a server that stalls after the headers still fails on time.
 * - Retries once, after `webHttp.retryDelayMs`, on HTTP 429 or 503. No other retries.
 * - Any secret that appears in an error or in the response body is replaced by `[redacted]`.
 * - Redirects are not followed, so a key header is never sent to another host.
 */
export async function requestJson({ provider, url, method = "GET", headers = {}, body, timeoutMs = webHttp.timeoutMs, secrets = [], signal }) {
  const init = { method, headers: { ...headers }, redirect: "error" };
  if (body !== undefined) {
    init.headers["Content-Type"] = "application/json";
    init.body = JSON.stringify(body);
  }
  let response;
  try {
    response = await fetchText(url, init, timeoutMs, signal);
    if (response.status === 429 || response.status === 503) {
      await sleep(webHttp.retryDelayMs);
      response = await fetchText(url, init, timeoutMs, signal);
    }
  } catch (err) {
    if (err?.cancelled || signal?.aborted) throw cancelledError();
    if (err?.name === "AbortError") throw new Error(`${provider} request timed out after ${timeoutMs / 1000} s.`);
    throw new Error(unreachableMessage(provider, redact(err?.message || err, secrets)));
  }
  const text = redact(response.text, secrets);
  if (!response.ok) {
    throw httpError(provider, response.status, text);
  }
  try {
    return JSON.parse(text);
  } catch {
    throw new Error(`${provider} returned a response that is not valid JSON.`);
  }
}
