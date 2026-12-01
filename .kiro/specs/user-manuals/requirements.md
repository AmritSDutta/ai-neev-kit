# Requirements: End-user manuals

## Introduction

The `docs/` site is written for developers: file names, settings keys, endpoints, and internals. End users need a plain guide to installing and using each extension. Produce one manual per app, for end users only.

## Requirements

1. **Two manuals.** `USER_MANUAL_AGENT.md` and `USER_MANUAL_READER.md` at the repository root, linked from `README.md`.
2. **For end users.** Describe what to click and what you will see. No source files, settings keys, endpoints, code, or build steps. Technical terms only where the user meets them on screen (for example `[p1]` or `401`).
3. **Every feature.** Install, first-time setup, every side-panel control, every settings tab and toggle, web search, decision model, approval (agent), selection, routing and saved notes (reader), tab-switch behavior, and limits.
4. **Every caveat a user can hit.** For example: most sites offer no tools (agent), per-tab page access and the 40,000-character cap (reader), Save needs a passing test, Tavily keyless rate limits, notes are not encrypted, the AI can make mistakes.
5. **Troubleshooting.** The on-screen messages a user can see, each with what to do.
6. **Accurate.** Every label, message, default, and limit matches the current code.
