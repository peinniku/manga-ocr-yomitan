# pic_yomi

[English](README.md) | [日本語](README.ja.md) | 简体中文

**在 macOS 任意 App 和浏览器里指哪查哪的日语查词与背词工具，支持纯文字与图片。**  
划词 / 识图查词 → 日日词典 + 中文语境解释 + 发音 → 一键制卡（自动裁出漫画分镜）→ FSRS-7 记忆曲线复习 → 手机 PWA 离线同步。全部本地运行、单机自包含，核心数据完全掌握在自己手里。

[功能一览](#功能一览) · [快速上手](#快速上手) · [浏览器扩展](#浏览器扩展) · [手机离线复习与同步](#手机离线复习与同步) · [架构与实现细节](#架构与实现细节) · [开发与 CLI](#开发与-cli) · [数据、隐私与许可](#数据隐私与许可)

<p align="center">
  <img src="docs/assets/lookup-demo.gif" alt="pic_yomi 按住 Shift 悬停查词、中文语境解释与一键加入词单演示" width="840" />
</p>

---

## 功能一览

- **全局屏幕查词（任意 App）**：**按住 `Shift` 移动鼠标**即可实时查词并高亮命中词区；也可按 **`⌥⌘J`** 截取光标周围文字并打开可交互查词窗。横排文字用 macOS 原生 Vision，漫画竖排文字用本地 ONNX 模型。
- **浏览器扩展（Chrome / Zen / Firefox）**：网页文本按住 `Shift` 直接划词；网页图片按住 `Shift` 悬停先 OCR 再逐字查词，自动适配 X 原图与 Pixiv 防盗链。
- **自带词典引擎与中文辅助**：直接导入 Yomitan 格式 `.zip` 词典与频率库；制卡时自动抓取例句与漫画分镜图，并由你配置的 LLM 异步补齐中文释义、例句翻译以及多音字读音判断。
- **单词与整句发音**：单词优先播放真人录音（JapanesePod101 → Wikimedia Lingua Libre），缺失录音或整句朗读使用 Azure 神经语音（未配置时回退到 macOS Kyoko），全部本地缓存。
- **无痛复习与手机离线同步**：采用官方 **FSRS-7** 算法，默认只需判断「忘了 / 记得」（也可在设置中开启「重来 / 困难 / 良好 / 简单」四键模式）；手机通过 PWA 离线复习、联网自动同步，排程在手机端用同一份 Rust 编译的 WebAssembly 执行。

<p align="center">
  <img src="docs/assets/desktop-review.gif" alt="pic_yomi macOS 桌面端复习界面（Rust + GPUI）" width="820" />
</p>

---

## 快速上手

### 环境要求

- **系统**：macOS 13+（Apple Silicon）
- **工具链**：[Rust](https://rustup.rs)、Node.js、Xcode Command Line Tools（无需完整 Xcode）

### 1. 构建并安装桌面端

```bash
git clone https://github.com/peinniku/manga-ocr-yomitan.git pic_yomi
cd pic_yomi

# 手机 PWA 依赖将 FSRS 编译为 WebAssembly，首次构建需安装该 target
rustup target add wasm32-unknown-unknown

# （推荐，只需执行一次）创建本机代码签名证书，避免每次重新打包后反复重授「屏幕录制」权限
scripts/make-signing-cert.sh

# 构建 release 版桌面程序与前端资源，并安装到 /Applications/pic_yomi.app
scripts/bundle-macos.sh --install
```

### 2. 首次启动配置

打开 `/Applications/pic_yomi.app`，在左侧进入 **「设置」**：

| 配置项 | 是否必须 | 说明 |
|---|---|---|
| **词典** | **必须** | 点击「导入词典…」，选择你的 Yomitan 格式词典 `.zip`（如新明解、大辞林、Jitendex、JPDB 频率等）。词典仅存于本机数据库，不随仓库分发。 |
| **OCR 模型** | **看漫画需要** | 点击「下载模型」（约 55 MB，带 SHA-256 校验），用于识别漫画竖排与气泡文字。横排网页/UI 文字使用系统自带 Vision，无需下载。 |
| **中文解释** | 可选 | 填入任意 OpenAI 兼容接口（如 DeepSeek、通义、Kimi、OpenAI、本地 Ollama）或 Gemini 原生接口（如 `https://generativelanguage.googleapis.com/v1beta`）的地址、模型和 API Key，点「测试」验证。 |
| **发音** | 可选 | 填入 Azure Speech 的 Key 和区域（如 `japaneast`），可试听并切换 8 种日语神经语音；留空则自动使用真人录音 + macOS 自带 Kyoko。 |

### 3. 日常使用

- **任意 App 屏幕查词**：按住 `Shift` 将鼠标移到日语上，弹窗随光标切换，点空白处关闭；或按 `⌥⌘J` 打开固定查词窗。首次使用会请求「屏幕录制」权限（*系统设置 → 隐私与安全性 → 屏幕录制*），截图仅在本地处理。
- **复习快捷键**：`Space` / `Enter` 显示答案（翻面后再按为「记得」），`1` 忘了（四键模式下 `1`–`4` 对应重来/困难/良好/简单），`R` 重听发音。

---

## 浏览器扩展

桌面程序运行时默认在 `127.0.0.1:7331` 提供本地 API，浏览器扩展与其通信完成查词、OCR 和制卡。默认设置下，桌面端的 `Shift` 屏幕扫描会自动避开常见浏览器，把网页查词交给更精准的扩展处理。

先构建扩展产物：

```bash
node extension/build.mjs
```

按浏览器选择加载方式：

- **Chrome / Chromium**：打开 `chrome://extensions` → 开启「开发者模式」→「加载已解压的扩展程序」→ 选择 `extension/dist/chrome`。
- **Zen**：Zen 允许关闭扩展签名校验，可直接安装本地 `.xpi` 且重启后保留。首次在 `about:config` 将 `xpinstall.signatures.required` 设为 `false`，之后直接运行 `node extension/build.mjs --zen`（或在 `about:addons` → 右上角齿轮 →「从文件安装附加组件」选择 `extension/dist/picyomi-firefox.xpi`）即可一键安装或热更新。
- **Firefox**：正式版要求扩展经过 Mozilla 签名：
  - 临时试用：`about:debugging` →「此 Firefox」→「临时载入附加组件」→ 选择 `extension/dist/firefox/manifest.json`（关闭浏览器后失效）。
  - 永久安装：使用自己的 AMO 账号免费自签名（unlisted）：`npx web-ext sign --channel=unlisted --source-dir extension/dist/firefox --api-key=… --api-secret=…`。

**用法**：鼠标停在网页图片上按住 `Shift` 触发识别；识别完成后（或在任意网页文字上）按住 `Shift` 划过日语即可查词并点击「＋ 加入词单」。

---

## 手机离线复习与同步

手机端是纯网页 PWA，打开后可「添加到主屏幕」作为独立 App 离线复习。提供两种同步方案：

<p align="center">
  <img src="docs/assets/mobile-pwa.png" alt="pic_yomi 手机 PWA 卡片正面与翻面答案（FSRS-7 排程）" width="680" />
</p>

### 方案 A：Cloudflare 云端同步（推荐）

利用你自己账号下的 Cloudflare 免费额度部署同步中枢，**Mac 关机也能随时同步**，无需开通 R2 或绑定信用卡。

1. 在 `cloud/` 目录登录一次 Cloudflare：
   ```bash
   cd cloud && npm install && npx wrangler login
   ```
2. 回到仓库根目录一键部署：
   ```bash
   scripts/deploy-cloud.sh
   ```
   脚本会自动构建 PWA、创建 D1 数据库并建表、部署 Worker（`https://picyomi.<你的子域名>.workers.dev`），并生成配对令牌写入本机数据库与 Worker Secret（全程不打印、不进 Git）。
3. Mac 桌面端会在后台自动同步（每 30 秒，本地有改动时立即触发，并分批上传手机所需的分镜图与发音音频）。
4. 在桌面端打开 **「设置 → 手机同步」**，用 iPhone 相机扫描二维码，在 Safari 打开后点「分享 → 添加到主屏幕」。

### 方案 B：Tailscale 私有直连（零第三方）

如果希望数据完全只留在自己的设备之间：

1. Mac 和手机都登录 [Tailscale](https://tailscale.com)，并在 Tailscale 后台开启 MagicDNS 与 HTTPS Certificates。
2. 在 Mac 终端运行一次（仅在你的 tailnet 内可见，不暴露公网）：
   ```bash
   tailscale serve --bg 7331
   ```
3. 在桌面端打开 **「设置 → 手机同步」** 扫描二维码配对。

### 从 Anki 迁移现有生词本

支持导入含 `Expression` / `Reading` 字段的 Anki 笔记（Yomitan 制卡格式），同时迁移复习历史交给 FSRS 接续排程。支持在 Anki 运行时直接导入（只读复制，不修改原库），且幂等可重复运行：

```bash
# 最后一个参数为牌组名，省略则导入全部牌组
cargo run -p picyomi-core --bin picyomi-cli -- import-anki \
  ~/Library/Application\ Support/Anki2/<账户名>/collection.anki2 Yomitan
```

导入时优先用本机词典重新生成释义，词典查不到时保留 Anki 原文。

---

## 架构与实现细节

### 系统拓扑

<p align="center">
  <img src="docs/assets/architecture.svg" alt="pic_yomi System Architecture" width="960" />
</p>

### 仓库结构

| 目录 | 职责 |
|---|---|
| `crates/app` | macOS 桌面客户端（GPUI / `gpui-kit`），含主界面、Shift 屏幕扫描器与透明高亮浮窗 |
| `crates/core` | 核心库与 `picyomi-cli`：SQLite 存储、词典导入与查词、双路 OCR、分镜裁剪、LLM、发音、云端同步、Axum 本地服务 |
| `crates/srs` | FSRS-7 排程器；同时编译为原生 `rlib` 和 `wasm32`（`web/public/srs.wasm`）供桌面与手机共用 |
| `extension` | Chrome / Firefox / Zen 浏览器扩展（Shadow DOM 查词弹窗、图片逐字透明覆盖层） |
| `web` | 手机离线复习 PWA（Preact + IndexedDB + Service Worker + WASM FSRS） |
| `cloud` | Cloudflare Worker + D1 同步中枢（复用与桌面端一致的 `/api/sync` 协议） |
| `scripts` | macOS 打包签名脚本与 Cloudflare 一键部署脚本 |

### 核心设计说明

#### 1. 双路 OCR 与自动分镜裁剪

在 [JMangaBench_Read](https://github.com/muscgab/JMangaBench_Read)（2026-10，7,789 个漫画文字框）随机抽取的 150 个样本上，于 M4 实测对比：

| 识别方案 | 字符错误率 (CER) | 整句完全匹配 | 速度 |
|---|---|---|---|
| **charspot-small（本项目采用）** | **1.49%** | **92.7%** | **19 ms / 框**（ONNX CPU） |
| manga-ocr（参考基准） | 6.14% | 73.3% | 244 ms / 框（GPU） |

- **逐字定位**：检测阶段用 `RT-DETR`（`ogkalu/comic-text-and-bubble-detector`）找出气泡与文字框，识别阶段由 `charspot-small` 直接给出**每个字符的坐标与阅读顺序**，整页约 0.3 秒。光标指向哪个字，就精确从该字符偏移开始查词。
- **屏幕查词双引擎并行**：触发屏幕查词时并行运行 Apple Vision 与漫画 OCR。竖排文字命中优先取 charspot，横排界面/网页文字优先取 Vision，并将 Vision 拆出的行归并回段落以保留完整上下文。
- **只截一次图**：按住 `Shift` 扫描时仅在触发瞬间截屏识别一次，之后滑动鼠标纯在内存中做坐标 hit-test，所以浮窗和高亮非常跟手。
- **漫画分镜裁剪（`crates/core/src/panel.rs`）**：制卡配图不是简单裁气泡，而是从气泡四边向外扫描细长的漫画分镜黑框线，自动裁出整个分镜（コマ）作为上下文记忆图。

#### 2. 查词、注音与多音字消歧

- **光标容错查词（`crates/core/src/lookup.rs`）**：光标停在词中间（如指在「勉強」的「強」或「腹が立った」的「立」）时，会结合 `lindera`（内嵌 IPADIC）的分词边界和连续汉字向前探索起点，再通过规则词形还原 + 分词原形回退匹配词典，按「词边界贴合 → 匹配长度 → 词典优先级 → 变形步数 → 词频」排序，并自动合并同词典同词条的汉字/释义项、识别日本人名（姓 + 名）。
- **多音字与读音闭环**：制卡后后台异步请求中文解释（[`crates/core/src/service.rs`](crates/core/src/service.rs) 定时补齐缺失卡片）。若某汉字写法在词典中有多个读音（如「額」的 `がく` / `ひたい`），会要求 LLM 根据当前例句选择读音，并自动将卡片切换为该读音及对应释义，同时同步更新例句注音与词高亮范围。
- **防剧透复习**：卡片翻面前隐藏读音与例句振假名；如果例句中目标词是以假名形式出现的（例如原词「弛む」，例句写成「たるんでる」），正面会自动将例句中的该词替换为下划线，避免直接泄露读音。

#### 3. 事件溯源式 FSRS-7 与离线多端收敛

- **不以排程状态为真相源（`crates/srs/src/lib.rs`）**：卡片只同步卡片内容和追加式（append-only）的 `ReviewLog`。每次读取或同步后，按 `(reviewed_at, id)` 确定性重放日志得出 FSRS-7 状态。
- **无冲突合并**：同步协议（`/api/sync`）对卡片采用 LWW（比较 `updated_at`），对复习日志按 `id` 做集合并集，并使用服务端单调递增的 `seq` 作为增量游标，不受设备时钟偏差影响。
- **零差异排程**：Mac 端原生调用 `crates/srs`，手机 PWA 将同一个 crate 编译为 `srs.wasm` 在本地计算队列和间隔预览，离线复习先写入 IndexedDB `outbox`，联网后自动推送合并。
- **轻量云端 Hub（`cloud/src/index.js`）**：Cloudflare Worker 与本地 Axum 实现完全一致的同步接口，因此手机 PWA 无需区分后端是云端还是 Tailscale 直连；图片与音频直接存入 D1 的 `files` 表（单文件上限 1.9 MB），部署零额外依赖。

#### 4. 发音回退链与缓存

- **单词**：`JapanesePod101` 真人录音（按内容哈希识别并跳过其"无音频"占位文件）→ `Wikimedia Commons / Lingua Libre` → `Azure Neural TTS` → `macOS say (Kyoko)`。
- **整句**：直接使用 `Azure Neural TTS`（或 `macOS say`）。对目标汉字词注入 SSML `<sub alias="读音">写法</sub>`，强制按卡片读音朗读，避免生僻词被 TTS 误读。
- **纠错与缓存**：所有音频落盘缓存在 `audio/`；如果某个真人录音读错了，可通过 CLI `audio-reject` 按 SHA-256 永久拉黑并重新生成，同时触发云端重传；手机端会预下载当日复习队列的发音与配图以支持离线听读。

---

## 开发与 CLI

### 运行与测试

```bash
# Rust 单元测试（词形还原、查词排序、FSRS-7 重放、同步合并、分镜检测、SSML 等）
cargo test --workspace

# 手机端测试（验证 srs.wasm 与 Rust 原生排程输出逐字段一致、释义排版）
cd web && npm install && npm test

# 云端 Worker 同步协议测试
cd cloud && npm install && npm test

# 启动调试版桌面程序
cargo run -p picyomi
```

### `picyomi-cli` 常用命令

通过 `cargo run -p picyomi-core --bin picyomi-cli -- <子命令>` 调用（或在构建后直接运行 `target/release/picyomi-cli`）：

| 命令 | 说明 |
|---|---|
| `import-dict [--disabled] <zip>...` | 批量导入 Yomitan 词典包 |
| `dicts [--enable ID] [--disable ID]` | 查看/启停已导入词典 |
| `lookup <text> [offset]` | 调试指定文本与光标偏移的查词结果与耗时 |
| `ocr <image>...` | 用漫画模型（RT-DETR + charspot）测试识别图片 |
| `ocr-screen <image>...` | 用 Apple Vision 测试识别横排截图 |
| `panels <image> <out_dir>` | 导出图中每个文字框对应的自动分镜裁剪结果 |
| `set-llm <base_url> <model>` | 配置 LLM（API Key 从环境变量 `LLM_API_KEY` 读取，不落入命令历史） |
| `explain <word> <sentence> [reading]` | 测试单条中文解释 |
| `fill-explanations` | 为所有尚无中文解释的卡片批量补齐 |
| `check-readings` | 让 LLM 按例句批量复检多音字卡片的读音 |
| `set-reading <expression> <reading>` | 手动修正某张卡片的读音并重拉释义与中文解释 |
| `eval-lookup` | 用现有词单反向评估查词 top-1 命中率 |
| `audio <word> <reading> [sentence] [out]` | 测试拉取/合成发音 |
| `audio-reject <word> <reading>` | 拉黑错误录音并重新生成、标记云端重传 |
| `import-anki <collection.anki2> [deck]` | 从 Anki 迁移词卡与复习记录 |
| `cloud-setup <hub_url>` / `cloud-sync [--once]` | 绑定云端 Hub / 手动执行同步并打印统计 |
| `serve [port]` | 仅启动本地 HTTP API（默认端口 `7331`） |

---

## 数据、隐私与许可

### 本地数据

- 默认数据目录：`~/Library/Application Support/pic_yomi/`（可通过环境变量 `PICYOMI_DATA` 指定），内含 `picyomi.db`（SQLite）、`media/`、`audio/`、`models/`。
- 本地 API 仅绑定 `127.0.0.1`，除 `/health` 与本机扩展配对外，所有接口均要求配对令牌（`Bearer` 头或媒体 URL `?t=`）。

### 对外网络请求说明

- **OCR**：完全在本地执行（ONNX Runtime / Apple Vision），截图不上传任何第三方。
- **中文解释**（仅配置后生效）：仅向你配置的 LLM 接口发送「单词、读音、所在句子、首条词典提示」。
- **发音**：单词会向 JapanesePod101 和 Wikimedia Commons 查询真人录音；配置 Azure 后会向你指定的 Azure 区域发送文本合成语音。
- **云端同步**（仅部署后生效）：卡片（含词典释义快照）、复习记录、分镜截图和音频存储在**你自己的 Cloudflare 账号**中。由于卡片含词典原文，请勿将你的配对链接公开。

### 许可证与模型许可

- 本项目源码采用 **MIT License**，详见 [LICENSE](LICENSE)。
- 首次使用时按需下载的 OCR 模型不随仓库分发，各自遵循原许可：
  - 文字检测：`ogkalu/comic-text-and-bubble-detector` — **Apache-2.0**
  - 逐字识别：`muscgab/manga-ocr-charspot-small` — **CC BY-NC-SA 4.0（仅限非商业使用）**

### 致谢

[charspot / JMangaBench_Read](https://github.com/muscgab) · [ogkalu/comic-text-and-bubble-detector](https://huggingface.co/ogkalu/comic-text-and-bubble-detector) · [fsrs-rs](https://github.com/open-spaced-repetition/fsrs-rs) · [GPUI](https://www.gpui.rs) / [gpui-kit](https://github.com/longbridge/gpui-kit) · [ONNX Runtime / ort](https://ort.pyke.io) · [lindera](https://github.com/lindera/lindera) · Yomitan 词典格式。
