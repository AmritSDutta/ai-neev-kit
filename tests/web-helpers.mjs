// Shared fetch mock for web tests. Not a test file.
import { webHttp } from "../shared/web/http.js";

export function installFetchMock() {
  const real = globalThis.fetch;
  const state = { calls: [], queue: [] };
  webHttp.retryDelayMs = 1;
  webHttp.timeoutMs = 30000;
  globalThis.fetch = async (url, init) => {
    state.calls.push({ url: String(url), init, body: init?.body ? JSON.parse(init.body) : undefined });
    const next = state.queue.shift();
    if (!next) throw new Error("unexpected fetch");
    return typeof next === "function" ? next(url, init) : next;
  };
  state.restore = () => { globalThis.fetch = real; };
  return state;
}

export function reply(body, { status = 200, statusText } = {}) {
  return {
    ok: status >= 200 && status < 300,
    status,
    statusText: statusText ?? (status === 200 ? "OK" : "Error"),
    text: async () => (typeof body === "string" ? body : JSON.stringify(body)),
  };
}
