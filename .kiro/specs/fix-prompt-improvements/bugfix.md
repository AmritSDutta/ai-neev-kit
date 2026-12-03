# Bugfix Requirements Document

## Introduction

A review of every prompt in both apps (the shared base instruction, the Reader and Agent system prompts, the tool descriptions, the Topics and Study prompts, and the suggested-prompt request) found ten places where the model is not told something it needs, which leads to weaker answers or wasted tool calls. The user chose all ten. Each fix adds or edits one sentence; no code logic changes, except a check for a page that was cut at 40,000 characters.

## Bug Analysis

### Current Behavior (Defect)

1.1 WHEN the agent has a page tool that fits the request THEN the model may read the page or search the web instead, because nothing tells it to prefer the page's own tools.

1.2 WHEN the user selects text and asks about "this" or "it" THEN the reader's model may answer about the whole page.

1.3 WHEN the page text is longer than 40,000 characters THEN it is cut silently, and the model may say the page does not mention something it never saw.

1.4 WHEN the Topics model names a topic in its own words THEN the topic is dropped, because a topic must be found in the page text; the prompt only says the topic "appears in the page".

1.5 WHEN Study suggests a question that names no selected topic, or asks what the shown definitions already say THEN the question gets no topic chips, or repeats what is on screen.

1.6 WHEN a model searches the web THEN it may send several near-identical searches and use up the per-turn web budget.

1.7 WHEN a model asks to fetch an address on another site or with a query string THEN it is not told that the user is asked first.

1.8 WHEN the user writes in a language other than English THEN the reply may be in English, and the model is not told that its reply is shown as formatted Markdown.

1.9 WHEN the reader cites sections THEN the model may cite a section that does not exist, or put all citations at the end.

1.10 WHEN the agent suggests a prompt to try THEN the suggestion may contain a raw tool name.

### Expected Behavior (Correct)

2.1 The agent's system instruction SHALL say: when one of the page's tools fits the request, use it instead of reading the page or searching the web.

2.2 The reader's system instruction SHALL say: when the user says "this", "it", or "here" and there is a selection, they mean the selection.

2.3 WHEN the page text given to the reader is at the 40,000-character cut (`MAX_TEXT` in `shared/page/extract.js`) THEN the snapshot SHALL say that the text is cut before the page's end, and that if the answer could be in the missing part, the model should say so.

2.4 The Topics prompt SHALL ask for each topic copied exactly as the page writes it.

2.5 The Study prompt SHALL ask that each question names at least one of the topics, and does not ask what the given definitions already answer.

2.6 Each web search tool description SHALL say: start with one focused query, and search again only if the results are not enough.

2.7 Each scrape or fetch tool description SHALL say that fetching an address on another site, or one with a `?` part, asks the user first.

2.8 The shared base instruction SHALL say: reply in the language the user writes in, and use short Markdown (lists, bold) when it helps.

2.9 The reader's citation rule SHALL say: cite only sections that exist, right after the sentence they support.

2.10 The suggested-prompt request SHALL ask for the request in plain words, without the tool's name.

### Unchanged Behavior (Regression Prevention)

3.1 The untrusted-content rules, the approval rules, the routing question, the scoring tiers, the highlight tool, the dictionary, the calculator, and the tool-check reviewer SHALL CONTINUE TO read as today.

3.2 Tool names, schemas, limits, and the date line SHALL CONTINUE TO be the same. The tool-description length caps SHALL CONTINUE TO hold.

3.3 Prompt effects need a real model. The changes SHALL be checked by hand in Chrome; the tests only check the wording is present.
