# ▸ TAREXEN // LOCAL AI COMMAND DECK

**One prompt. Up to four local models. One screen.** An offline desktop app for Ollama and LM Studio, wrapped in a retro cyberpunk HUD.

![Model Arena comparing three local models side by side](screenshots/model-arena.png)

_Screenshots shown in Simulation Mode._

## ▸ What it does

- **Model Arena** — Run the same prompt through 2–4 Ollama or LM Studio models side by side, watch live tokens/sec, and star the answer you'd keep.
- **Prompt chains** — Build reusable multi-step workflows, with a different model for each step and the output of one step feeding the next.
- **Verified Memory** _(v1.1.0)_ — Search your own documents locally. The app answers with citations, asks for clarification, or abstains.
- **Hardware fit check** _(v1.1.0)_ — See your PC's hardware tier and get guidance on which installed models fit.
- **Prompt Vault** — Save prompts with titles, system prompts, and tags, and keep a local history of your runs.
- **Four CRT themes** — Neon Cyan, CRT Amber, Acid Green, and Hot Magenta, with toggleable scanlines and pixel fonts.
- **100% offline** — Run your models locally with no account, no analytics, and no telemetry.

### ▸ Prompt chains

![Automation Chain Deck running a three-step code review chain](screenshots/prompt-chains.png)

### ▸ Prompt Vault

![Prompt Vault with saved prompts and run history](screenshots/prompt-vault.png)

### ▸ Overview

![Local AI Command Deck v1.1.0 overview](screenshots/v1.1-overview.png)

## ▸ Get it

| Edition | Price | Download |
| --- | --- | --- |
| Free v1.0 demo | $0 (pay what you want) | [Download on itch.io](https://tarexen.itch.io/local-ai-command-deck) |
| Full v1.1.0 + v1.2 Rust/Tauri Linux preview bonus | $7 one-time, no subscription | [Get it on Payhip](https://payhip.com/b/DCVfe) |

The free demo includes a Simulation Mode, so you can explore the app before connecting a model.

## ▸ Platforms

- **Windows** (64-bit) and **Linux** (64-bit)
- **macOS:** not available yet
- Requires **Ollama** or **LM Studio** installed locally.

## ▸ Support

Tarexen Studio just launched this app, and your feedback helps us decide what to build next.

This repository holds the free v1.0 source code. Ready-to-run builds are distributed through [itch.io](https://tarexen.itch.io/local-ai-command-deck) and [Payhip](https://payhip.com/b/DCVfe). Issues are welcome for bug reports and feature requests: [open an issue](https://github.com/aihub8206-eng/local-ai-command-deck/issues). Please don't include private data in bug reports.


## ▸ Build from source

This repository contains the source code for the **free v1.0 demo** of Local AI Command Deck. The full **v1.1.0** plus the **v1.2 Rust/Tauri Linux bonus** are available on [Payhip](https://payhip.com/b/DCVfe).

**You need:** [Node.js](https://nodejs.org/) 20 or newer (with npm), and internet access the first time so npm can download Electron.

```bash
git clone https://github.com/aihub8206-eng/local-ai-command-deck.git
cd local-ai-command-deck
npm install
npm start          # launch the app
npm run start:dev  # launch with DevTools
```

If Electron's binary was not downloaded during `npm install`, run `node node_modules/electron/install.js` and then `npm start` again.

**Package installers** (output goes to `release/`):

| Command | Output |
| --- | --- |
| `npm run dist:win` | Windows x64 installer and portable `.exe` |
| `npm run dist:linux` | Linux x64 `.AppImage` and `.tar.gz` |
| `npm run dist:mac` | macOS `.dmg` (must be built on macOS) |

**What's inside:** `main.js` (Electron main process), `preload.js` (secure bridge), `renderer/` (the HUD interface, styles and bundled fonts), `build/` (app icons) and `electron-builder.yml` (packaging settings).

**License:** the source code is MIT licensed (see [LICENSE](LICENSE)). The bundled pixel fonts are under the SIL Open Font License 1.1 (see [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md)).

---

© 2026 Tarexen Studio
