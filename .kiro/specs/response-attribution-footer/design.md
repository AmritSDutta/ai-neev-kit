# Design

## Data: `sendChat` returns who answered
`shared/llm/providers.js` `sendChat` resolves to `{ text, usage, provider, model }`.
- `provider` is the provider ID: `gemini`, `openai`, or `custom`.
- `model` is the model the response reported (`modelVersion` for Gemini, `model` for OpenAI and compatible), taken from the last model call, else the configured model.

## Chat: `appendAssistant(text, usage, info)`
`shared/ui/chat.js`. `info` is `{ provider, model, star }`. `getAssistantMeta` is removed; the agent was its only user.

```
div.msg.msg-assistant
  div.msg-text
  div.msg-footer            (when model, usage, or a star exists)
    span.msg-attribution    (only when model or usage; holds the next four)
      span.provider-chip    "✨"  (title "Gemini · gemini-3.8-flash", aria-label "Gemini")
      span.model-pill       "gemini-3.8-flash"
      span.token-summary    "1,234 tokens (1,000 in / 234 out)"
      span.cached-pill      "♻️ 800 cached"   (only when > 0)
    button.msg-star         ☆ / ★, aria-pressed, aria-label, pushed right with margin-left: auto
```

- `PROVIDER_DISPLAY = { gemini: ✨ Gemini, openai: ⚡ OpenAI, custom: 🤖 OpenAI-compatible }`. Unknown IDs get `🤖` and the ID as the name.
- Numbers use `Number.prototype.toLocaleString()`.
- `info.star = { saved?: boolean, onToggle(next): Promise<boolean> | boolean }`. The button flips only when `onToggle` resolves `true`. While it runs the button is disabled. On failure the tooltip shows the reason.

## CSS (`shared/ui/chat.css`)
- `.msg-footer`: one flex row, top border `1px solid var(--border)` (only when the attribution is present), small muted text. The attribution wraps inside its own span; the star stays at the right end of the row.
- `.model-pill`: bordered pill. `.cached-pill`: green border and text (`--ok`), icon ♻️.
- The provider chip is the icon only, with `role="img"` and `aria-label` set to the name. The model ID is cut to `FOOTER_LABEL_CHARS` (12) code points with `…`. Both carry `title="<provider> · <model>"`.
- `.msg-star`: borderless, `opacity: 0`; visible on `.msg-assistant:hover`, `:focus-within`, and when `.is-saved`. `@media (hover: none)` keeps it visible on touch screens.
- `.msg-highlighted`: accent left border (agent).

## Apps
- Reader: `star.onToggle(true)` calls `notes.add`, keeps the note's `createdAt`, and `onToggle(false)` calls `notes.remove(createdAt)`. The **Save note** button goes away.
- Agent: `star.onToggle(next)` toggles `.msg-highlighted` on the bubble and resolves `true`.
