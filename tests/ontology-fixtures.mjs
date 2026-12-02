// Shared by the ontology tests: a page, and a fake chat call.

export const SESSION_TEXT = [
  "Session management",
  "A session is a period of activity between a user and a server. Sessions are created when a user signs in.",
  "Session timeout",
  "A session timeout is the time after which an idle session is closed. An idle connection causes the server to close the session.",
  "When the network drops, a session disconnect happens. A disconnect is caused by a lost connection or a proxy timeout.",
  "The load balancer is part of the infrastructure. The load balancer uses sticky sessions to route requests.",
  "Cookies store the session identifier. A cookie is a small piece of data. Cookies are used by browsers to keep sessions alive.",
  "Token refresh extends a session. The token refresh requires a valid refresh token. Idle connection handling depends on the proxy.",
].join("\n");

export const sessionPage = (overrides = {}) => ({
  title: "Session management | Docs",
  url: "https://example.com/docs/sessions#intro",
  headings: ["Session management", "Session timeout"],
  text: SESSION_TEXT,
  ...overrides,
});

/** A page made of the given lines, with a title and no headings unless given. */
export const pageOf = (lines, extra = {}) => ({ title: "", url: "https://example.com/p", headings: [], text: lines.join("\n"), ...extra });

/** A fake chat call. `replies` are texts (or functions of the call) returned in turn; the last repeats. */
export function fakeSend(...replies) {
  const calls = [];
  const send = async (args) => {
    calls.push(args);
    const next = replies[Math.min(calls.length - 1, replies.length - 1)];
    const value = typeof next === "function" ? next(args, calls.length) : next;
    if (value instanceof Error) throw value;
    return typeof value === "string" ? { text: value, provider: "fake", model: "fake-1" } : value;
  };
  send.calls = calls;
  return send;
}

export const FIXED = { now: () => new Date("2026-12-02T00:00:00Z"), makeId: () => "id-1" };
