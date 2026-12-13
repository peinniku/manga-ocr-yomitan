# pic_yomi

[English](README.md) | 日本語 | [简体中文](README.zh-CN.md)

**macOS のあらゆるアプリやブラウザ上で、テキストも画像もその場で引けるローカル完結型の日本語辞書＆単語帳ツール。**  
テキスト / OCR 検索 → 国語辞典の語釈・中国語文脈解説・音声 → ワンクリックでカード化（漫画のコマを自動切り出し）→ **FSRS-7** 分散学習 → モバイル PWA でのオフライン復習・同期までを単体で完結します。データはすべて自分の手元に保存されます。

[主な機能](#主な機能) · [クイックスタート](#クイックスタート) · [ブラウザ拡張機能](#ブラウザ拡張機能) · [モバイルオフライン復習と同期](#モバイルオフライン復習と同期) · [アーキテクチャと実装詳細](#アーキテクチャと実装詳細) · [開発と CLI](#開発と-cli) · [データ・プライバシー・ライセンス](#データプライバシーライセンス)

<p align="center">
  <img src="docs/assets/lookup-demo.gif" alt="pic_yomi Shift ホバー辞書検索・中国語解説・ワンクリック単語帳追加デモ" width="840" />
</p>

---

## 主な機能

- **画面全体の日本語検索（あらゆる macOS アプリ対応）**：`Shift` を押しながらカーソルを合わせるだけでリアルタイム検索＆単語ハイライト。**`⌥⌘J`** でカーソル周辺の文字を認識し、操作可能な辞書ポップアップを開くこともできます。横書き UI には macOS 標準の Vision、漫画の縦書きにはローカル ONNX モデルを使用します。
- **ブラウザ拡張機能（Chrome / Zen / Firefox）**：Web テキストは `Shift` ホバーで即時検索。Web 画像は `Shift` ホバーで OCR 実行後、文字単位でそのまま辞書引きできます。X（`pbs.twimg.com`）のオリジナル解像度取得や Pixiv の Referer 付与にも対応しています。
- **内蔵辞書エンジン＆文脈解説**：Yomitan 形式の `.zip` 辞書・頻度辞書をローカルに取り込み可能。カード保存時に例文と漫画のコマ画像を自動取得し、設定した LLM がバックグラウンドで中国語の意味・例文訳・同形異音語の読み判定を補完します。
- **単語・例文の発音再生**：単語はネイティブ録音（JapanesePod101 → Wikimedia Lingua Libre）を優先し、録音がない語や例文全体は Azure Neural TTS（未設定時は macOS 標準の Kyoko）で読み上げます。音声はすべてローカルにキャッシュされます。
- **ストレスのない復習＆スマホでのオフライン同期**：公式 **FSRS-7** を採用。デフォルトは「忘れた / 覚えた」の 2 ボタン（設定で 4 ボタンに変更可能）。モバイル PWA でも同じ Rust コードをコンパイルした WebAssembly でスケジューリングを行い、オフライン復習後に自動で競合なく同期します。

<p align="center">
  <img src="docs/assets/desktop-review.gif" alt="pic_yomi macOS デスクトップアプリの復習画面（Rust + GPUI）" width="820" />
</p>

---

## クイックスタート

> 注：現在のアプリ UI 表記は簡体字中国語です。下の案内では画面で見つけやすいよう、中国語のラベルを括弧内に併記しています。

### 動作要件

- **OS**：macOS 13+（Apple Silicon）
- **開発ツール**：[Rust](https://rustup.rs)、Node.js、Xcode Command Line Tools（Xcode 本体は不要）

### 1. デスクトップアプリのビルドとインストール

```bash
git clone https://github.com/peinniku/manga-ocr-yomitan.git pic_yomi
cd pic_yomi

# モバイル PWA 向けに FSRS を WebAssembly へコンパイルするため必要
rustup target add wasm32-unknown-unknown

# （推奨・初回のみ）ローカル署名証明書を作成し、再ビルドのたびに「画面収録」権限を
# 付与し直す手間を省く
scripts/make-signing-cert.sh

# release 版アプリと Web アセットをビルドし、/Applications/pic_yomi.app にインストール
scripts/bundle-macos.sh --install
```

### 2. 初回セットアップ

`/Applications/pic_yomi.app` を起動し、左サイドバーから **設定（`设置`）** を開きます：

| 項目 | 必須度 | 内容 |
|---|---|---|
| **辞書（`词典`）** | **必須** | **インポート（`导入词典…`）** から Yomitan 形式の `.zip` 辞書（新明解、大辞林、Jitendex、JPDB 頻度など）を取り込みます。辞書はローカル DB のみに保存されます。 |
| **OCR モデル（`OCR 模型`）** | **漫画を読む場合** | **モデルをダウンロード（`下载模型`）**（約 55 MB、SHA-256 検証付き）をクリック。縦書き・吹き出し認識に使用します。横書きテキストは macOS Vision を使うため不要です。 |
| **中国語解説（`中文解释`）** | 任意 | OpenAI 互換 API（DeepSeek、Qwen、Kimi、OpenAI、ローカル Ollama など）または Gemini ネイティブ API（例：`https://generativelanguage.googleapis.com/v1beta`）の URL・モデル・API キーを入力し、**テスト（`测试`）** で確認します。 |
| **発音（`发音`）** | 任意 | Azure Speech のキーとリージョン（例：`japaneast`）を入力すると 8 種類の日本語ニューラル音声を試聴・選択できます。未入力時はネイティブ録音＋macOS Kyoko になります。 |

### 3. 日常の使い方

- **画面上のどこでも辞書引き**：`Shift` を押しながら日本語へカーソルを合わせるとポップアップとハイライトが追従します（外側クリックで閉じる）。固定ウィンドウで操作したい場合は `⌥⌘J`。初回のみ「画面収録」権限（*システム設定 → プライバシーとセキュリティ → 画面収録*）が必要です。スクリーンショットはローカルでのみ処理されます。
- **復習ショートカット**：`Space` / `Enter` で解答表示（表示後に再押下で「覚えた」）、`1` で「忘れた」（4 ボタン時は `1`–`4` で もう一度 / 難しい / 正解 / 簡単）、`R` で発音を再生。

---

## ブラウザ拡張機能

デスクトップアプリ起動中は `127.0.0.1:7331` でローカル API が待ち受け、ブラウザ拡張から検索・OCR・カード登録を行います。デフォルト設定では、デスクトップ側の `Shift` 画面スキャンは主要ブラウザを自動で除外し、DOM テキストを正確に読める拡張機能に委ねます。

まず拡張機能をビルドします：

```bash
node extension/build.mjs
```

ブラウザごとの導入手順：

- **Chrome / Chromium**：`chrome://extensions` を開く →「デベロッパー モード」をオン →「パッケージ化されていない拡張機能を読み込む」→ `extension/dist/chrome` を選択。
- **Zen**：Zen は拡張機能の署名チェックを無効化できるため、ローカルの `.xpi` をそのままインストールでき、再起動後も維持されます。初回のみ `about:config` で `xpinstall.signatures.required` を `false` に設定し、以降は `node extension/build.mjs --zen` を実行（または `about:addons` → 右上の歯車 →「ファイルからアドオンをインストール」から `extension/dist/picyomi-firefox.xpi` を選択）すればワンクリックで導入・更新できます。
- **Firefox**：正式版では Mozilla による署名が必要です：
  - 一時的に試す：`about:debugging` →「この Firefox」→「一時的なアドオンを読み込む」→ `extension/dist/firefox/manifest.json` を選択（ブラウザ終了で解除）。
  - 継続して使う：AMO アカウントで unlisted 署名（無料）を実施：`npx web-ext sign --channel=unlisted --source-dir extension/dist/firefox --api-key=… --api-secret=…`。

**使い方**：Web 画像の上で `Shift` を押すと OCR が走り、認識後（または通常の Web テキスト上）で `Shift` を押しながら日本語をなぞると辞書ポップアップが開きます。「＋ 加入词单」でカード保存できます。

---

## モバイルオフライン復習と同期

スマートフォンからは Web アプリ（PWA）を「ホーム画面に追加」してオフライン復習できます。同期方式は 2 種類から選べます。

<p align="center">
  <img src="docs/assets/mobile-pwa.png" alt="pic_yomi モバイル PWA のカード表面と解答表示（FSRS-7 スケジューリング）" width="680" />
</p>

### 方式 A：Cloudflare クラウド同期（推奨）

自身の Cloudflare アカウントの無料枠に同期ハブを配置します。**Mac がスリープ中・電源オフでもいつでも同期でき**、R2 やクレジットカード登録は不要です。

1. `cloud/` で一度だけ Cloudflare にログイン：
   ```bash
   cd cloud && npm install && npx wrangler login
   ```
2. リポジトリルートからワンコマンドでデプロイ：
   ```bash
   scripts/deploy-cloud.sh
   ```
   PWA のビルド、D1 データベース作成とスキーマ適用、Worker（`https://picyomi.<サブドメイン>.workers.dev`）のデプロイ、ペアリングトークン生成と Worker Secret 登録まで自動で行います（トークンは標準出力や Git に残りません）。
3. Mac アプリはバックグラウンドで自動同期（30 秒間隔＋ローカル更新時に即時トリガー）し、モバイル向けのコマ画像と音声クリップも段階的にアップロードします。
4. デスクトップの **設定 → モバイル同期（`设置 → 手机同步`）** を開き、iPhone のカメラで QR コードを読み取って Safari で開き、「共有 → ホーム画面に追加」を行います。

### 方式 B：Tailscale 直接同期（クラウド不要）

すべての通信を自分の端末間だけに閉じたい場合：

1. Mac とスマホの両方で [Tailscale](https://tailscale.com) にログインし、管理画面で **MagicDNS** と **HTTPS Certificates** を有効化します。
2. Mac のターミナルで一度実行します（自分の tailnet 内からのみアクセス可能）：
   ```bash
   tailscale serve --bg 7331
   ```
3. デスクトップの **設定 → モバイル同期（`设置 → 手机同步`）** の QR コードを読み取ってペアリングします。

### Anki からの移行

`Expression` / `Reading` フィールドを持つ Anki ノート（Yomitan 形式）を、復習履歴ごとインポートして FSRS でそのまま継続できます。Anki を開いたまま実行可能（メモリ上へコピーして読み取るため元の DB を変更しません）で、重複カードはスキップされるため再実行も安全です：

```bash
# 末尾のデッキ名を省略すると全デッキを取り込みます
cargo run -p picyomi-core --bin picyomi-cli -- import-anki \
  ~/Library/Application\ Support/Anki2/<プロファイル名>/collection.anki2 Yomitan
```

語釈はローカル辞書から再生成を優先し、辞書に見つからない語のみ Anki 側のテキストを保持します。

---

## アーキテクチャと実装詳細

### システム構成図

<p align="center">
  <img src="docs/assets/architecture.svg" alt="pic_yomi System Architecture" width="960" />
</p>

### リポジトリ構成

| ディレクトリ | 役割 |
|---|---|
| `crates/app` | macOS デスクトップアプリ（GPUI / `gpui-kit`）。メイン画面、`Shift` 画面スキャナ、クリックスルー強調オーバーレイ |
| `crates/core` | コアライブラリ＆ `picyomi-cli`。SQLite、辞書取り込み・検索、ハイブリッド OCR、コマ切り出し、LLM、音声、クラウド同期、Axum サーバー |
| `crates/srs` | 共通 FSRS-7 スケジューラ。ネイティブ `rlib` と `wasm32`（`web/public/srs.wasm`）の両方へビルド |
| `extension` | Chrome / Firefox / Zen 用拡張機能（Closed Shadow DOM ポップアップ、画像上の透明文字レイヤー） |
| `web` | オフライン対応モバイル PWA（Preact + IndexedDB + Service Worker + WASM FSRS） |
| `cloud` | Cloudflare Worker + D1 同期ハブ（ローカルサーバーと同一の `/api/sync` プロトコルを実装） |
| `scripts` | macOS パッケージング・署名スクリプト、Cloudflare デプロイスクリプト |

### 主要な設計ポイント

#### 1. ハイブリッド OCR と自動コマ切り出し

[JMangaBench_Read](https://github.com/muscgab/JMangaBench_Read)（2026-10、漫画テキスト枠 7,789 件）から抽出した 150 サンプルにおける M4 実測値：

| 認識モデル | 文字誤り率 (CER) | 文全体完全一致 | 処理速度 |
|---|---|---|---|
| **charspot-small（本プロジェクト採用）** | **1.49%** | **92.7%** | **19 ms / 枠**（ONNX CPU） |
| manga-ocr（比較基準） | 6.14% | 73.3% | 244 ms / 枠（GPU） |

- **文字単位の座標推定**：検出に `RT-DETR`（`ogkalu/comic-text-and-bubble-detector`）、認識に `charspot-small` を組み合わせ、**各文字の矩形座標と読み順**を直接取得します（1 ページ約 0.3 秒）。カーソル下の文字オフセットを正確に引けます。
- **画面検索での並列実行**：画面検索時は Apple Vision と漫画 OCR を並列に走らせ、縦書きテキストは `charspot`、横書きの UI/Web テキストは Vision を優先採用します。Vision の行結果は段落単位へ再結合し、文脈を保ちます。
- **1 回のキャプチャで追従**：`Shift` 長押し時は初回のみキャプチャ＆OCR を行い、その後のマウス移動はメモリ上の座標ヒットテストだけで済ませるため軽快に追従します。
- **漫画コマの自動切り出し（`crates/core/src/panel.rs`）**：吹き出し周辺を機械的にトリミングするのではなく、吹き出しから上下左右へ細い黒い枠線を探索し、その吹き出しを含むコマ全体を切り出してカード画像にします。

#### 2. カーソル位置に寛容な辞書引き・振り仮名・読み判別

- **単語の途中からの検索（`crates/core/src/lookup.rs`）**：「勉強」の「強」や「腹が立った」の「立」など語の途中にカーソルがあっても、`lindera`（内蔵 IPADIC）のトークン境界や連続漢字を遡って開始位置を探索します。ルールベースの活用逆引き＋形態素原形フォールバックで辞書を照合し、「語境界の一致 → 一致長 → 辞書優先度 → 活用ステップ数 → 出現頻度」の順で並べ替えます。同一辞書内の見出し重複統合や、日本人名（姓＋名）の自動認識も行います。
- **文脈に基づく同形異音語の読み決定**：カード登録後、[`crates/core/src/service.rs`](crates/core/src/service.rs) がバックグラウンドで解説を取得します（未解説カードは定期バッチで補完）。同じ表記に複数の読みがある語（「額」の `がく` / `ひたい` など）では LLM に例文から正しい読みを選ばせ、カードの読み・語釈・例文ルビ・ハイライト範囲を自動で更新します。
- **ネタバレ防止の復習表示**：解答前は読みと例文の振り仮名を隠します。例文中で対象語が仮名表記になっている場合（「弛む」に対して「たるんでる」など）は、表面で該当部分を下線マスクして読みのネタバレを防ぎます。

#### 3. イベントソーシング型 FSRS-7 とオフライン収束

- **スケジュールを直接保存しない設計（`crates/srs/src/lib.rs`）**：同期対象はカード本体と追記専用（append-only）の `ReviewLog` のみ。スケジュールは `(reviewed_at, id)` 順にログをリプレイして決定論的に導出します。
- **競合しないマージ**：`/api/sync` はカードを `updated_at` による Last-Write-Wins、復習ログを `id` による和集合で統合します。差分カーソルにはサーバー単調増加の `seq` を使うため、端末間の時刻ずれに影響されません。
- **端末間で完全に一致するスケジューリング**：Mac はネイティブ、モバイル PWA は同じ Rust クレートから生成した `srs.wasm` を実行します。オフライン復習は IndexedDB の `outbox` にアトミックに記録され、オンライン復帰時に自動送信されます。
- **シンプルなクラウドハブ（`cloud/src/index.js`）**：Cloudflare Worker がローカル Axum と完全互換の同期 API を提供するため、PWA 側は接続先を意識せずに動作します。画像・音声は D1 の `files` テーブル（1 ファイル上限 1.9 MB）へ格納します。

#### 4. 発音フォールバックとキャッシュ

- **単語**：`JapanesePod101` ネイティブ録音（"音声なし" プレースホルダを SHA-256 で除外）→ `Wikimedia Commons / Lingua Libre` → `Azure Neural TTS` → `macOS say (Kyoko)`。
- **例文**：`Azure Neural TTS`（または `macOS say`）。対象となる漢字語には SSML の `<sub alias="読み">表記</sub>` を付与し、難読語でもカードの辞書読みで正確に発声させます。
- **誤録音の除外と先読み**：音声はすべて `audio/` にキャッシュされます。誤ったネイティブ録音は `picyomi-cli audio-reject` でハッシュ単位に永久ブロックして再生成＆クラウド再アップロード可能。モバイル側は当日復習キューの音声と画像を事前取得します。

---

## 開発と CLI

### ビルドとテスト

```bash
# Rust ユニットテスト（活用逆引き、検索順位、FSRS-7 リプレイ、同期マージ、コマ検出、SSML 等）
cargo test --workspace

# モバイル PWA テスト（srs.wasm とネイティブ Rust の計算結果が完全一致することを検証）
cd web && npm install && npm test

# Cloudflare Worker 同期プロトコルテスト
cd cloud && npm install && npm test

# デスクトップアプリのデバッグ起動
cargo run -p picyomi
```

### `picyomi-cli` コマンド一覧

`cargo run -p picyomi-core --bin picyomi-cli -- <サブコマンド>`（または `target/release/picyomi-cli`）で実行します：

| コマンド | 説明 |
|---|---|
| `import-dict [--disabled] <zip>...` | Yomitan 形式の `.zip` 辞書を一括取り込み |
| `dicts [--enable ID] [--disable ID]` | 登録済み辞書の一覧表示・有効/無効の切り替え |
| `lookup <text> [offset]` | 指定文字列・オフセットの検索結果と所要時間をデバッグ |
| `ocr <image>...` | 漫画モデル（`RT-DETR` + `charspot`）で画像を OCR テスト |
| `ocr-screen <image>...` | Apple Vision で横書きスクリーンショットを OCR テスト |
| `panels <image> <out_dir>` | 画像内の各テキスト枠に対する自動コマ切り出し結果を出力 |
| `set-llm <base_url> <model>` | LLM を設定（API キーは環境変数 `LLM_API_KEY` から読み取り） |
| `explain <word> <sentence> [reading]` | 単一単語の解説生成をテスト |
| `fill-explanations` | 解説が未生成のカードを一括補完 |
| `check-readings` | 複数読みのあるカードを例文に基づき LLM で一括再判定 |
| `set-reading <expression> <reading>` | カードの読みを手動修正し、語釈・解説を再取得 |
| `eval-lookup` | 保存済みカード全体で辞書検索の top-1 一致率を評価 |
| `audio <word> <reading> [sentence] [out]` | 発音音声の取得・合成をテスト |
| `audio-reject <word> <reading>` | 誤った録音をブロックリストへ登録し、再生成＆再アップロード予約 |
| `import-anki <collection.anki2> [deck]` | Anki からカードと復習履歴を移行 |
| `cloud-setup <hub_url>` / `cloud-sync [--once]` | クラウドハブ URL の設定 / 手動同期の実行とレポート表示 |
| `serve [port]` | ローカル HTTP API のみ起動（デフォルトポート `7331`） |

---

## データ・プライバシー・ライセンス

### ローカルデータ

- デフォルトの保存先：`~/Library/Application Support/pic_yomi/`（環境変数 `PICYOMI_DATA` で変更可能）。`picyomi.db`（SQLite）、`media/`、`audio/`、`models/` を含みます。
- ローカル API は `127.0.0.1` のみにバインドされ、`/health` とローカル拡張ペアリング以外のすべての `/api/*` にペアリングトークン認証（`Authorization: Bearer …` または `?t=`）を要求します。

### 外部通信について

- **OCR**：完全にローカル処理（ONNX Runtime / Apple Vision）。スクリーンショットが外部送信されることはありません。
- **中国語解説**（設定時のみ）：単語・読み・例文・先頭語釈ヒントのみを指定の LLM エンドポイントへ送信します。
- **発音**：単語のネイティブ録音検索のため JapanesePod101 および Wikimedia Commons へ問い合わせます。Azure TTS 設定時は指定リージョンへ合成テキストを送信します。
- **クラウド同期**（デプロイ時のみ）：カード（語釈スナップショット含む）、復習ログ、コマ画像、音声は**あなた自身の Cloudflare アカウント**に保存されます。辞書本文を含むため、ペアリングリンクは第三者に公開しないでください。

### ライセンスとモデルライセンス

- 本プロジェクトのソースコードは **MIT License** です（[LICENSE](LICENSE)）。
- 初回利用時にダウンロードされる OCR モデルはリポジトリに同梱されず、各モデルのライセンスに従います：
  - テキスト検出：`ogkalu/comic-text-and-bubble-detector` — **Apache-2.0**
  - 文字認識：`muscgab/manga-ocr-charspot-small` — **CC BY-NC-SA 4.0（非商用限定）**

### 謝辞

[charspot / JMangaBench_Read](https://github.com/muscgab) · [ogkalu/comic-text-and-bubble-detector](https://huggingface.co/ogkalu/comic-text-and-bubble-detector) · [fsrs-rs](https://github.com/open-spaced-repetition/fsrs-rs) · [GPUI](https://www.gpui.rs) / [gpui-kit](https://github.com/longbridge/gpui-kit) · [ONNX Runtime / ort](https://ort.pyke.io) · [lindera](https://github.com/lindera/lindera) · Yomitan 辞書フォーマット。
