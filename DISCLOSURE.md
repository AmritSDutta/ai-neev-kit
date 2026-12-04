# Disclosure

## Origin

ai-neev-kit was written for this hackathon submission, as stated in `docs/PLAN.md`. The repository history starts with the plan and the Kiro files, then adds the code milestone by milestone.

## AI assistance

The code, tests, and documentation were written with Kiro, an AI coding assistant, working from the specification in `docs/PLAN.md` and the files under `.kiro/`. The project owner chose the scope, supplied the model IDs, left review comments, and merged each pull request. Kiro wrote the implementation milestone by milestone, one pull request per milestone (see the repository history). Treat the code in this repository as AI-written code that a person merged, not as code a person typed. It has not had an independent security review.

## Third-party software

| Item | Use | License |
| --- | --- | --- |
| [esbuild](https://github.com/evanw/esbuild) 0.25.x and its platform packages | Dev dependency only. Bundles the extensions. It is not part of the shipped runtime code. | MIT |
| [markdown-it](https://github.com/markdown-it/markdown-it) 14.x | Runtime dependency, bundled into both extensions. Formats model replies. Its own dependencies are linkify-it, mdurl, uc.micro, punycode.js (MIT) and entities (BSD-2-Clause). `argparse` is only used by its command-line tool and is not bundled. | MIT |
| Node.js built-in modules | Tests, build scripts, and the demo server | Node.js license |

The shared library and the demo pages have no runtime dependencies. The extensions bundle `markdown-it` and its dependencies (see above) and no other third-party library code. Fonts and images are not used. The zip writer in `scripts/package.mjs` is written in this repository.

## Third-party services and APIs

The language model, web, and decision services are called only when you enter a key and select the service. The dictionary and math services need no key and have no setting: the model can use them in both apps whenever you ask about a word or a calculation. The tests make no call to any of them.

| Service | Used for |
| --- | --- |
| Google Gemini API | Language model and decision model |
| OpenAI API, or any OpenAI-compatible endpoint you choose | Language model and decision model |
| Tavily, Firecrawl, TinyFish | Web search, page scrape and fetch |
| Jev, by TypeSafe (`api.typesafe.ai`) | Decision model |
| Free Dictionary API (`api.dictionaryapi.dev`) | English word meanings. Only the word is sent. No key |
| math.js web service (`api.mathjs.org`) | Calculations and unit conversions. Only the expressions are sent, up to 10 of 500 characters each, written by the model. No key |

Page text, your questions, and tool results are sent to the model provider you select. They can also reach the web or decision service you select, when a tool needs them. Read their terms before you use them with private data. The extensions have no server of their own, no accounts, no telemetry, and no cloud sync.

## Standards and concepts

- Chrome Extension Manifest V3 and the `sidePanel`, `scripting`, and `activeTab` APIs.
- WebMCP (`document.modelContext`): an early browser proposal. This project implements its own small reader for that shape, and a polyfill for the demo page. Details and assumptions are in `docs/DECISIONS.md`.
- The Model Context Protocol idea of tools with a name, description, input schema, and annotations.

## Content

The demo articles, notes, and catalog are written for this project and are not taken from other sources. Model names and API request formats come from the project specification and the project owner. Where a field is an assumption (for example the Firecrawl and TinyFish response fields), `docs/DECISIONS.md` says so.

## Personal data and secrets

No keys, `.env` files, or personal data are committed. Keys entered in the extensions are encrypted on your device with a non-extractable key.

## Privacy and terms

The privacy policy and the terms of use are in [`PRIVACY_AND_TERMS.md`](PRIVACY_AND_TERMS.md). Each extension links to it from the bottom of its side panel and its settings page, after its version number. Downloading, installing, enabling or using the extensions, from a store, a GitHub Release or the source, means accepting it. The licence notices for the open-source packages that the extensions bundle are in [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md), and each release zip carries it.
