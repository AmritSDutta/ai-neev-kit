# Implementation Plan

- [x] 1. `sendChat` returns `provider` and `model` (response model, else configured)
  - Tests for Gemini, OpenAI, and the fallback. _Requirements: 2.3_
- [x] 2. Chat footer and star in `shared/ui/chat.js` and `chat.css`
  - Tests: footer hidden without data, chip per provider and fallback, locale numbers, cached pill only above zero, star states, failure keeps state, plain text only. _Requirements: 1, 2, 3, 4, 5.1–5.3, 6_
- [x] 3. Reader: star saves and deletes the note; remove the Save note button. _Requirements: 5.4_
- [x] 4. Agent: pass provider and model; star highlights. _Requirements: 2, 5.5_
- [x] 5. Docs and user manuals; run `npm test`. _Requirements: all_
