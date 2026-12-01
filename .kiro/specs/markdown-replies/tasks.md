# Implementation Plan

- [x] 1. Add the dependency (`markdown-it` in `package.json` and `package-lock.json`; `npm run build` bundles both extensions)
  - `npm install markdown-it`; confirm `npm run build` still bundles both extensions and the bundles contain no `eval` or `new Function`. _Requirements: 6.1, 6.3_
- [x] 2. `shared/ui/markdown.js`: token-walk renderer (`html: false`, safe links, no images, depth guard, no `innerHTML`)
  - Tests: headings, emphasis, lists, code, table, link scheme filter, image to text, raw HTML as text, depth guard throws. _Requirements: 1.1, 3_
- [x] 3. `shared/ui/chat.js`: format assistant replies, fall back to the original text on any error or empty result
  - Tests: fallback on a throwing renderer, footer and star kept, trace and history receive original text, user messages stay plain. _Requirements: 1.2, 1.3, 2, 4_
- [x] 4. `shared/ui/chat.css`: styles for `.msg-text.md` in light and dark themes
  - Written with theme variables. Checked in Chrome by the author: formatted replies render. _Requirements: 5_
- [x] 5. Confirm the reader and agent both show formatted replies (they share `chat.js`; no app change expected). Reader notes and agent history keep the original text. _Requirements: 1.2, 4.1_
- [x] 6. Update `.kiro/steering/project.md` (C3), `README.md`, `docs/DECISIONS.md`, `docs/` (index, architecture, quickstart, build-and-test). Both user manuals and the agent and reader side-panel docs pages describe formatted replies. Record why `md.parse` is used instead of `md.render`. _Requirements: 6.2_
- [x] 7. Run `npm run build`, `npm test`, and `npm run check`. Build and check pass; `npm test` passes after the scripts-test fixture fix. _Requirements: 6.3_
