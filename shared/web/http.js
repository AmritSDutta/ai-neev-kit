// Shared HTTP helper for web and decision integrations: timeout, one retry on 429/503, key redaction.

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

async function attempt(url, init, timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Sends one request and returns parsed JSON.
 * - `provider` prefixes every error: `<provider> <status> <statusText>: <first 300 chars>`.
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
    response = await attempt(url, init, timeoutMs);
    if (response.status === 429 || response.status === 503) {
      await sleep(webHttp.retryDelayMs);
      response = await attempt(url, init, timeoutMs);
    }
  } catch (err) {
    if (err?.name === "AbortError") throw new Error(`${provider} request timed out after ${timeoutMs / 1000} s.`);
    throw new Error(`${provider} request failed: ${redact(err?.message || err, secrets)}`);
  }
  let text = "";
  try {
    text = await response.text();
  } catch {
    // an unreadable body is handled below
  }
  text = redact(text, secrets);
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
