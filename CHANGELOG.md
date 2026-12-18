# 更新日志 (Changelog)

本项目版本号采用独立语义化版本（SemVer），不与 Antigravity 官方版本号强绑定；每个版本均标注已实测适配的 Antigravity 客户端版本。

## [0.3.12] - 2026-12-17

> **已实测适配客户端**：`Google Antigravity 2.41.3`（Windows 11 实机验证，兼容 `2.35.x ~ 2.41.x+` 及团队/企业版设置页）

### 新增与优化

- **全面适配 Antigravity `2.41.3`（基于全量前端 `i18n/en.json` 6,957 词条审计 + Electron 原生菜单/托盘 + Swarm Sidecar 扫描）**：
  - 词库大幅扩展至 **5079 条 UI 词条 + 42 条作用域词条 + 1166 条动态正则 + 70 条原生菜单/托盘词条**（较 `v0.3.11` 净增 **+1273 条 UI 词条**与 **+744 条动态正则**，静态 UI 覆盖率达 **96.3%**，去除非文本/技术缩写后真实覆盖率超 **99%**）；
  - **补全官方尚未翻译的 `2.41.3` 新功能与全部 107+6 条 ICU 复数模板**：完整汉化表格展开查看器（`Expand table` / `Expanded table`）、侧边面板最大化时的悬浮聊天输入框（`Floating chat input`）、上下文窗口占用指示器（`Context window indicator`）、从 Claude Code / OpenAI Codex / Cursor 导入配置的迁移向导（`Migrate your stuff?`）、Google Drive 大文件上传指引（`Use Google Drive for large uploads`）、组织策略/自定义 MCP 服务器 URL 校验、浏览器页面元素选取器（`Add a page element to chat`）、桌面 Agent 最终结果截图查看器、团队 Agent 邀请与分屏退出，并将官方 `i18n/zh-CN.json` 尚未译出的 113 条 ICU 复数模板转为精准锚定正则，同时全量统一术语风格（保持 `Agent` 等开发者惯用术语一致）；
  - **兼容官方灰度多语言开关（`enable-i18n`）设置页锚点**：在 `engine/language-ui.js` 中同步兼容 `2.41.3` 官方内置中文的「常规」设置页副标题（`配置智能体执行、排队消息传递和权限。`），无论账号是否命中官方多语言灰度，客户端内「界面语言」卡片均可稳定挂载；
  - **新增 19 处严格 DOM 防误翻保护边界**：在 `engine/translator.js` 中保护团队协调器悬浮卡片标题/描述、代码 LSP 悬浮文档（`lsp-hover-body`）、通用悬浮卡片标题/副标题/描述、动态详情计划正文（`feed-details-plan-content`）、jj Worktree 选择器、网址安全主机名与地址栏 URL、浏览器下载目录路径、用户消息文档附件芯片、凭据主机名标签、AI 提问标题与选项、思考过程折叠内容以及语音音色名称，防止误翻用户数据、域名与代码文档。

## [0.3.11] - 2026-12-14

> **已实测适配客户端**：`Google Antigravity 2.40.1`（Windows 11 实机验证，兼容 `2.35.x ~ 2.40.x+` 及团队/企业版设置页）

### 新增与优化

- **全面验证并适配 Antigravity `2.40.1`（全量前端静态包 + Electron 原生菜单/托盘 + Swarm Sidecar 扫描）**：
  - 词库扩展至 **3806 条 UI 词条 + 42 条作用域词条 + 422 条动态正则 + 70 条原生菜单/托盘词条**；
  - **PDF 查看器完整汉化**：补全 PDF 加载提示（`Loading page N...` / `Initializing...` / `Page N failed to load` / `Go to page N`）、右侧评论面板（`Comments (N)`、`+ Add`、`Post` / `Posting...`、`No comments yet` 及选中文本评论引导）、智能暂停文本选择提示条（`Text selection is paused...` / `Dismiss text selection notice`）与缩略图/明暗模式/绘制预览等 `aria-label`；
  - **设置页、站点访问、录音清理、自动化任务与文件夹校验**：补全 `Site Access` 说明文案、`Banked resets vault`、通话录音删除与汇总动态正则（`Deleted N recordings (...)` / `N calls · ...`）、自动化任务运行/保存/启用 Toast 及凭据过期提示、受自动化托管的项目/工作区删除说明、OAuth/插件账号默认切换与文件夹路径校验报错提示；
  - **对话、支线提问、实时语音、Git 冲突与项目邀请**：补全上下文 Token 用量拆分节点（`X / Y tokens (Z%)`）、文件读取折叠片段、Git 冲突计数（`N Conflicts`）与 Worktree 检出禁用原因、支线提问进度与停止按钮、排队消息展开/收起、实时语音对话（`Live chat` / `End Live chat`）、项目邀请接受/拒绝/角标提示，以及桌面操作确认卡片的 `Message` / `Text` 作用域词条；
  - **新增 20 处严格 DOM 防误翻保护边界**：在 `engine/translator.js` 中保护 PDF 文档文本层（`[data-testid="pdf-text-layer"]`）、CSV 表格数据区（`[data-testid="csv-scroll-viewport"]`，同时保留顶部筛选工具栏正常汉化）、用户评论正文、支线提问追问、实时语音转写与摘要、内置浏览器网页弹窗消息/来源、子代理与 Agent 卡片标题、悬浮卡片、插件作者、上下文提供程序详情、远程主机名及文档行标题，避免误翻用户与文档原文。

## [0.3.10] - 2026-12-11

> **已实测适配客户端**：`Google Antigravity 2.40.0`（Windows 11 实机验证，兼容 `2.35.x ~ 2.40.x+` 及团队/企业版设置页）

### 新增与优化

- **全面适配 Antigravity `2.40.0` 新功能并补全全量 UI 词库与正则**：
  - 词库扩展至 **3718 条 UI 词条 + 40 条作用域词条 + 372 条动态正则 + 70 条原生菜单/托盘词条**；
  - **Git 提交 / 暂存 / 推送操作栏**：完整补全 `Uncommitted`、`Amend`、`Push`、`Discard`、`Stage/Unstage change`、`Commit staged changes`、`Stage and commit all changes`、`Resolve conflicts first`、`Pushed N commits to ...` / `Published ... to origin.` 及各类提交/推送反馈与 Diff 工具栏词条；
  - **插件主题（Themes）、安装安全审查弹窗与插件市场**：补全 `Themes`、`Add & apply` / `Enable & apply`、`Review plugin/skill before installing`、`Install folder "..." is already in use`、插件配置与同步提示、插件套装说明及新增第三方插件 API Key 配置项；
  - **侧边栏多标签页右键菜单、新建标签页与实时浏览器（Live Browser）**：补全 `Keep Open`、`Pin/Unpin Tab`、`Mute/Unmute Tab`、`Close Other Tabs / Tabs to the Left / Tabs to the Right`、`Search tabs, files and more`、`Search Google for "..."`、`Live browser`、`Browser is working` 与内置浏览器安全状态/右键菜单/拦截提示/Chrome Cookie 导入结果动态正则；
  - **对话分支（Fork）、子代理、PDF 查看器、命令面板与配额/语音提示**：补全 `Fork in Current Folder / New Git Worktree / New Workspace`、`Continue in Current/Shared/New Workspace`、PDF 查看器工具栏与按页批注、25+ 命令面板动作与 Windows/macOS 快捷键预设说明、配额/额度/登录过期错误弹窗、引导卡片与服务条款、语音听写错误与通话评价标签，以及收件箱/产物导出/自动化任务动态文案；
  - **Swarm Hive 蜂巢视图与原生桌面托盘状态后缀**：补全 `swarm_board/hive.js` 对比滑块/时间帧/进度提示与作用域词条（`done` / `queued`），并增强 `patcher/patch.mjs` 原生菜单 Hook，支持翻译桌面托盘动态状态后缀（`· Needs confirmation` / `· Needs permission` / `· You're in control` / `· Working`）同时保留 Agent 与应用原名；
  - **扩展 DOM 防误翻保护边界**：在 `engine/translator.js` 中将 `[data-testid="file-title-name"]`、`[data-testid="media-modal-title"]`、`[data-testid="side-question-tab-header-name"]` 与 `[data-testid="branch-repo-label"]` 纳入严格保护边界，防止用户文件名、媒体标题、支线提问标题与仓库名被误翻译。

## [0.3.9] - 2026-12-09

> **已实测适配客户端**：`Google Antigravity 2.39.0`（Windows 11 实机验证，兼容 `2.35.x ~ 2.39.x+` 及团队/企业版设置页）

### 新增与优化

- **全面适配 Antigravity `2.39.0` 新功能与全量 UI 词库补全**：
  - 词库扩展至 **3058 条 UI 词条 + 36 条作用域词条 + 299 条动态正则 + 66 条原生菜单/托盘词条**；
  - **模型、外观与快捷键设置**：新增 `Guided model selection`（引导式模型选择）、`Agent emotes`（Agent 表情动效）、`Agent Access`（Agent 访问权限）、`VS Code keyboard shortcuts` 快捷键录制器（`Edit/Remove/Add Shortcut` / `Reset All to Defaults`）与 `Running (Dev only)` 后台进程管理；
  - **侧边栏收件箱模式、对话推迟（Snooze）与团队 Agent**：补全 `Inbox Mode`、`Working Section`、`Auto-Resolve`、`Auto Pin`、对话推迟预设（`In 1 hour` / `In 3 hours` / `Tomorrow` / `Next week` / `Wake now` 及动态提示）、`New Personal/Team Agent`、侧边栏显示/隐藏 Agent、Worktree 选择器及 SSH 配置主机筛选；
  - **支线提问（Side Question）、连接器（Connectors）、动态流与费用摘要**：补全支线提问完整交互栏、对话连接器弹窗、上下文窗口与 Token 费用明细、Best-of-N 退出反馈、媒体/PDF 查看器工具栏、行内/产物/图片评论、内置浏览器 SSL 证书/CAA 拦截/远程调试指引、终端企业密码保护与更新确认弹窗；
  - **GitHub 细粒度策略、MCP 服务器/OAuth 账号、Hooks、自动化 CEL 触发器与远程控制**：补全 GitHub 仓库/组织/议题/PR/分支/工作流运行策略、MCP 插件账号与 OAuth 授权流、插件包（Bundles）与上下文提供程序、自动化事件触发器与 CEL 表达式参考、远程控制二维码与设备名设置，以及首次引导与企业 SSO/GCP 套餐选择流程；
  - **桌面操作托盘菜单与 Swarm 蜂巢视图**：新增 `2.39.0` 桌面托盘项 `Stop all desktop agents`，补全 Swarm `Hive` 蜂巢视图、播报员进度与 GIF 导出动态文案；
  - **新增内置浏览器下载文件名防误翻保护**：在 `engine/translator.js` 中将 `[data-testid="webview-download-filename"]` 纳入严格保护边界，防止下载文件名被误翻译。

## [0.3.8] - 2026-12-08

> **已实测适配客户端**：`Google Antigravity 2.38.0`（Windows 11 实机验证，兼容 `2.35.x ~ 2.38.x+` 及团队/企业版设置页）

### 新增与优化

- **彻底修复设置窗口内用户项目名（如 `Default`）被误翻为「默认」的问题**：
  - 在 `engine/translator.js` 中新增 3 处精准 DOM 保护边界：设置左侧边栏 `Projects` / `Workspaces` 分组下的用户项目导航项（`button[data-testid^="settings-nav-item-"]`，同时保留内置设置项与 `Show All` 正常翻译）、右侧「项目设置」页顶部紧邻编辑图标的大标题，以及底部危险区/删除确认弹窗中的加粗项目名 `<strong>`；
  - 同步补全项目/工作区重命名图标的 `aria-label`（`Edit project name` / `Edit workspace name`）。
- **深度补全 Antigravity `2.38.0` 遗漏汉化词条与动态正则**：
  - 词库扩展至 **1793 条 UI 词条 + 31 条作用域词条 + 245 条动态正则 + 65 条原生菜单/托盘词条**；
  - **环境设置页（网络密钥 & 环境变量）**：完整补全 `Network secrets`、`Environment variables`、`+ Add secret` / `+ Add variable` 以及添加/替换/删除/`.env` 解析弹窗与全部表单校验提示；
  - **内置浏览器与 Chrome Cookie 导入**：补全 `Cookies by Site` / `Import from Chrome` / `Clear Browsing Data?` 完整交互文案、下载抽屉与工具栏（`Inspect element to comment`、`Add screenshot to conversation` 等）以及 `Approved Sites` / `Browser File Downloads` / `Organization Allowed Domains (Read-Only)`；
  - **配额重置次数与模型推理强度**：补全对话内 `Banked Resets` 提示条与 `[data-testid="banked-resets-count"]` / `[data-testid="banked-reset-offer-hint"]` 作用域拆分节点，补全 `Extra` / `Max` 推理档位与 `Model selection` 说明；
  - **API Keys、桌面操作、工作区信任、语音通话、自动化任务与 Swarm**：补全 `Gemini API Key` 内联链接拆分文案与重启生效提示、桌面操作应用身份验证与权限限制提示、工作区受限模式与云端文件说明、语音通话评价与实时转写、自动化任务创建向导与运行状态、Swarm 筛选/回放选项及弹窗右键菜单 `Connection info…`。

## [0.3.7] - 2026-12-03

> **已实测适配客户端**：`Google Antigravity 2.38.0`（Windows 11 实机验证，兼容 `2.35.x ~ 2.38.x+` 及团队/企业版设置页）

### 新增与优化

- **修复项目名与分支名误翻（如项目文件夹 `Default` 被翻译成「默认」）**：
  - 在 `engine/translator.js` 中将 `[data-testid="project-selector-item"]` 与 `[data-project-name]` 纳入混合保护边界，保留项目文件夹原名与 `title` 属性的同时，仍正常翻译项内悬浮的「项目设置」操作按钮；
  - 对底部项目选择按钮 `[data-testid="project-selector-trigger"]` 增加内置占位词白名单（`Select Project` / `Select Workspace` / `No Project` / `New Workspace`），选中真实项目后原样保留项目名且不进入未翻译词条扫描结果；
  - 同步保护 Git 分支选择器（`branch-pill-label` / `branch-option`）、GitHub 仓库项、SSH 主机项及 `2.38.0` 新增的语音转写、自动化指令与桌面操作描述容器。
- **悬浮语言切换按钮新增即时自定义悬浮提示**：
  - 优化 `engine/language-ui.js`，悬停或聚焦悬浮切换按钮时立即淡入显示深色圆角提示条（`点击切换语言 · 按住可拖动 (Ctrl+Alt+L)`），替代延迟较长的系统原生 `title` 提示；
  - 自动贴边防裁切，拖至窗口顶部边缘时自动翻转到按钮下方，按下拖动或移出时立即隐藏，切换语言即时刷新文案。
- **全面适配 Antigravity `2.38.0` 新功能与托盘菜单**：
  - 词库扩展至 **1424 条 UI 词条 + 29 条作用域词条 + 178 条动态正则 + 62 条原生菜单/托盘词条**；
  - 补全节日装饰（`Hide snow` / `Hide Seasonal Touches` / `Seasonal touches`）、配额重置次数（`Banked Resets` 及确认弹窗与过期倒计时）、桌面操作权限与审批卡片（含作用域词典）及 macOS 权限引导；
  - 补全内置浏览器浏览数据管理（`Browsing data` / `Cookies by Site` / `Download location`）、下载抽屉与 Chrome Cookie 导入全流程、账号隐私（`Hide name and email`）、`API Keys` / `Gemini API Key`、提示音音量、语音听写与录音管理、工作区信任弹窗及远程环境暂停/限流提示；
  - 修复 `patcher/patch.mjs` 原生菜单 Hook 剥离 Electron 字面 `&&` 助记符的问题，补全桌面操作托盘菜单（`Review in Hub` / `Deny & Stop` / `Stop all agents`）。

## [0.3.6] - 2026-12-02

> **已实测适配客户端**：`Google Antigravity 2.37.0`（Windows 11 实机验证，兼容 `2.35.x ~ 2.37.x+` 及团队/企业版设置页）

### 新增与优化

- **全面适配 Antigravity `2.37.0` 模型选择器与额度浮层**：
  - 补全套餐锁定模型分组（`Not available on your plan` / `Upgrade for access`）、各档位套餐升级页脚（`Starter Quota`、`Higher limits on AI Pro/Ultra`、`Start paid Pro for Argon & Neon`、`Upgrade for highest rate limits`）及 `View Usage` 额度浮层文案；
  - 新增 20 条单配额池合并重置时间动态正则（`Daily/Weekly/Nh limit, resets in ...`）及通用 `Nh/Nd limit` 正则。
- **修复 2.37.0 系统 Markdown Toast 漏翻问题**：
  - 针对 2.37.0 将带内联图标的系统通知（如 `Conversation Archived` / `View archived in the sidebar (≡ menu).`）渲染进 `[data-markdown-root]` 的变化，在 `engine/translator.js` 中仅对 `[data-testid="toast-notification"]` 内的 Markdown 包装层放行翻译，同时继续严格保护 Toast 内 `<code>` 及聊天区 Markdown 正文；
  - 同步补全 `Customize Sidebar` 变体、`Dismiss notification` 与项目归档/删除通知词条。
- **悬浮语言切换按钮支持自由拖拽**：
  - 优化 `engine/language-ui.js`，支持按住拖动右下角悬浮切换按钮、自动限制在视口内并持久化保存位置，窗口缩放时自动重新吸附，同时准确区分拖拽与点击事件。
- **词库扩展至 1238 条 UI 词条 + 22 条作用域词条 + 151 条动态正则，引擎长文案上限放宽至 400 字符**：
  - 补全设置页搜索框（`Search settings`）、模型分组悬浮提示（`Models within this group: ...`）、模型积分展开行（`Available AI credits: N` / `See Activity` / `Get More AI Credits`）；
  - 补全项目设置危险区「删除项目」拆分文案（含活跃/归档对话计数动态正则）及确认弹窗、账号页遥测与项目 ID、网络/终端/插件/GitHub 权限页、发送快捷键、终端显示位置与底部终端空态面板、浏览器 JS 执行策略、上下文与配额指示器、路径权限审批弹窗、组织策略提示及 Orchestrator 思考强度后缀词条。

## [0.3.5] - 2026-11-29

> **已实测适配客户端**：`Google Antigravity 2.36.0`（Windows 11 实机验证，兼容 `2.35.x+` 及企业版 / Business 方案设置页）

### 新增与优化

- **词库扩展至 908 条 UI 词条 + 22 条作用域词条 + 103 条动态正则**：
  - **补全企业版「模型与用量」页面词条**：新增 `Managed by your organization.`（由你的组织管理。）、`Model Quota`（模型配额），以及带内联文档链接的 `For Antigravity Business consumption options, see documentation.` 及对应动态正则；
  - **补全企业版「浏览器」设置页禁用提示**：新增管理员/组织禁用浏览器子代理提示文案（`The browser subagent has been disabled by your administrator. Contact your administrator to enable browser use.`）；
  - **补全「对话列表（未归属项目）」与「本地权限」规则页词条**：新增页面副标题、`Inherit Global`（继承全局）策略选项、含内联 `Global Permissions` 链接的本地权限说明、`File access rules` / `Terminal commands` / `Commands outside sandbox` / `MCP tools` 权限规则标题与说明，以及 `There are no customizations enabled.` 空状态提示。

## [0.3.4] - 2026-11-29

> **已实测适配客户端**：`Google Antigravity 2.36.0`（Windows 11 实机验证，兼容 `2.35.x+` 与团队/企业版权限设置页）

### 新增与优化

- **词库扩展至 875 条 UI 词条 + 22 条作用域词条 + 101 条动态正则**：
  - **补全「全局权限」自定义安全预设词条**：新增 `Security preset`（安全预设）、`Outside of folders file access policy`（文件夹外文件访问策略）、`Terminal command auto execution`（终端命令自动执行）及对应说明文本、`Always Ask` / `Require Review` / `Agent Decides` 等下拉策略选项，同时兼容个人版与团队/企业版界面；
  - **补全「对话列表（未归属项目）」与「自定义配置」Token 明细词条**：新增 `Settings for conversations outside of projects.`、自定义配置 Token 预算与降级/排除说明、`Show/Hide N breakdowns` 动态展开/收起明细正则，以及技能卡片 `Global` / `Project` 与 `Plugin: <name>` 来源标签；
  - **补全「项目设置」页面词条**：新增 `Manage project folders and settings.`、`Folders`、`+ Add Folder` 及常见项目管理操作文案（同时继续保持技能名称与扩展说明原文保护边界）。

## [0.3.3] - 2026-11-29

> **已实测适配客户端**：`Google Antigravity 2.36.0`（Windows 11 实机验证，兼容 `2.35.x+`）

### 新增与优化

- **多代理协作（Swarm）侧边栏与 `plugin://` 插件子框架完整汉化**：
  - 新增 `locales/zh-CN/swarm.json`（覆盖空状态、协作看板、成员列表、关系图/蜂巢视图、回放与 GIF 导出、播报员视图等界面文案及 `[data-testid="swarm-board"]` 作用域词典），并严格保护协作标题、概览正文与成员消息内容不被误翻；
  - 静态补丁主进程 Hook 与 CDP 启动器同步支持自动注入 `plugin://` 插件子框架，主窗口与子框架通过 `postMessage` 实时同步语言切换且避免重复挂载悬浮切换按钮。
- **词库扩展至 825 条 UI 词条 + 22 条作用域词条 + 98 条动态正则**：
  - 补全对话区「基础模型配额已用尽（`Baseline model quota reached`）」提示框、动态刷新时间及「查看方案 / 启用超额抵扣」按钮；
  - 补全「设置 → 模型与用量」额度用尽提示（`You have hit your weekly limit / 5-hour limit...` 全时间单位与 AI 积分抵扣说明）；
  - 补全企业组织策略、草稿/未读回复/语音听写/中断轮次、菜单栏（`Zoom`、`Check for Updates`、`Connect to WSL`、`View Changelog` 等）与通用操作词条。
- **修复 Windows 桌面快捷方式显示 PowerShell 图标的问题**：
  - 优化 `launcher/start-windows.ps1`：执行菜单 `[4]` 或 `-CreateShortcut` 创建桌面「Antigravity (中文版)」快捷方式时，自动检测本机 `Antigravity.exe`（并支持读取官方快捷方式兜底）作为 `IconLocation`，恢复原生 Antigravity 图标并减少启动时的终端闪烁。

## [0.3.2] - 2026-11-26

> **已实测适配客户端**：`Google Antigravity 2.35.2`（Windows 11 实机验证，兼容 `2.35.x+`）

### 新增与优化

- **一键交互式汉化管理工具与跨平台双击入口**：
  - 新增 `scripts/cli.mjs`（`npm start`）及根目录一键入口 `Windows-一键汉化工具.bat`、`macOS-一键汉化工具.command`、`Linux-一键汉化工具.sh`，无需手敲命令行即可完成静态补丁安装/还原、无侵入 CDP 启动、创建桌面快捷方式与 Agent 中文插件管理；
  - 打补丁/还原前自动检测正在运行的 Antigravity 进程并引导关闭，明确标注各模式在官方更新后是否会失效。
- **双向更新检测与一键自动升级（`scripts/update.mjs`）**：
  - 打开工具或运行 `npm run check-update` 自动检测 GitHub 最新版本，同时比对 `app.asar` 与原版备份版本号，主动识别 Antigravity 官方更新导致的补丁失效并提示一键恢复；
  - 支持 `npm run update` / 菜单 `[6]` 一键自动升级（Git 仓库自动 `git pull --ff-only`，便携 ZIP 版自动下载最新 Release 覆盖更新并重建词库）。
- **GitHub Releases 自动打包开箱即用便携 ZIP**：
  - 每次发版自动生成 `antigravity-zh-cn-v*.zip`（内置预构建 `dist/` 与双击启动脚本，零 `npm install` 解压即用）。
- **词库扩展至 655 条 UI 词条 + 52 条动态正则**：
  - 补全归档对话提示弹窗（`Conversation Archived` 及带内联筛选图标的 `View archived in the sidebar (... menu).`）与同系列取消归档/恢复/删除/置顶提示词条；
  - 在 [README.md](./README.md) 首屏新增实机效果预览截图与小白一键使用指南。

## [0.3.1] - 2026-11-25

> **已实测适配客户端**：`Google Antigravity 2.35.2`（Windows 11 实机验证，兼容 `2.35.x+`）

### 新增与优化

- **词库扩展至 644 条 UI 词条 + 52 条动态正则**：
  - 补全 **WSL 已连接与切回本地环境** 词条（`Connected` / `Connecting...` / `Disconnected` / `Local Windows environment` / `Reopen Locally` 及状态说明）；
  - 补全 **「提交反馈（Give Feedback）」弹窗** 全套词条（`Feedback Type`、五类反馈选项、`Description` 说明列表、`Steps to Reproduce`、输入框占位提示、截图/服务端日志复选框、`Send feedback as <email>` 动态正则及底部 `Legal Help` 法律帮助提示）。
- **文档与版本兼容说明完善**：
  - 在 [README.md](./README.md) 醒目标注官方客户端更新后静态补丁会失效（界面恢复英文），需退出客户端重新运行 `npm run patch:apply` 恢复；
  - 更新 Antigravity `2.35.2` 版本对应表及 `npm run patch:status` 排查说明。

## [0.3.0] - 2026-11-25

> **已实测适配客户端**：`Google Antigravity 2.35.1`（Windows 11 实机验收通过，兼容 `2.35.x+`）

### 核心引擎重构与安全加固

- **三层用户内容与自定义扩展边界隔离**：
  - 严格保护用户消息气泡、AI 回复 Markdown 正文、行内文件引用、项目/会话标题及技能插件作者内容，避免正文中的 `Settings`、`New Conversation` 等高频词被误翻；
  - 针对文件树（`role="tree/treeitem"`）、侧边栏会话行（`conversation-row-sidebar`）等混合容器，保留条目名称原文的同时继续翻译同一行内的显式操作按钮（如删除/置顶/归档）；
  - 支持节点重挂自动还原：当 React 将已翻译节点移入受保护正文区时，自动恢复英文原文与属性。
- **彻底消除长会话内存泄漏**：移除强引用追踪 `Set`，改为纯 `WeakMap` 节点跟踪且仅记录实际发生改写的节点，脱离文档的 DOM 节点可立即被 GC 回收。
- **大页面性能与防掉帧优化**：
  - 每次扫描片段内使用临时 `WeakMap` 向下传递模式判定（`O(1)` 每节点，避免深层祖先链重复 `closest()` 暴搜）；
  - 异步 `MutationObserver` 刷新引入每帧 **200 节点 / 6 ms 软预算**分帧续扫，不丢尾部节点且跨帧自动重新校验节点连通性与保护边界；
  - 新增 4,000 条翻译结果缓存、非 ASCII 快速短路及重叠父子根去重。
- **修复聊天正文误插「界面语言」卡片**：强化 `engine/language-ui.js` 设置页锚点扫描，直接跳过 `<code>`/`<pre>`/列表/聊天与 Markdown 容器，并为兜底锚点增加设置页上下文校验及离页清理。
- **作用域词典 & 标点/快捷键通用保留**：支持模块级 `scoped` 作用域词典（避免短词全局污染），新增末尾标点剥离（如 `Settings:` → `设置：`）与快捷键后缀保留（兼容 Windows/Linux `Ctrl+Alt+A` 及 macOS `⌥⇧P`）。

### 词库扩展与跨平台增强

- **词库扩展至 593 条 UI 词条 + 51 条动态正则**：
  - 补齐侧边栏对话悬浮提示、右键菜单与「复制 > / 分屏 >」子菜单（`Archive Conversation`、`Pin`、`Mark Unread`、`Split`、`Conversation Name / Conversation ID / Project Name` 等）；
  - 新增 `Updated ...`（`更新于 ...`）、`Worked for ...`（`已工作 ...`）、`Thought for ...`（`已思考 ...`）等动态状态正则。
- **Linux 便携探测与 CDP 目标隔离**：
  - 自动探测 `~/Applications/Portable`、`~/Applications` 及仓库同级目录的 Linux 便携解压包（`Antigravity-x64` / `Antigravity-arm64`），严格校验 `isFile()`；
  - CDP 启动器自动过滤 `devtools://`、`chrome-extension://` 及外部 `http(s)://` 第三方网页，避免误注入内置浏览器页面；
  - 补充 macOS Apple Silicon 静态重签与自动更新校验说明。

## [0.2.2] - 2026-11-24

> **已实测适配客户端**：`Google Antigravity 2.35.1`（Windows 11 静态补丁 & macOS CDP 启动器双平台验证，兼容 `2.35.x+`）

### 新增与优化

- **词库扩展至 546 条 UI 词条 + 42 条动态正则**：
  - 完整汉化**「账号（Account）」设置页**：覆盖页面副标题、遥测数据收集（`Enable telemetry`）、营销邮件（`Marketing emails`）、电子邮箱（`Email`）、Pro 专属的**远程 Agent 数据删除区（`Remote Agents Data`）**，以及底部服务条款/隐私政策提示；
  - 完整适配 **Google AI Plus / Starter 套餐**说明与多套餐动态升级提示正则（同步放宽长句正则匹配上限至 260 字符）。
- **平台验证更新**：更新 [README.md](./README.md) 平台支持矩阵，确认 **macOS** 平台通过方式一（CDP 启动器 `./launcher/start-unix.sh`）已实机验证通过。

## [0.2.1] - 2026-11-24

> **已实测适配客户端**：`Google Antigravity 2.35.1`（Windows 11，兼容 `2.35.x+`）

### 新增与优化

- **词库扩展至 531 条 UI 词条 + 41 条动态正则**：
  - 补全**本地/远程权限下拉菜单**（`Local Permissions`、四档执行策略说明、默认设置悬浮提示、运行期不可更改权限提示）；
  - 补全**模型选择器与思考强度**（`Model`、`Orchestrator`、`Leaving Soon`、`Notice`、`View Usage`、`Thinking effort` 与详细说明）；
  - 补全**查看用量（Usage）悬浮面板**（`Weekly limit`、`5h limit`、`剩余 X%` 以及 `Resets in Xd Yh / Xh Ym` 动态倒计时）；
  - 补全**输入框工具栏与悬浮提示**（`+` 添加上下文菜单 `Add Context / Files / Folder / Mentions / Actions / Drive / Set up`，以及 `Send Message`、`Record Audio`、`Start Voice mode` 提示）。
- **语境与大小写引擎增强**：
  - 修复模型行内 `New ⓘ` 徽标误译为「新建」的问题：独立 `+ New` 按钮继续译为 **新建**，模型/功能徽标译为 **新**；
  - 新增多词短语忽略大小写安全兜底（仅作用于多词 UI 短语，不影响单字与代码区），自动兼容 Title Case / Sentence case 变体。

## [0.2.0] - 2026-11-24

> **已实测适配客户端**：`Google Antigravity 2.35.1`（Windows 11，兼容 `2.35.x+`）

### 核心亮点

- **全量简体中文 UI 词库**：内置 **492 条** 简体中文 UI 词条与 **33 条** 动态正则（覆盖主界面、顶部菜单栏、侧边栏、排队消息栏、权限审批卡片、自动化任务页，以及「通用 / 应用程序 / 外观 / 快捷键 / 通知 / 模型与用量 / 浏览器」全部 7 个设置分页）。
- **客户端内原生风格「界面语言」设置**：
  - 在 **设置 -> 通用** 顶部注入 1:1 贴合 Antigravity 风格的自定义胶囊下拉菜单与圆角滑动开关；
  - 支持 **`Ctrl + Alt + L`**（macOS `⌘ + ⌥ + L`）快捷键弹窗及可选右下角悬浮切换按钮；
  - 支持 **简体中文 ↔ English ↔ 后续扩展语言包** 无损即时切换，无需重启。
- **严格 DOM 防误翻隔离引擎**：跳过代码块、Monaco 编辑器、xterm.js 终端、输入框、URL 与文件路径，并修复 React 拆分文本节点及异步 `MutationObserver` 还原问题。
- **双加载路线（零第三方依赖）**：
  - **方式一（非破坏性 CDP 启动器）**：不修改官方任何文件，支持 Windows 一键创建桌面快捷方式，自动检测词库变更并重建；
  - **方式二（内置零依赖 ASAR 静态补丁）**：原样保留 `app.asar.unpacked`，自动识别客户端版本号并在官方升级后自动刷新原版备份，支持一键还原。
- **可选 Agent 中文工作流插件（`agent-plugin/`）**：附带全局简体中文协作规范及 `zh-commit`、`zh-code-review` 技能。

### 附件说明

- `i18n-runtime.js`：预构建的多语言运行时脚本（含 `en` 与 `zh-CN`）。
- `menu-locales.json`：预构建的 Electron 原生菜单多语言词典。
- 完整安装与使用步骤请查看 [README.md](https://github.com/xxhuid/antigravity-zh-cn#readme)。
