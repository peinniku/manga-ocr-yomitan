# pic_yomi

English | [日本語](README.ja.md) | [简体中文](README.zh-CN.md)

**A local-first Japanese dictionary, OCR, and flashcard tool for macOS — look up words directly on plain text or images in any app or browser.**  
Text / OCR lookup → Japanese dictionary definitions + Chinese contextual explanations + native/neural audio → one-click flashcard creation (with automatic manga panel cropping) → **FSRS-7** spaced repetition → offline mobile PWA sync. Self-contained, with your data staying under your control.

[Features](#features) · [Quick Start](#quick-start) · [Browser Extension](#browser-extension) · [Mobile Offline Review & Sync](#mobile-offline-review--sync) · [Architecture & Implementation](#architecture--implementation) · [Development & CLI](#development--cli) · [Data, Privacy & Licenses](#data-privacy--licenses)

<p align="center">
  <img src="docs/assets/lookup-demo.gif" alt="pic_yomi Shift-hover lookup, Chinese explanation, and one-click card saving" width="840" />
</p>

---

## Features

- **Global Screen Lookup (Any macOS App)**: Hold `Shift` and move your cursor over Japanese text for live lookup and on-screen word highlighting, or press **`⌥⌘J`** to capture around the cursor and open an interactive lookup popup. Uses Apple Vision for horizontal UI text and local ONNX models for vertical manga text.
- **Browser Extension (Chrome / Zen / Firefox)**: Hold `Shift` over web text for instant lookup, or hold `Shift` over web images to run OCR and look up characters in place. Handles original-resolution image fetching on X (`pbs.twimg.com`) and Referer headers on Pixiv automatically.
- **Local Dictionary Engine & Contextual Explanations**: Import Yomitan-format `.zip` dictionaries and frequency lists locally. Saving a card captures the sentence and manga panel crop, while an optional LLM fills in Chinese contextual explanations, sentence translations, and homograph reading disambiguation in the background.
- **Word & Sentence Pronunciation**: Words prioritize native recordings (JapanesePod101 → Wikimedia Lingua Libre), falling back to Azure Neural TTS (or macOS Kyoko when unconfigured) for rare words and full sentences. All clips are cached on disk.
- **Frictionless Review & Offline Mobile Sync**: Scheduled with official **FSRS-7**. Defaults to a two-button flow ("Forgot / Remembered"), with an optional four-button mode ("Again / Hard / Good / Easy"). The mobile PWA runs the exact same Rust scheduler compiled to WebAssembly for offline review and automatic conflict-free sync.

<p align="center">
  <img src="docs/assets/desktop-review.gif" alt="pic_yomi macOS desktop review interface built with Rust and GPUI" width="820" />
</p>

---

## Quick Start

> Note: The desktop and mobile UI labels are currently in Simplified Chinese; the corresponding Chinese labels are shown alongside English descriptions below for easy navigation.

### Prerequisites

- **OS**: macOS 13+ (Apple Silicon)
- **Toolchain**: [Rust](https://rustup.rs), Node.js, Xcode Command Line Tools (full Xcode is not required)

### 1. Build & Install the Desktop App

```bash
git clone https://github.com/peinniku/manga-ocr-yomitan.git pic_yomi
cd pic_yomi

# Required to compile the shared FSRS scheduler to WebAssembly for the mobile PWA
rustup target add wasm32-unknown-unknown

# (Recommended, one-time) Create a local code-signing identity so macOS preserves
# Screen Recording permission across rebuilds
scripts/make-signing-cert.sh

# Build the release desktop app + web bundle and install to /Applications/pic_yomi.app
scripts/bundle-macos.sh --install
```

### 2. First-Run Setup

Launch `/Applications/pic_yomi.app` and open **Settings (`设置`)** in the sidebar:

| Section | Required? | Details |
|---|---|---|
| **Dictionaries (`词典`)** | **Required** | Click **Import (`导入词典…`)** and select your Yomitan-format `.zip` dictionaries (e.g., Shinmeikai, Daijirin, Jitendex, JPDB frequency). Stored locally only; never committed or distributed. |
| **OCR Models (`OCR 模型`)** | **For manga** | Click **Download Models (`下载模型`)** (~55 MB, SHA-256 verified) for vertical manga and speech-bubble text. Horizontal UI/web text uses macOS Vision and needs no download. |
| **Chinese Explanations (`中文解释`)** | Optional | Enter any OpenAI-compatible endpoint (DeepSeek, Qwen, Kimi, OpenAI, local Ollama) or Gemini native endpoint (e.g., `https://generativelanguage.googleapis.com/v1beta`), model name, and API key, then click **Test (`测试`)**. |
| **Pronunciation (`发音`)** | Optional | Enter your Azure Speech key and region (e.g., `japaneast`) to choose from 8 Japanese neural voices. Leave blank to use native recordings + macOS Kyoko. |

### 3. Daily Usage

- **Screen lookup anywhere**: Hold `Shift` and move your cursor onto Japanese text to show the popup and word highlight (click outside to dismiss), or press `⌥⌘J` for a focused lookup window. macOS will ask for **Screen Recording** permission on first use (*System Settings → Privacy & Security → Screen Recording*); screenshots are processed strictly locally.
- **Review shortcuts**: `Space` / `Enter` to reveal the answer (press again to mark "Remembered"), `1` for "Forgot" (`1`–`4` for Again / Hard / Good / Easy in four-button mode), `R` to replay word audio.

---

## Browser Extension

While running, the desktop app serves a local API on `127.0.0.1:7331` for the browser extension. By default, the desktop `Shift` screen scanner stays out of common browsers so the extension can read DOM text directly.

Build the extension bundles:

```bash
node extension/build.mjs
```

Install for your browser:

- **Chrome / Chromium**: Open `chrome://extensions` → enable **Developer mode** → **Load unpacked** → select `extension/dist/chrome`.
- **Zen**: Zen allows disabling extension signature checks so the local `.xpi` stays installed across restarts. Set `xpinstall.signatures.required` to `false` in `about:config` once, then run `node extension/build.mjs --zen` (or install `extension/dist/picyomi-firefox.xpi` from `about:addons` → gear icon → **Install Add-on From File**) to install or hot-update in one click.
- **Firefox**: Release builds require Mozilla-signed extensions:
  - Temporary: `about:debugging` → **This Firefox** → **Load Temporary Add-on** → select `extension/dist/firefox/manifest.json` (removed when Firefox closes).
  - Permanent: Self-sign as unlisted with a free AMO account: `npx web-ext sign --channel=unlisted --source-dir extension/dist/firefox --api-key=… --api-secret=…`.

**Usage**: Hold `Shift` while hovering over an image to trigger OCR; once recognized (or on any regular web text), hold `Shift` over Japanese characters to look up words and click **＋ 加入词单** to save a card.

---

## Mobile Offline Review & Sync

The mobile client is an installable PWA ("Add to Home Screen") that works fully offline and syncs automatically when online. Two sync backends are supported:

<p align="center">
  <img src="docs/assets/mobile-pwa.png" alt="pic_yomi mobile PWA card front and revealed answer with FSRS-7 scheduling" width="680" />
</p>

### Option A: Cloudflare Cloud Sync (Recommended)

Deploy a private sync hub on your own Cloudflare free-tier account so **syncing works even when your Mac is asleep or off**. No R2 bucket or credit card is required.

1. Log in to Cloudflare once inside `cloud/`:
   ```bash
   cd cloud && npm install && npx wrangler login
   ```
2. Deploy from the repository root:
   ```bash
   scripts/deploy-cloud.sh
   ```
   This builds the PWA, provisions a D1 database and schema, deploys the Worker (`https://picyomi.<subdomain>.workers.dev`), and stores a newly generated pairing token locally and as a Worker secret (never printed or committed).
3. The Mac app syncs in the background every 30 seconds (or immediately after local edits) and incrementally uploads card images and pronunciation clips for mobile use.
4. Open **Settings → Phone Sync (`设置 → 手机同步`)**, scan the QR code with your phone camera, open in Safari, and choose **Share → Add to Home Screen**.

### Option B: Tailscale Direct Sync (Zero Third-Party Cloud)

Keep all traffic strictly between your own devices:

1. Sign in to [Tailscale](https://tailscale.com) on both your Mac and phone, and enable **MagicDNS** and **HTTPS Certificates** in the Tailscale admin console.
2. Expose the local server inside your tailnet (not publicly reachable):
   ```bash
   tailscale serve --bg 7331
   ```
3. Open **Settings → Phone Sync (`设置 → 手机同步`)** and scan the QR code to pair.

### Migrating from Anki

Import Anki notes containing `Expression` / `Reading` fields (the standard Yomitan note layout) along with their review history so FSRS picks up seamlessly. Safe to run while Anki is open (reads from an in-memory copy without modifying Anki) and idempotent across repeated runs:

```bash
# Omit the last argument to import all decks
cargo run -p picyomi-core --bin picyomi-cli -- import-anki \
  ~/Library/Application\ Support/Anki2/<Profile>/collection.anki2 Yomitan
```

Definitions are regenerated from your locally imported dictionaries when available, falling back to the original Anki text otherwise.

---

## Architecture & Implementation

### System Topology

<p align="center">
  <img src="docs/assets/architecture.svg" alt="pic_yomi System Architecture" width="960" />
</p>

### Repository Structure

| Directory | Responsibility |
|---|---|
| `crates/app` | macOS desktop app (GPUI / `gpui-kit`): main views, `Shift` screen scanner, click-through highlight overlay, floating popups |
| `crates/core` | Core library & `picyomi-cli`: SQLite storage, dictionary import & lookup, dual OCR, panel cropping, LLM, audio, cloud sync, Axum local server |
| `crates/srs` | Shared FSRS-7 scheduler compiled both as native `rlib` and `wasm32` (`web/public/srs.wasm`) |
| `extension` | Chrome / Firefox / Zen extension (closed Shadow DOM popup, invisible per-character image overlay) |
| `web` | Offline-first mobile PWA (Preact + IndexedDB + Service Worker + WASM FSRS) |
| `cloud` | Cloudflare Worker + D1 sync hub implementing the exact same `/api/sync` protocol as the local server |
| `scripts` | macOS bundling/signing scripts and Cloudflare deployment script |

### Core Design Notes

#### 1. Dual-Engine OCR & Automatic Panel Cropping

Benchmarked on 150 sampled manga text boxes from [JMangaBench_Read](https://github.com/muscgab/JMangaBench_Read) (2026-10, 7,789 boxes total) on an Apple M4:

| Recognizer | Character Error Rate (CER) | Exact Sentence Match | Speed |
|---|---|---|---|
| **charspot-small (used here)** | **1.49%** | **92.7%** | **19 ms / box** (ONNX CPU) |
| manga-ocr (reference baseline) | 6.14% | 73.3% | 244 ms / box (GPU) |

- **Per-character localization**: `RT-DETR` (`ogkalu/comic-text-and-bubble-detector`) detects bubbles and text regions, and `charspot-small` predicts **every character's bounding box and reading order** (~0.3 s per full page). Hover hit-testing maps directly to the exact character offset under the cursor.
- **Parallel screen engines**: Screen lookup runs Apple Vision and manga OCR concurrently. Vertical hits prefer `charspot`; horizontal UI/web text prefers Vision, whose line observations are grouped back into paragraphs for full sentence context.
- **Single-capture hover scanning**: Holding `Shift` captures and recognizes the cursor region once; subsequent mouse movement performs pure in-memory hit-testing so the highlight and popup stay responsive.
- **Manga panel cropping (`crates/core/src/panel.rs`)**: Rather than cropping tightly around the speech bubble, pic_yomi scans outward from the bubble edges for thin dark frame lines to crop the enclosing manga panel (*koma*) for visual context.

#### 2. Cursor-Tolerant Lookup, Furigana & Homograph Disambiguation

- **Mid-word cursor lookup (`crates/core/src/lookup.rs`)**: Pointing anywhere inside a word (e.g., at `強` in `勉強` or `立` in `腹が立った`) scans backward to `lindera` (embedded IPADIC) token boundaries and kanji runs, applies rule-based deinflection with tokenizer base-form fallback, and ranks candidates by boundary alignment, match length, dictionary priority, inflection steps, and frequency. Same-word entries within a dictionary are merged, and Japanese personal names (surname + given name) are recognized automatically.
- **Context-driven reading disambiguation**: After saving a card, [`crates/core/src/service.rs`](crates/core/src/service.rs) asynchronously fetches a Chinese explanation (with periodic background backfill for any un-explained cards). When a kanji expression has multiple dictionary readings (e.g., `額`: `がく` vs `ひたい`), the LLM selects the reading fitting the sentence, automatically updating the card's reading, definitions, sentence furigana, and word highlight span.
- **Spoiler-free review**: Card fronts hide readings and sentence furigana. If the target kanji word appears spelled in kana in the sentence (e.g., `たるんでる` for `弛む`), it is masked with underscores on the front so the reading is not given away.

#### 3. Event-Sourced FSRS-7 & Conflict-Free Sync

- **Derived schedules (`crates/srs/src/lib.rs`)**: A card's FSRS schedule is never stored as the source of truth. Devices sync card data and append-only `ReviewLog` records, deterministically replaying logs in `(reviewed_at, id)` order to compute the schedule.
- **Conflict-free merge**: `/api/sync` applies last-write-wins (by `updated_at`) for cards and set-union deduplication (by `id`) for review logs, tracked via a server-side monotonic `seq` cursor immune to device clock skew.
- **Identical scheduling across devices**: The Mac runs `crates/srs` natively while the mobile PWA runs the same Rust code via `srs.wasm`. Offline reviews are queued atomically in IndexedDB (`outbox`) and synced when back online.
- **Minimal cloud hub (`cloud/src/index.js`)**: The Cloudflare Worker exposes the exact same sync endpoints as the Mac's Axum server, so the PWA is backend-agnostic. Small card images and audio clips are stored directly in D1's `files` table (up to 1.9 MB per object), keeping deployment free and self-contained.

#### 4. Pronunciation Fallback Chain & Caching

- **Words**: `JapanesePod101` native recording (detects and skips its "no audio" placeholder via SHA-256) → `Wikimedia Commons / Lingua Libre` → `Azure Neural TTS` → `macOS say (Kyoko)`.
- **Sentences**: `Azure Neural TTS` (or `macOS say`). Target kanji words are wrapped in SSML `<sub alias="reading">surface</sub>` so TTS pronounces rare or ambiguous kanji with the card's dictionary reading.
- **Rejection & caching**: All clips are cached on disk under `audio/`. Bad native recordings can be permanently blocklisted by content hash via `picyomi-cli audio-reject`, regenerating the clip and re-uploading it to the cloud hub. The mobile PWA prefetches audio and images for today's review queue for offline playback.

---

## Development & CLI

### Build & Test

```bash
# Rust unit tests (deinflection, lookup ranking, FSRS-7 replay, sync merge, panel cropping, SSML)
cargo test --workspace

# Mobile PWA tests (verifies srs.wasm matches native Rust scheduling field-for-field)
cd web && npm install && npm test

# Cloudflare Worker sync protocol tests
cd cloud && npm install && npm test

# Run the desktop app in debug mode
cargo run -p picyomi
```

### `picyomi-cli` Reference

Invoke via `cargo run -p picyomi-core --bin picyomi-cli -- <subcommand>` (or run `target/release/picyomi-cli` directly):

| Command | Description |
|---|---|
| `import-dict [--disabled] <zip>...` | Import one or more Yomitan dictionary `.zip` archives |
| `dicts [--enable ID] [--disable ID]` | List or toggle imported dictionaries |
| `lookup <text> [offset]` | Debug lookup candidates, ranking, and latency at a character offset |
| `ocr <image>...` | Run manga OCR (`RT-DETR` + `charspot`) on image files |
| `ocr-screen <image>...` | Run Apple Vision horizontal OCR on screenshot files |
| `panels <image> <out_dir>` | Export detected manga panel crops for every text block in an image |
| `set-llm <base_url> <model>` | Configure LLM endpoint and model (reads API key from `$LLM_API_KEY`) |
| `explain <word> <sentence> [reading]` | Test a single Chinese explanation request |
| `fill-explanations` | Backfill Chinese explanations for all cards missing one |
| `check-readings` | Re-evaluate multi-reading cards against their sentences via LLM |
| `set-reading <expression> <reading>` | Override a card's reading and refresh its definitions and explanation |
| `eval-lookup` | Evaluate top-1 lookup accuracy across all saved cards and their sentences |
| `audio <word> <reading> [sentence] [out]` | Fetch or synthesize pronunciation audio |
| `audio-reject <word> <reading>` | Blocklist an incorrect native recording, regenerate, and queue cloud re-upload |
| `import-anki <collection.anki2> [deck]` | Migrate cards and review history from Anki |
| `cloud-setup <hub_url>` / `cloud-sync [--once]` | Point Mac to a cloud hub / run a manual sync round with report |
| `serve [port]` | Run the local HTTP API server standalone (default port `7331`) |

---

## Data, Privacy & Licenses

### Local Data

- Default data directory: `~/Library/Application Support/pic_yomi/` (overridable via `PICYOMI_DATA`), containing `picyomi.db` (SQLite), `media/`, `audio/`, and `models/`.
- The local HTTP API binds exclusively to `127.0.0.1`. Every `/api/*` endpoint except local extension pairing requires the pairing token (`Authorization: Bearer …` or `?t=` for media URLs).

### Outbound Network Requests

- **OCR**: 100% local (ONNX Runtime / Apple Vision). Screenshots never leave your Mac.
- **Chinese explanations** (only when configured): Sends the word, reading, sentence, and first dictionary snippet to your chosen LLM provider.
- **Audio**: Queries JapanesePod101 and Wikimedia Commons for native word recordings; sends text to your configured Azure Speech region when Azure TTS is enabled.
- **Cloud sync** (only when deployed): Cards (including dictionary definition snapshots), review logs, panel crops, and audio clips are stored in **your own Cloudflare account**. Keep your pairing link private, as cards contain dictionary text.

### Licenses & Model Licenses

- Source code is licensed under the **MIT License** — see [LICENSE](LICENSE).
- OCR models are downloaded on demand on first use and are not redistributed in this repository:
  - Detection: `ogkalu/comic-text-and-bubble-detector` — **Apache-2.0**
  - Recognition: `muscgab/manga-ocr-charspot-small` — **CC BY-NC-SA 4.0 (Non-Commercial)**

### Acknowledgements

[charspot / JMangaBench_Read](https://github.com/muscgab) · [ogkalu/comic-text-and-bubble-detector](https://huggingface.co/ogkalu/comic-text-and-bubble-detector) · [fsrs-rs](https://github.com/open-spaced-repetition/fsrs-rs) · [GPUI](https://www.gpui.rs) / [gpui-kit](https://github.com/longbridge/gpui-kit) · [ONNX Runtime / ort](https://ort.pyke.io) · [lindera](https://github.com/lindera/lindera) · Yomitan dictionary format.
