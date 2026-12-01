# Requirements: Response attribution footer and star note toggle

## Introduction

Every AI reply in the agent and reader side panels should say clearly which provider and model answered and how many tokens it used. Replies should also have a quiet star to keep important ones. Scope is the three providers the apps support: Gemini, OpenAI, and OpenAI-compatible.

Today each reply shows one badge such as `15 total · 10 in · 5 out · – cached`. The agent adds the configured model name (not the one that answered), the reader shows no model, and the reader saves notes with a separate **Save note** button.

## Requirements

### 1. Attribution footer
1.1 WHEN a reply has model or token data THEN the system SHALL show a compact footer at the bottom of the reply, separated from the text by a thin top border, in muted, small text.
1.2 WHEN a reply has neither model nor token data THEN the system SHALL show no attribution. If the reply has a star, the line SHALL hold only the star, still right-aligned.

### 2. Provider and model chip
2.1 The footer SHALL start with the provider's icon only, with no name: `✨` Gemini, `⚡` OpenAI, or `🤖` OpenAI-compatible. Hovering the icon SHALL show the full provider name and model, and screen readers SHALL get the provider name. Any other or unknown provider SHALL use the fallback icon `🤖`.
2.2 Next to it, the footer SHALL show the model ID in a bordered pill.
2.4 The model ID SHALL show at most its first 12 characters, followed by `…` when cut. Hovering it SHALL show the full provider name and model ID.
2.3 The model ID SHALL be the one the provider reports in its response when present, else the configured model.

### 3. Token breakdown
3.1 WHEN token data is present THEN the footer SHALL show `{total} tokens ({in} in / {out} out)` in muted text.
3.2 Numbers SHALL use the browser's locale separators (for example `12,345`).

### 4. Cached tokens pill
4.1 WHEN cached tokens are greater than zero THEN the footer SHALL show a green pill `♻️ {cached} cached` (the theme's success color), with locale separators.
4.2 WHEN cached tokens are zero or not reported THEN no cached pill SHALL be shown.

### 5. Star note toggle
5.1 Each reply SHALL have a star toggle, `☆` when not saved and `★` when saved, on the same line as the provider, model, and token usage, aligned to the right of that line.
5.2 The star SHALL be quiet: hidden until the reply is hovered or has keyboard focus, and always visible once saved.
5.3 The star SHALL be a real button with `aria-pressed` and an accessible label.
5.4 Reader: turning the star on SHALL save the reply as a note (page title, address, answer), and turning it off SHALL delete that note. The separate **Save note** button SHALL be removed. A failed save or delete SHALL leave the star in its previous state and say why in its tooltip.
5.5 Agent: the agent has no notes store. Turning the star on SHALL highlight the reply for the rest of the conversation. It is not stored.

### 6. Unchanged
6.1 All values SHALL be set with `textContent`. No inline styles.
6.2 Usage totals SHALL still be summed over every model call in a turn.
