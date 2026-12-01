// How long to wait before the next scan of a tab's frames. Pure: no chrome.* and no timers.
// A page can post tool-change messages as often as it likes. Each scan runs a script in every frame,
// so scans start at most once per `minGapMs`. The last message is never dropped: the caller reschedules
// with this delay on every message, so one final scan always follows.

export const RESCAN_DEBOUNCE_MS = 300;
export const RESCAN_MIN_GAP_MS = 1500;

export function nextRescanDelay({ now, lastRun, debounceMs = RESCAN_DEBOUNCE_MS, minGapMs = RESCAN_MIN_GAP_MS }) {
  if (typeof lastRun !== "number") return debounceMs;
  return Math.max(debounceMs, lastRun + minGapMs - now);
}
