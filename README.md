# LocalMind

**Privacy-first local AI assistant for your browser.** Summarize and explain any web page with a model that runs 100% on your device — no servers, no API keys, no tracking.

A Chrome (Manifest V3) side-panel extension built with [WXT](https://wxt.dev), React 19, TypeScript and Tailwind CSS 4.

[![Build](https://github.com/Gekata322/localmind-extension/actions/workflows/build.yml/badge.svg)](https://github.com/Gekata322/localmind-extension/actions/workflows/build.yml)
![Chrome MV3](https://img.shields.io/badge/Chrome-MV3-4285F4?logo=googlechrome&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178C6?logo=typescript&logoColor=white)
[![License: MIT](https://img.shields.io/badge/License-MIT-8b5cf6.svg)](LICENSE)

## Features

- **Side Panel UI** (opens on toolbar click) with one-click article actions:
  - «Суть статьи» / *Summarize* — concise article summary
  - «Главные тезисы» / *Key points* — key takeaways as a bullet list
  - «Объясни просто» / *Explain simply* — plain-language explanation
- **EN/RU switcher for every UI label** — one toggle in the header changes buttons,
  hints, errors and the prompts sent to the model; the choice is persisted via `chrome.storage`
- **Free-form follow-up questions** about the current article
- **Two local AI engines behind one interface:**
  - **Chrome AI** — the built-in Prompt API (`window.LanguageModel`, Gemini Nano), available in Chrome 131+ (see [flags](#enabling-chrome-built-in-ai))
  - **WebGPU Local** — [WebLLM](https://github.com/mlc-ai/web-llm) running `Qwen2.5-1.5B-Instruct` fully in-browser via WebGPU; weights (~1 GB) are downloaded once and cached in IndexedDB
- **Readable extraction** — `@mozilla/readability` on a cloned DOM, truncated to 8 000 characters to fit small local context windows
- **Streaming Markdown answers** with a live download-progress overlay while the fallback model initializes
- Graceful handling of restricted pages (`chrome://`, PDF viewer, Web Store)

## Architecture

```mermaid
flowchart LR
    subgraph Chrome[Chrome MV3 extension]
        A[Active tab] -->|Readability extract<br/>cloned DOM, 8k chars| B[Content script]
        B -->|chrome.runtime message| C[Side Panel<br/>React 19 + Tailwind]
        C --> D{Engine}
        D -->|available| E[Chrome Built-in AI<br/>LanguageModel API]
        D -->|fallback| F[WebLLM + WebGPU<br/>Qwen2.5-1.5B-Instruct]
        E --> H[Streaming Markdown<br/>answers]
        F --> H
    end
    F -. first run only .-> I[(Model weights<br/>~1 GB, cached)]
```

Both engines run inference locally. The only network request LocalMind itself can make is the one-time download of the open-weights fallback model.

## Getting started

### Prerequisites

- Node.js 20+
- Chrome 116+ (WebGPU fallback); Chrome 131+ recommended for the built-in engine

### Install & run

```bash
npm install
npm run dev      # watch mode
npm run build    # production bundle in .output/chrome-mv3
npm run zip      # distributable zip
```

Load the unpacked extension: `chrome://extensions` → Developer mode → **Load unpacked** → select `.output/chrome-mv3`.

### Enabling Chrome Built-in AI

The primary engine uses the experimental Prompt API that ships inside Chrome:

- **Chrome 131–137**: open `chrome://flags/#prompt-api-for-gemini-nano` and `chrome://flags/#optimization-guide-on-device-model` (set to **Enabled BypassPerfRequirement**), then relaunch.
- **Chrome 138+**: available for extensions without flags. Check `chrome://components` → **Optimization Guide On Device Model** → *Check for update* to make sure the model is downloaded (requires ~22 GB free disk and an integrated GPU).

If the built-in model is unavailable, LocalMind transparently falls back to WebGPU: the first prompt downloads the open-weights Qwen2.5-1.5B model (~1 GB, cached by `unlimitedStorage`), and every following answer works offline.

## Permissions

| Permission | Why it is needed |
| --- | --- |
| `sidePanel` | Opens the assistant panel next to the page. |
| `activeTab` | Reads the active tab on user action. |
| `scripting` | Reserved for on-demand content-script injection. |
| `unlimitedStorage` | Caches the ~1 GB WebGPU model weights locally. |

No `host_permissions`. No remote code. The content script listens only for a message from the LocalMind panel and never sends anything anywhere.

## Local testing checklist

- [ ] `npm run build` completes without errors
- [ ] `npx tsc --noEmit` passes
- [ ] `.output/chrome-mv3` loads via `chrome://extensions` with no manifest warnings
- [ ] Toolbar icon opens the side panel on the current tab
- [ ] Engine badge shows **Chrome AI** (flags on) or **WebGPU Local** (fallback)
- [ ] The **EN/RU toggle** in the header switches every label instantly and survives panel reopen
- [ ] «Суть статьи» / «Главные тезисы» / «Объясни просто» produce streaming Markdown answers
- [ ] Free-form question in the input uses the loaded article as context
- [ ] Restricted page (`chrome://settings`) shows a friendly error instead of crashing
- [ ] First WebGPU run shows the download progress overlay; the second run is instant (cached weights)

## Project structure

```
├── entrypoints/
│   ├── background.ts          # side panel behavior (opens on icon click)
│   ├── content.ts             # Readability extraction, answers panel requests
│   └── sidepanel/             # React 19 UI (EN/RU locales, dark theme)
│       ├── App.tsx
│       ├── index.html
│       ├── main.tsx
│       └── style.css
├── utils/
│   ├── aiEngine.ts            # Chrome AI + WebLLM engines behind one interface
│   ├── i18n.ts                # EN/RU UI strings + language preference (chrome.storage)
│   ├── messages.ts            # messaging protocol (panel ↔ content script ↔ background)
│   └── prompts.ts             # bilingual prompt templates + action labels
├── scripts/gen-icons.mjs      # deterministic PNG/SVG icon generator (no dependencies)
├── public/icon/               # generated icons (gitignored)
├── GUIDE-RU.md                # quick-start guide in Russian
└── .github/workflows/build.yml
```

## Privacy

- Page content and prompts are processed **only** by the on-device engine.
- No analytics, no error reporting, no remote code.
- The WebGPU fallback downloads open-weights model files (from HuggingFace) once on first use; everything after that is offline.

## License

[MIT](./LICENSE) — © 2026 Gekata322
