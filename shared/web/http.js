// Shared HTTP helper for web, decision, and LLM calls: one timeout that covers the body, one retry on 429/503, key redaction.

/** Mutable so tests can shorten waits. */
export const webHttp = { timeoutMs: 30000, retryDelayMs: 1000 };

const ERROR_BODY_CHARS = 300;

export function redact(text, secrets = []) {
  let out = String(text);
  for (const secret of secrets) {
    if (secret) out = out.split(secret).join("[redacted]");
  }
  return out;
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Sends one request and reads the whole response body, all inside one timer. A server that sends headers
 * and then stalls fails with an `AbortError` when the timer runs out. Resolves to `{ ok, status, statusText, text }`.
 * A body that cannot be read (for a reason other than the timeout) comes back as an empty string.
 */
export async function fetchText(url, init, timeoutMs) {
  const controller = new AbortController();
  let timer;
  // Rejects at the deadline even if the transport (or a test double) ignores the abort signal.
  const deadline = new Promise((_, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(Object.assign(new Error("The request timed out."), { name: "AbortError" }));
    }, timeoutMs);
  });
  deadline.catch(() => {});
  try {
    const response = await Promise.race([fetch(url, { ...init, signal: controller.signal }), deadline]);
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
  }
}

/**
 * Sends one request and returns parsed JSON.
 * - `provider` prefixes every error: `<provider> <status> <statusText>: <first 300 chars>`.
 * - The timeout covers the response body too, so a server that stalls after the headers still fails on time.
 * - Retries once, after `webHttp.retryDelayMs`, on HTTP 429 or 503. No other retries.
 * - Any secret that appears in an error or in the response body is replaced by `[redacted]`.
 * - Redirects are not followed, so a key header is never sent to another host.
 */
export async function requestJson({ provider, url, method = "GET", headers = {}, body, timeoutMs = webHttp.timeoutMs, secrets = [] }) {
  const init = { method, headers: { ...headers }, redirect: "error" };
  if (body !== undefined) {
    init.headers["Content-Type"] = "application/json";
    init.body = JSON.stringify(body);
  }
  let response;
  try {
    response = await fetchText(url, init, timeoutMs);
    if (response.status === 429 || response.status === 503) {
      await sleep(webHttp.retryDelayMs);
      response = await fetchText(url, init, timeoutMs);
    }
  } catch (err) {
    if (err?.name === "AbortError") throw new Error(`${provider} request timed out after ${timeoutMs / 1000} s.`);
    throw new Error(`${provider} request failed: ${redact(err?.message || err, secrets)}`);
  }
  const text = redact(response.text, secrets);
  if (!response.ok) {
    const error = new Error(`${provider} ${response.status} ${response.statusText}: ${text.slice(0, ERROR_BODY_CHARS)}`);
    error.status = response.status;
    throw error;
  }
  try {
    return JSON.parse(text);
  } catch {
    throw new Error(`${provider} returned a response that is not valid JSON.`);
  }
}
