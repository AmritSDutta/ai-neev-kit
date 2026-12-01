# Design

- Both manuals share one structure: before you start, install, first-time setup, the panel, features in the order a user meets them, settings reference, tab switching, limits, privacy and safety, troubleshooting.
- Shared sections (setup, web search, decision provider table, limits) use the same wording in both manuals, so they stay consistent.
- Labels and messages are copied from the UI code (`shared/ui/settings.js`, both `sidebar.*`, `reader/context-panel.js`, `shared/ui/approval.js`), not from the developer docs.
- Stale lines found in the developer docs while checking (old page/web/both routing wording, "only 10 notes shown") are corrected in the same change.
