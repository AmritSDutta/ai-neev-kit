// Asking the user, with a time limit. Used by the agent's guard and, for model-chosen fetches, by the egress guard.

export const APPROVAL_TIMEOUT_MS = 60000;
export const APPROVAL_CHOICES = Object.freeze({ ONCE: "once", ALWAYS: "always", DENY: "deny" });

/**
 * Calls `requestApproval({ ...request, signal })` and waits at most `timeoutMs`.
 * Resolves to `{ choice }`, or `{ choice: "deny", timedOut: true }` when nobody answered in time. At the deadline
 * the `signal` is aborted so the prompt can close itself. A prompt that throws counts as a denial.
 */
export async function askWithTimeout({ requestApproval, request, timeoutMs = APPROVAL_TIMEOUT_MS }) {
  const controller = new AbortController();
  let timer;
  const timeout = new Promise((resolve) => {
    timer = setTimeout(() => {
      controller.abort();
      resolve({ choice: APPROVAL_CHOICES.DENY, timedOut: true });
    }, timeoutMs);
  });
  // `new Promise` also catches a prompt that throws before it returns anything.
  const answer = new Promise((resolve) => resolve(requestApproval({ ...request, signal: controller.signal }))).then(
    (choice) => ({ choice }),
    () => ({ choice: APPROVAL_CHOICES.DENY }),
  );
  try {
    return await Promise.race([answer, timeout]);
  } finally {
    clearTimeout(timer);
  }
}
