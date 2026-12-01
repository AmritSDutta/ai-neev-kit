# Implementation Plan

- [x] 1. Exploration test: on a page with no tools, the agent offers no way to read the page (fails before the fix). _1.2_
- [x] 2. Preservation tests: paused tab, unanswered page, approvals, web and decision tools unchanged. _3.1_
- [x] 3. Move `extractPage` to `shared/page/extract.js`; reader re-exports. _3.2_
- [x] 4. `agent/page-read.js`, routing, tool list, prompt, side panel `runRead`. _2.2–2.4_
- [x] 5. WebMCP Explorer names and banner text. _2.1, 2.5_
- [x] 6. Header icons: agent ↻, reader 📝 N. _2.6, 2.7_
- [x] 7. Docs and manuals; `npm test`. _all_
