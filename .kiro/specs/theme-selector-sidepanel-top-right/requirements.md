# Requirements Document

## Introduction

Today the theme is chosen only on the options page. This feature adds a theme selector to the top right corner of the side panel header in both the agent and the reader, so users can switch themes without leaving the panel. The selector uses the same saved `theme` setting as the options page.

## Glossary

- **Side_Panel**: The agent side panel (`agent/sidebar.html`) or the reader side panel (`reader/sidebar.html`).
- **Theme_Selector**: A labelled `<select>` control in the Side_Panel header that lists the themes.

## Requirements

### Requirement 1: Selector in the header

**User Story:** As a user, I want a theme selector in the top right corner of the side panel, so that I can change the theme without opening the options page.

#### Acceptance Criteria

1. THE Side_Panel SHALL display the Theme_Selector at the top right corner of its header, in both the agent and the reader.
2. THE Theme_Selector SHALL list the six themes exported as `THEMES` by `shared/ui/theme.js`.
3. WHEN the Side_Panel loads, THE Theme_Selector SHALL show the saved theme as the selected option.
4. IF the saved theme is not one of the six themes, THEN THE Theme_Selector SHALL show the `aurora` theme as the selected option.

### Requirement 2: Apply and save

**User Story:** As a user, I want my choice to apply immediately and persist, so that the panel and the options page always agree.

#### Acceptance Criteria

1. WHEN the user selects a theme in the Theme_Selector, THE Side_Panel SHALL apply that theme to the panel immediately.
2. WHEN the user selects a theme in the Theme_Selector, THE Side_Panel SHALL save the theme in the same `theme` setting that the options page uses.
3. WHEN the saved `theme` setting changes elsewhere, THE Theme_Selector SHALL update its selected option to the new theme.

### Requirement 3: Accessible and safe

**User Story:** As a user, I want the selector to be accessible and safe, so that I can use it with a keyboard and it follows project rules.

#### Acceptance Criteria

1. THE Theme_Selector SHALL have an accessible text label.
2. THE Theme_Selector SHALL be operable with the keyboard alone.
3. THE Side_Panel SHALL build the Theme_Selector without inline scripts, inline `style` attributes, or `innerHTML`.

## Assumptions

- The theme picker on the options page stays unchanged.
- Both side panels reuse `mountThemePicker` and `applyTheme` from `shared/ui/theme.js`.
