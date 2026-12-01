# Implementation Plan

- [~] 1. Add the dependency (declared in `package.json`; lockfile and `esbuild` bundle still to be done where the npm registry is reachable)
  - `npm install markdown-it`; confirm `npm run build` still bundles both extensions and the bundles contain no `eval` or `new Function`. _Requirements: 6.1, 6.3_
- [x] 2. `shared/ui/markdown.js`: token-walk renderer (`html: false`, safe links, no images, depth guard, no `innerHTML`)
  - Tests: headings, emphasis, lists, code, table, link scheme filter, image to text, raw HTML as text, depth guard throws. _Requirements: 1.1, 3_
- [x] 3. `shared/ui/chat.js`: format assistant replies, fall back to the original text on any error or empty result
  - Tests: fallback on a throwing renderer, footer and star kept, trace and history receive original text, user messages stay plain. _Requirements: 1.2, 1.3, 2, 4_
- [~] 4. `shared/ui/chat.css`: styles for `.msg-text.md` in light and dark themes
  - Written with theme variables. Still to check in Chrome: long code blocks and tables scroll inside the bubble. _Requirements: 5_
- [x] 5. Confirm the reader and agent both show formatted replies (they share `chat.js`; no app change expected). Reader notes and agent history keep the original text. _Requirements: 1.2, 4.1_
- [~] 6. Update `.kiro/steering/project.md` (C3), `README.md`, `DECISIONS.md`, `docs/` (index, architecture, quickstart, build-and-test). The two user manuals were not changed. Record why `md.parse` is used instead of `md.render`. _Requirements: 6.2_
- [~] 7. Run `npm run build`, `npm test`, and `npm run check` (`npm test` passes except the two build-output tests that need `esbuild`; build and check not run) _Requirements: 6.3_
