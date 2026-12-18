# antigravity-zh-cn

面向 **Google Antigravity 2.0 桌面端（Electron）** 的社区开源**多语言 UI 界面汉化框架**与 **Agent 中文工作流插件**（非官方项目）。

项目内置**简体中文（`zh-CN`）**语言包，并采用可扩展的多语言架构：在客户端内直接注入 **“界面语言（Language）”设置项** 与快捷键切换面板，支持即时中英切换，也方便后续添加繁体中文、日语、韩语等更多语言包。

---

## 效果预览

![主界面简体中文效果](./docs/images/overview.png)

| 设置页原生风格「界面语言」卡片 | `Ctrl + Alt + L` 快捷键即时切换 |
| :---: | :---: |
| ![设置页界面语言设置](./docs/images/settings-language.png) | ![快捷键切换界面语言弹窗](./docs/images/quick-switch.png) |

---

## 核心特性

- **客户端内“界面语言”设置项**
  - 自动在 Antigravity 的 **设置 -> 通用（General）** 中注入原生风格的 **显示语言（Language）** 下拉选项，切换后**立即生效、无需重启**。
  - 支持全局快捷键 `Ctrl+Alt+L`（macOS 为 `⌘+⌥+L`）与可选的右下角悬浮切换按钮，随时打开语言选择面板。
- **可扩展多语言包架构（`locales/`）**
  - 通过 `locales/manifest.json` 注册语言包，按模块拆分词库（侧边栏、设置页、对话区、原生菜单、通用按钮），新增语言包无需修改引擎代码。
- **严格 DOM 防误翻隔离引擎（`engine/`）**
  - 严格跳过 `<code>`、`<pre>`、Monaco 编辑器、xterm.js 终端、可编辑输入框、URL、文件路径与命令行参数，只翻译 UI 文案。
  - 使用 `WeakMap` 保留原始英文节点，支持 `简体中文 ↔ English ↔ 其他语言` 无损即时切换。
- **双加载路线（共用同一套引擎与词典）**
  - **路线一：非破坏性启动器（CDP 动态注入，推荐）** — 不修改客户端任何文件，更新省心、无签名校验风险。
  - **路线二：静态补丁（`app.asar` 注入）** — 直接双击官方图标生效、支持覆盖原生顶部菜单栏，内置强制原版备份与一键还原（**注意：官方客户端每次更新后补丁会失效，需重新执行一次 `npm run patch:apply`**）。
- **可选：Agent 中文工作流插件（`agent-plugin/`）**
  - 基于 Antigravity 官方插件规范开发，让 AI 对话、实施计划、任务清单默认使用简体中文，并附带 `zh-commit` 与 `zh-code-review` 技能。

---

## 目录结构

```text
antigravity-zh-cn/
├── locales/                     # 多语言词典体系（易扩展）
│   ├── manifest.json            # 语言包注册表（en / zh-CN / 后续扩展语言）
│   ├── _template/               # 新语言包模板
│   └── zh-CN/                   # 简体中文分模块词库（sidebar / settings / chat / menu / common）
├── engine/                      # 核心运行时引擎（DOM 隔离翻译 + 设置页语言选择器）
│   ├── translator.js
│   ├── language-ui.js
│   └── runtime-entry.js
├── launcher/                    # 路线一：非破坏性 CDP 动态注入启动器
│   ├── launch.mjs
│   ├── start-windows.ps1        # Windows 一键启动 / 创建桌面快捷方式
│   └── start-unix.sh            # macOS / Linux 启动脚本
├── patcher/                     # 路线二：零依赖内置 ASAR 静态补丁（保留 unpacked + 备份/还原）
│   ├── asar-codec.mjs
│   └── patch.mjs
├── agent-plugin/                # 可选：Agent 中文工作流插件（plugin.json + rules + skills）
├── scripts/
│   ├── cli.mjs                  # 一键交互式管理工具（自动检测状态与更新）
│   ├── update.mjs               # GitHub 最新版本检测 & 一键自更新（兼容 Git / 便携包）
│   ├── build-bundle.mjs         # 校验词库并构建 dist/i18n-runtime.js
│   └── install-agent-plugin.mjs # 一键安装/卸载 Agent 中文插件
├── tests/                       # 自动化测试（node --test）
├── Windows-一键汉化工具.bat     # Windows 双击入口
├── macOS-一键汉化工具.command   # macOS 双击入口
├── Linux-一键汉化工具.sh        # Linux 启动入口
├── package.json
├── LICENSE
└── README.md
```

---

## 快速开始

> **环境要求**：Node.js `>= 18`（使用 CDP 启动器推荐 Node.js `22+` 内置 `WebSocket`），**零第三方 npm 依赖，无需 `npm install`**。

### 🌟 最简单的方式：下载便携包，双击一键使用（推荐新手）

无需 Git、无需敲命令：

1. 前往 [Releases 最新版本页面](https://github.com/xxhuid/antigravity-zh-cn/releases/latest) 下载便携包 `antigravity-zh-cn-v*.zip` 并解压（也可直接点击仓库右上角 `Code -> Download ZIP`）。
2. 双击对应系统的入口文件打开中文交互菜单：
   - **Windows**：双击 **`Windows-一键汉化工具.bat`**（若 Antigravity 安装在 `C:\Program Files`，请右键「以管理员身份运行」）
   - **macOS**：双击 **`macOS-一键汉化工具.command`**（首次若提示未验证开发者，请右键 → 打开，或在终端执行 `chmod +x macOS-一键汉化工具.command && ./macOS-一键汉化工具.command`）
   - **Linux**：终端运行 `./Linux-一键汉化工具.sh`
3. 菜单会自动显示 **远程最新版本** 与 **本机 Antigravity 客户端状态**，按数字即可一键完成：
   - **`[1]`** 一键安装 / 恢复静态汉化补丁（若客户端正在运行会自动询问并协助关闭）
   - **`[2]`** 一键还原官方英文原版
   - **`[3]`** 非破坏性 CDP 启动（不改任何客户端文件，推荐 macOS / Linux）
   - **`[4]`** Windows 一键创建桌面「Antigravity (中文版)」快捷方式
   - **`[5]`** 一键安装 / 卸载 Agent 中文工作流插件
   - **`[6]`** 一键检测汉化包更新并自动升级（升级后还会主动提示重打补丁）

> 已通过 Git 克隆的开发者，也可以直接运行 `npm start` 打开同一个交互菜单。

---

### 命令行方式（开发者 / 自动化使用）

先克隆本仓库并构建多语言运行时：

```bash
git clone https://github.com/xxhuid/antigravity-zh-cn.git
cd antigravity-zh-cn
npm run build
```

#### 方式一：非破坏性启动器（不修改客户端文件）

> **使用方式说明**：由于本方式完全不修改 Antigravity 本体文件，**每次启动客户端都需要通过下方命令（或启动器快捷方式）打开**；直接双击官方原图标仍会以英文原版启动。  
> Windows 用户只需执行一次 `-CreateShortcut` 生成桌面快捷方式，以后直接双击桌面上的 **「Antigravity (中文版)」** 即可，无需每次手敲命令。如果你希望始终直接双击官方原图标即生效，请使用下方**方式二（静态补丁）**。

1. 先完全退出正在运行的 Antigravity 桌面端（包括系统托盘）。
2. 启动多语言客户端：

**Windows (PowerShell):**

```powershell
# 每次启动时运行（方式 A：命令行直接启动）
.\launcher\start-windows.ps1

# 或仅执行一次，在桌面创建「Antigravity (中文版)」快捷方式（方式 B：以后直接双击图标）
powershell -ExecutionPolicy Bypass -File .\launcher\start-windows.ps1 -CreateShortcut
```

**macOS / Linux:**

```bash
chmod +x ./launcher/start-unix.sh
# 每次启动时通过此脚本打开（可自行配置终端 alias 或桌面启动器）
./launcher/start-unix.sh
```

> 若未自动检测到安装路径，可通过 `--app "<Antigravity 可执行文件路径>"` 或环境变量 `ANTIGRAVITY_APP_PATH` 手动指定。

#### 方式二：静态补丁（`app.asar` 注入，执行一次后直接点官方原图标生效）

```bash
# 1. 查看检测到的 app.asar 与备份状态
npm run patch:status

# 2. 预演补丁计划（不修改任何文件）
npm run patch:dry-run

# 3. 应用静态补丁（首次运行会自动备份为 app.asar.zh-cn.bak）
npm run patch:apply

# 4. 如需一键还原官方原版
npm run patch:restore
```

> **重要提示（更新后补丁会失效）**：
> - **Antigravity 官方客户端每次更新（包括自动更新与手动覆盖安装）都会覆盖 `app.asar`，导致静态补丁失效、界面恢复为英文原版。**
> - 更新完成后，退出 Antigravity 并重新运行一次 `npm run patch:apply` 即可恢复汉化（脚本会自动识别新版本号并刷新原版备份，**不会**拿旧版备份覆盖新版客户端）。
> - 如果不希望每次客户端更新后都重打补丁，推荐改用**方式一（CDP 启动器）**，或在客户端设置中关闭「自动检查更新」。
>
> **其他说明**：
> - 内置纯 Node.js ASAR 编解码器，**零外部依赖**（无需安装或联网下载 `@electron/asar`），且原样保留所有 `app.asar.unpacked` 原生模块条目。
> - 若客户端启用了 ASAR 完整性校验或 macOS 签名校验导致无法启动，请运行 `npm run patch:restore` 还原并改用**方式一（CDP 启动器）**。

### 检测更新与自动升级

本工具同时支持 **汉化包自身版本检测** 与 **Antigravity 官方客户端升级检测**：

- **图形菜单方式**：双击一键汉化工具（或运行 `npm start`），顶部状态栏会自动检测 GitHub 最新版本，以及本机 Antigravity 是否刚经历官方升级导致补丁失效；按 **`[6]`** 即可一键自动更新（Git 仓库自动 `git pull --ff-only`，便携 ZIP 版自动下载最新 Release 覆盖更新并重建词库）。
- **命令行方式**：
  ```bash
  # 仅检查汉化包是否有新版本 + 检查本机客户端补丁状态
  npm run check-update

  # 自动更新本地汉化包并重建词库（兼容 Git 克隆与便携 ZIP 版）
  npm run update

  # 若使用静态补丁模式，更新完词库（或官方客户端升级后）重打一次补丁即可
  npm run patch:apply
  ```

---

## 平台与版本兼容性

### 平台支持状态

| 平台 | 当前状态 | 推荐方式与说明 |
| :--- | :--- | :--- |
| **Windows** | 已实机验证 | **静态补丁**与 **CDP 启动器**均可用；若 Antigravity 安装在 `C:\Program Files`，执行静态补丁时请使用管理员 PowerShell |
| **macOS** | 方式一（CDP）已实机验证 | **强烈推荐使用方式一（`./launcher/start-unix.sh`）**；方式二（静态补丁）修改 `app.asar` 并做临时重签（`codesign --force --deep --sign -`）会破坏官方签名，在 Apple Silicon 上可能导致官方自动更新安装时签名校验失败（仅还原 `app.asar` 无法恢复整包签名，需重装官方 DMG） |
| **Linux** | 代码已适配，待社区实测 | 支持自动探测 `/opt/`、`/usr/lib/` 及 `~/Applications/Portable`、`~/Applications`、同级目录的便携解压包（`Antigravity-x64` / `Antigravity-arm64`）；只读挂载的 **AppImage** 请直接使用方式一（`./launcher/start-unix.sh --app <AppImage路径>`） |

### Antigravity 版本对应关系

本项目采用独立语义化版本号（SemVer），不与 Antigravity 官方版本号强绑定；每个发布版本均标注已实测适配的客户端版本（详见 [CHANGELOG.md](./CHANGELOG.md)）：

| 本项目版本 | 已实测 Antigravity 版本 | 兼容范围与说明 |
| :--- | :--- | :--- |
| **`v0.3.12`** | `2.41.3`（Windows） | 5079 条 UI 词条 + 42 条作用域词条 + 1166 条动态正则 + 70 条原生菜单/托盘词条；全面适配 `2.41.3`（基于官方 6,957 词条清单全量审计补齐，覆盖官方尚未译出的表格展开、悬浮聊天输入框、上下文窗口指示器、跨应用配置迁移向导、Google Drive 大文件上传指引、企业 MCP 策略校验、页面元素选取器、最终结果截图查看器及 113 条 ICU 复数模板），兼容官方 `enable-i18n` 灰度设置页锚点，并新增 19 处严格 DOM 防误翻保护 |
| **`v0.3.11`** | `2.40.1`（Windows） | 3806 条 UI 词条 + 42 条作用域词条 + 422 条动态正则 + 70 条原生菜单/托盘词条；适配 `2.40.1` 并深度补全 PDF 查看器评论/加载/智能文本选择提示、站点访问说明、录音删除汇总、自动化任务 Toast/凭据/托管提示、Git 冲突与 Worktree 状态、支线提问/实时语音/排队消息/项目邀请及桌面操作作用域词条，并新增 PDF 文本层、CSV 数据区、评论正文与网页弹窗等 20 处 DOM 防误翻保护 |
| **`v0.3.10`** | `2.40.0`（Windows） | 3718 条 UI 词条 + 40 条作用域词条 + 372 条动态正则 + 70 条原生菜单/托盘词条；全面适配 `2.40.0`（Git 提交/暂存/修订/推送操作栏、侧边栏多标签页右键菜单与实时浏览器 Live Browser、插件主题一键应用与安装前安全审查弹窗、对话分支 Fork、PDF 查看器工具栏与批注、命令面板与快捷键说明、配额/登录/语音听写提示、Swarm Hive 蜂巢视图与桌面托盘动态状态后缀翻译），并新增文件名/媒体标题/支线提问标题/仓库名 DOM 防误翻保护 |
| **`v0.3.9`** | `2.39.0`（Windows） | 3058 条 UI 词条 + 36 条作用域词条 + 299 条动态正则 + 66 条原生菜单/托盘词条；全面适配 `2.39.0`（引导式模型选择、Agent 表情动效、快捷键录制器、收件箱模式与对话推迟 Snooze、团队 Agent、支线提问、连接器、费用摘要、GitHub 细粒度策略、MCP OAuth/账号管理、Hooks、自动化 CEL 触发器、远程控制、Swarm 蜂巢视图与 `Stop all desktop agents` 托盘菜单），并新增下载文件名 DOM 防误翻保护 |
| **`v0.3.8`** | `2.38.0`（Windows） | 1793 条 UI 词条 + 31 条作用域词条 + 245 条动态正则；深度补全 `2.38.0` 遗漏词条（环境页网络密钥与环境变量、Chrome Cookie 导入与下载抽屉、已批准站点、配额重置对话提示与 `Extra`/`Max` 档位、API Keys、桌面操作身份验证、工作区受限模式、语音通话、自动化任务向导、Swarm 筛选与 `Connection info…` 菜单），并彻底修复设置侧边栏/项目设置大标题/危险区中项目名 `Default` 误翻 |
| **`v0.3.7`** | `2.38.0`（Windows） | 1424 条 UI 词条 + 29 条作用域词条 + 178 条动态正则；适配 `2.38.0`（节日装饰 `Hide snow`、配额重置次数 `Banked Resets`、桌面操作权限/审批与托盘菜单、Chrome Cookie 导入与浏览数据/下载管理、隐藏姓名邮箱、`API Keys`、语音设置与工作区信任），修复项目名（如 `Default`）及分支名误翻，并为悬浮切换按钮新增即时贴边提示条 |
| **`v0.3.6`** | `2.37.0`（Windows） | 1238 条 UI 词条 + 22 条作用域词条 + 151 条动态正则；适配 `2.37.0` 模型选择器套餐分组与 `View Usage` 合并重置倒计时、修复系统 Markdown Toast（如归档对话弹窗）漏翻、悬浮切换按钮支持拖拽与位置记忆，并补全设置搜索框、模型积分展开行、删除项目危险区、终端位置/沙箱及权限子页词条 |
| **`v0.3.5`** | `2.36.0`（Windows） | 908 条 UI 词条 + 22 条作用域词条 + 103 条动态正则；补全企业版「模型与用量」配额/组织管理提示与文档链接、浏览器子代理管理员禁用提示，以及未归属项目对话列表 `Inherit Global` / 本地权限规则与自定义配置空状态词条 |
| **`v0.3.4`** | `2.36.0`（Windows） | 875 条 UI 词条 + 22 条作用域词条 + 101 条动态正则；补全全局权限 `Security preset` / 文件夹外文件访问策略 / 终端命令自动执行（兼容团队版）、未归属项目对话列表与自定义配置 Token 明细 / 来源标签，以及项目文件夹设置页词条 |
| **`v0.3.3`** | `2.36.0`（Windows） | 825 条 UI 词条 + 22 条作用域词条 + 98 条动态正则；新增 Swarm 多代理协作面板与 `plugin://` 子框架汉化及语言同步、补全配额用尽提示框与用量页 0% 提示词条，修复 Windows 菜单 `[4]` 桌面快捷方式显示 PowerShell 图标的问题 |
| **`v0.3.2`** | `2.35.2`（Windows） | 655 条 UI 词条 + 52 条动态正则；新增跨平台双击一键汉化工具、GitHub 最新版本检测 & 一键自更新、客户端升级失效检测、Release 自动打包便携 ZIP、归档对话弹窗汉化与 README 效果预览截图 |
| **`v0.3.1`** | `2.35.2`（Windows） | 644 条 UI 词条 + 52 条动态正则；补全 WSL 已连接状态 /「本地 Windows 环境（在本地重新打开）」与「提交反馈」表单全套词条（含动态邮箱与法律帮助链接），完善 `2.35.2` 适配与静态补丁更新失效说明 |
| **`v0.3.0`** | `2.35.1` / `2.35.2`（Windows / macOS） | 593 条 UI 词条 + 51 条动态正则；重构核心引擎（用户内容/混合容器隔离、纯 WeakMap 防泄漏、rAF 分帧防掉帧、作用域词典与快捷键保留）、修复聊天区误插设置卡片、强化 Linux 便携探测与 CDP 目标过滤（兼容 `2.35.2`，WSL 与提交反馈补齐词条见 `v0.3.1`） |
| **`v0.2.2`** | `2.35.1`（Windows / macOS） | 546 条 UI 词条 + 42 条动态正则，补全「账号」页、Plus/Starter 套餐说明与长句正则，确认 macOS CDP 实机可用 |
| **`v0.2.1`** | `2.35.1`（Windows） | 531 条 UI 词条 + 41 条动态正则，补全权限/模型/用量/上下文菜单，修复 `New` 徽标语境与多词大小写匹配 |
| **`v0.2.0`** | `2.35.1`（Windows） | 492 条 UI 词条 + 33 条动态正则，通常兼容 `2.35.x+` 小版本更新 |

- **跨版本兼容性**：本框架基于 DOM 运行时词典匹配与无侵入注入，不依赖客户端压缩代码的变量名或行号，通常天然兼容同大版本下的后续小版本更新（例如 `2.35.1` → `2.35.2` 无需改动引擎，仅偶发新增或未覆盖的英文文案需要补充词库）。
- **官方客户端更新后**：静态补丁会随官方更新重写 `app.asar` 而失效（界面恢复英文），退出客户端后重新运行一次 `npm run patch:apply` 即可恢复；脚本会自动比对 `app.asar` 内置版本号（如从 `2.35.1` 升级到 `2.35.2`）与补丁标记，自动刷新原版备份并安全无损重新注入。
- **查看当前客户端版本与补丁状态**：随时运行 `npm run patch:status` 即可查看本机检测到的 Antigravity 版本号、原版备份是否存在以及当前是否已打补丁；若新版本出现少量未翻译界面，可参考下方调试提示收集词条并提交 PR / Issue。

### 可选：同时安装 Agent 中文工作流插件

让 AI 助手的回复、实施计划（Implementation Plan）、任务清单、Code Review 和 Git Commit 也默认使用简体中文：

```bash
# 全局安装到 ~/.gemini/config/plugins/antigravity-zh-cn
npm run install:agent-plugin

# 如需卸载
node scripts/install-agent-plugin.mjs --uninstall
```

安装后在 Antigravity 左侧栏进入 **Skills & Customizations**（技能与自定义）即可随时开启或关闭。

---

## 切换界面语言

安装并启动后，可通过以下任意方式切换语言（立即生效，无需重启）：

1. 进入 Antigravity 的 **设置（Settings）-> 通用（General）**，在顶部 **界面语言** 卡片中切换显示语言（也可在此随时开关右下角悬浮按钮）。
2. 按快捷键 **`Ctrl + Alt + L`**（macOS 为 **`⌘ + ⌥ + L`**）呼出语言选择弹窗（即使隐藏了右下角悬浮按钮，依然可随时用快捷键唤出并重新开启）。
3. 点击窗口右下角悬浮语言徽标（可在弹窗或设置页中随时关闭/恢复显示）。

> **词条贡献者调试提示**：如需扫描当前页面尚未翻译的英文词条，可在开发者工具（DevTools）控制台运行 `window.__ANTIGRAVITY_I18N__.setDebugMode(true)`，随后在语言弹窗中会出现「复制当前页未翻译词条 (JSON)」按钮；或直接运行 `copy(window.__ANTIGRAVITY_I18N__.collectUntranslated())`。

---

## 添加新的语言包

欢迎通过 PR 贡献繁体中文（`zh-TW`）、日语（`ja`）、韩语（`ko`）等更多语言包！只需 3 步：

1. 复制 `locales/_template/` 为新目录，例如 `locales/zh-TW/`，并在其中编写 `index.json` 与对应模块词库（参考 `locales/zh-CN/`）。
2. 在 [locales/manifest.json](./locales/manifest.json) 的 `locales` 数组中注册新语言：
   ```json
   {
     "code": "zh-TW",
     "name": "Traditional Chinese",
     "nativeName": "繁體中文",
     "direction": "ltr",
     "entry": "zh-TW/index.json"
   }
   ```
3. 运行校验、构建与测试：
   ```bash
   npm run validate:locales
   npm run build
   npm test
   ```

构建完成后，客户端内的“界面语言”下拉菜单与快捷键切换弹窗会自动列出你新增的语言。

---

## 免责声明与 License

- 本项目为社区驱动的开源本地化项目，与 Google 无任何官方隶属关系。
- 本项目采用 [MIT License](./LICENSE) 开源。
