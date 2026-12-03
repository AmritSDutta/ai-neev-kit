# Requirements: Study is shown as Deliberation

## Introduction

The Topics page's questions-and-reading box is called Study. The owner asked to call it **Deliberation** on screen and to keep `study` in the code, so the rename is small and the classes stay easy to find. This follows the existing rule for Topics: the screens say Topics, the code says `ontology`.

User decisions: option A (screen text only); the docs and code comments link the two names; no "/ study" on screen.

## Requirements

1. The Topics page SHALL show **Deliberation** as the section heading and its accessible name, and in its own messages ("Deliberation failed.", "Deliberation used the 10 most frequent of the selected topics."). The button label "Suggest questions and reading" is unchanged.
2. The code SHALL keep the name `study`: file names, functions, `STUDY_LIMITS`, CSS classes, element ids, and the model prompts. Both `study.js` files SHALL say in their first comment that the feature is shown as Deliberation.
3. The Topics docs SHALL state the mapping once, next to the Topics/`ontology` sentence, and the section heading SHALL read "Deliberation (`study` in the code)". The reader manual SHALL mention the code name once. Other docs SHALL say Deliberation. Old specs and earlier DECISIONS entries keep "Study", because they record what happened.
4. Nothing is stored for this change. No new permission, setting, or dependency.
