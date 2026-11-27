# Markdown · 格式快捷键重绑

2026-11-26 · Cherry 面板扩展已接入，原版与批准差异见[快捷键基线](../research/CHERRY_SHORTCUTS_BASELINE.md)。

## 插入链接模板

2026-11-27 · 在现有「自定义快捷键」页绑定「插入链接模板」。默认未绑定，沿用键位池、冲突拒绝、候选确认和保存；`Ctrl+L` 仍选整行。按键只在可写的 Markdown 正文中执行，沿活动会话的原文补丁保存与一次撤销。

| 输入 | 结果 |
|---|---|
| 同一行内选中 `alpha` | 立即插入并选中 `[alpha](http://url.com) `，保留 Cherry 的尾空格。 |
| 选中有效的无凭据 HTTP(S) 地址 | 使用该地址作为链接目标，标签为「超链接」。必要时安全转义目的地。 |
| 只放光标不选文字 | 插入 `[超链接](http://url.com) `。 |
| 多选、跨行、代码、既有链接的一部分、只读或组合输入 | 不改正文。 |

原版重绑可立即写入占位链接；本项目沿用其设置面板和即时插入，不把 `Ctrl+L` 改作默认。**工具栏里的「链接」不变，仍须输入并确认地址**。模板只写原文，不打开或请求链接。原版对照见[差距复核](../research/CHERRY_FEATURE_GAPS_2026-11-26.md#链接重绑与工具栏显隐)。

远程调用不管理本机键位或选区；调用者可在授权原文快照上用 `notes_patch` 提交等价显式补丁。既有链接查询／编辑与冻结的 `markdown_format_v1` 行为不变。保留原 `notes_patch` 权限、过期拒绝、原操作回执及一次撤销。

- 链接 planner、快捷键偏好、冻结格式契约 3 个文件 29 项通过；浏览器 `node scripts/check-markdown-shortcuts.mjs` 112 项通过，控制台错误 0，见 `docs/audit/markdown-shortcuts-1795754527378/`。
- 隔离 Windows WebView2（`-Scenario shortcuts`）首次 79 项、重启 17 项通过，控制台错误 0。验证链接模板原文进入 SQLite、一次撤销和重启后的绑定／总开关：`docs/audit/cherry-shortcuts-desktop-20261127124210/`。
- 默认工程检查 9/9 通过：`docs/audit/checks-20261127-124511-e1929b49/`。未验真人 IME、真实读屏、物理 DPI 或 macOS 实机，未发布。
- 续验：浏览器脚本先显式聚焦正文，按 `Ctrl+A` 后断言整个夹具已经选中，再从当前焦点送入模板快捷键与撤销；不加固定等待或重试。完整 Edge 套件连续两轮各 116 项通过，控制台错误 0：`docs/audit/markdown-shortcuts-1795758726928/`、`docs/audit/markdown-shortcuts-1795758772796/`。上轮失败未复现，根因未确认；本轮只改验收脚本，未改产品代码或重跑隔离 WebView2。

## 录入原版实测组合

2026-11-27 · Markdown 写作栏 → 快捷键帮助 → 自定义快捷键：可录入 `Ctrl+Shift+Y`（Mac 键帽为 `⌘+Shift+Y`）。它是可选组合，不更改任何默认键；一次只允许一个命令占用。沿用已有 Cherry 面板、编辑事务与设置持久化，不新增依赖、不开放远程按键，也不改 MCP 协议。

| 固定 Cherry 0.11.13（Apache-2.0） | MosaicMind 与证据 |
|---|---|
| 默认分栏、`zh_CN`、Sublime 键位，选中 `alpha`，把链接改绑到 `Ctrl+Shift+Y` 并确认：插入 `[alpha](http://url.com) `，一次撤销恢复。 | 同一组合、夹具、正文和撤销结果。沿用已批准的默认未绑定和冲突拒绝；录入候选不执行动作。 |

原版 13 个观察点、Edge 快捷键 116 项、行聚焦 24 项通过，控制台错误均为 0。命令见[差距基线](../research/CHERRY_FEATURE_GAPS_2026-11-26.md#链接重绑与工具栏显隐)及下方验收。产品负对照在加入组合前无法保存该键帽（`docs/audit/shift-y-negative.log`）；接入后标准／兼容输入、组合输入负例、重复绑定拒绝和撤销通过。原版截图 `docs/audit/cherry-toolbar-link-default-upstream-1795764511535/custom-link-binding.png`；产品截图及结果 `docs/audit/markdown-shortcuts-1795764613041/`，行聚焦 `docs/audit/markdown-line-focus-1795764638668/`。

隔离 WebView2 首轮 84、冷重启 19；工程 9/9（单测 1638、集成 139）。证据：`docs/audit/cherry-shortcuts-desktop-20261127153525/`、`docs/audit/checks-20261127-153041-59c6b97c/`。未验真实 IME 或 macOS。

## 整行选择

在 Markdown 编辑区按 `Ctrl+L`（Mac 对应 `⌘+L`）将光标所在逻辑行选中，包含存在的行尾换行；可写或冻结的源码／分栏与即时编辑可选择，只改变选区，不改正文、草稿版本或保存。查找框、阅读预览和组合输入不接管；保留原 CodeMirror 选行键。入口可在「内置快捷键 → 写作与表格操作」查阅。

- **原版**：固定 Cherry Markdown 0.11.13，`3a5868d51ce28634cafbf4259e4ff6e3eb36fb57`，Apache-2.0，默认分栏 `sublime`、`zh_CN`，隔离 Edge。源码注释提到重复按可扩选，但多行合成夹具实际从 `[5,5]` 变到 `[4,12]`，第二、三次保持 `[4,12]`，未多选下一行。默认自定义面板的「链接 Ctrl+L」不是这次按键动作；宿主沿用本有内置帮助，不加入误标的链接入口。使用已有 `@codemirror/commands` 6.11.1（MIT）的 `selectLine`，不搬运上游运行时。
- **按行拆分光标**是独立动作，只在标准输入的源码和分栏左侧启用，见[专项](markdown-split-line-cursors.md)。
- **AI/MCP**：本机选区不提供跨进程读取／控制；授权 AI 可取固定版本正文，自行指定 UTF-16 行区间，再走原 `notes_patch`，不借用当前选区或改变 v1。维护者、缺口及复查条件见[MCP 验收](../mcp/verification.md#当前入口)。
- 原版 **6 次观察**、控制台错误 0：`docs/audit/cherry-line-shortcuts-upstream-1795708803784/`。复现入口见下节。
- 宿主隔离浏览器 **40 项**、控制台错误 0：`docs/audit/markdown-shortcuts-1795708843970/`。既有四路径用例逐一核对准确选区、重复按键、原文和版本；兼容输入还核对实际 textarea 选中文本，覆盖搜索框焦点、冻结文档和模拟组合输入。
- 行聚焦回归 **24 项**通过：`docs/audit/markdown-line-focus-1795708972146/`。独立 Windows WebView2 Release 首次 **18 项**、重启 **14 项**通过、控制台错误 0；本轮增加真实兼容输入中的整行高亮与原文未改检查，证据 `docs/audit/cherry-shortcuts-desktop-20261127000142/`。首轮构建因生成授权声明文件时的 Windows `UNKNOWN open` 错误未启动应用，重跑通过（首轮日志 `docs/audit/cherry-shortcuts-desktop-20261127000106/build.log`）。
- 工程默认 **9 项**通过（全量 1,629 项、集成 139 项），`docs/audit/checks-20261127-000254-63586838/`。未实测真人输入法、实体读屏、macOS 或正式发布；无原生源码变更，未重跑 Rust lib 全量测试。

## 内置行操作快捷键

保留原快捷键设置的「内置快捷键」页签、行布局和原版动作名称。默认启用，不参与自定义设置的停用、重绑或重置。按键在可写 Markdown 正文拥有焦点时执行，沿用一次撤销；不拦其他窗口、输入框或组合输入。旧 CodeMirror `Alt+↑/↓`、`Alt+Shift+↓` 仍保留；这不是新增整套行编辑语义。

| 原版固定键／结果 | MosaicMind 入口／结果 | 证据 |
|---|---|---|
| `Ctrl+Shift+D`「复制并粘贴一行」，复制到下方，光标随副本 | 同键同命令 `copyLineDown` | `copy` |
| `Ctrl+Shift+↑`「与上行互换」，光标随移动行 | 同键同命令 `moveLineUp` | `move-up` |
| `Ctrl+Shift+↓`「与下行互换」，光标随移动行 | 同键同命令 `moveLineDown` | `move-down` |

原版：Cherry Markdown 0.11.13，提交 `3a5868d51ce28634cafbf4259e4ff6e3eb36fb57`（Apache-2.0），浏览器默认分栏 `sublime`、`zh_CN`、1200px 浅色，测试原生键帽和同一合成正文的准确内容、光标、撤销。宿主借用 `Editor.js`／`ShortcutKeyConfigPanel.js` 的键位和名称，沿用已有面板和 `@codemirror/commands` 6.11.1（MIT），无新依赖；Mac 对应 `⌘`，未进行 Mac 实机验收。

AI/MCP：只是已有行编辑的本地键位和帮助，不开放远程按键；AI 可通过 `notes_state` 获取固定正文，再走授权的 `notes_patch` 提交明确原文补丁，仍按当前对象、版本、撤销和回执约束。没有新增或扩大外部授权；[覆盖与复查](../mcp/verification.md#当前入口)。

```powershell
$env:MOSAICMIND_CHROMIUM = 'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'
node scripts/check-cherry-line-shortcuts-upstream.mjs docs/audit/cherry-gap-2026-11-26/cherry-markdown-0.11.13.tgz
node scripts/check-markdown-shortcuts.mjs
node scripts/check-markdown-line-focus.mjs
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/run-markdown-chart-desktop.ps1 -Scenario shortcuts -CdpPort 19977
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/run-checks.ps1
```

- 原版 **4 次观察**通过，浏览器错误 0：`docs/audit/cherry-line-shortcuts-upstream-1795707776940/`。
- 宿主隔离浏览器 **40 项**通过：`docs/audit/markdown-shortcuts-1795707981453/`。三条键覆盖双输入及源码／分栏／即时编辑、光标和一次撤销；验证自定义总开关不影响内置键、边界不写、模拟组合输入、查找框焦点与冻结文档。
- 行聚焦回归 **24 项**通过：`docs/audit/markdown-line-focus-1795708077004/`。原版及宿主浏览器控制台错误 0。
- 独立 Windows WebView2 Release 首次 **17 项**、重启 **14 项**通过，控制台错误 0：三条键实际编辑、光标、一次撤销、关闭自定义绑定、移动结果真实 SQLite 持久化。证据：`docs/audit/cherry-shortcuts-desktop-20261126234708/`。
- 工程默认 **9 项**通过（全量测试 1,629 项、集成 139 项）：`docs/audit/checks-20261126-234841-b9822fe7/`。未验真人输入法、实体读屏、macOS、非美式实体键盘或正式发布；未运行 `-Full` 的 Rust lib 单测，本轮无原生代码变动，原生验证使用独立 Release 重启专项。

### 补齐内置行编辑帮助（2026-11-27）

在现有「内置快捷键」页列出 `Ctrl+[` 反缩进、`Ctrl+]` 缩进、`Ctrl+Enter` 在下方插入空行（源码／分栏）、`Ctrl+Shift+K` 删除一行。四个键原已由宿主 CodeMirror 提供，不重新注册，不改即时编辑中的链接入口、缩进偏好、历史或 MCP 契约。

- 对照 Cherry 0.11.13（Apache-2.0，固定提交和配置同上）。`node scripts/check-cherry-line-editing-upstream.mjs docs/audit/cherry-gap-2026-11-26/cherry-markdown-0.11.13.tgz`：4 个动作各一次撤销；观察与截图在 `docs/audit/cherry-line-editing-upstream-1795756775445/`。
- `node scripts/check-markdown-shortcuts.mjs --line-only`：Edge 11 项通过，控制台错误 0。标准／兼容输入的源码、分栏用同一夹具核对原文和撤销，查找框、冻结、合成组字不写。宿主删行后的光标随布局变化，不声称删后列与原版一致；撤销恢复原位。证据 `docs/audit/markdown-shortcuts-1795757003975/`。
- 隔离 WebView2 首次 83 项、重启 17 项通过，包含这四个动作和正常关闭，见 `docs/audit/cherry-shortcuts-desktop-20261127132137/`。工程默认 9/9（单测 1638 项），见 `docs/audit/checks-20261127-131736-5d209a8e/`。
- 该轮完整 Edge 套件在链接模板选区断言处失败，实际插入 `[超链接](http://url.com) alpha`。原失败保留于 `docs/audit/line-editing-help-browser-rerun.log`；后续结果见[插入链接模板](#插入链接模板)。真人 IME、读屏和实体键盘布局未复验。

## 查找／替换和选区字号重绑（2026-11-26）

- 沿用 Cherry 双页签和候选确认。查找、替换已移到自定义页；默认 `Ctrl+F`／`Ctrl+H`（Mac 对应 `⌘`），各默认组合专属对应动作。重绑后原键不再打开面板；可单项解绑，工具栏入口不变。关闭自定义总开关时搜索动作回到固定默认键，不清绑定；恢复默认配置会重置绑定。
- 同一面板新增选区字号 12／18／24／32 px，默认未绑定。沿用现有字号事务和一次撤销；只读与正在组合输入时不执行。阅读模式只查找，替换快捷键仅打开阅读查找并说明限制。查找／替换快捷键只打开面板，不提交替换。
- [固定原版对照与批准差异](../research/CHERRY_SHORTCUTS_BASELINE.md#下一批查找替换与选区字号重绑已确认)：不复刻四个字号组合实际写成同一字号的行为。只改本机入口；查询继续用 `markdown_search_v1`，格式用 `markdown_format_v1`，替换写入仍走既有正文编辑协议。未扩冻结协议、开放任意按键或改变授权。

复现入口沿用下节命令；查找另跑 `check-cherry-workbench.mjs --source-search-only` 与 `--source-search-stale-negative`。

- 隔离 Edge：快捷键 33 项、行聚焦 24 项通过。覆盖旧键停用、保留组合拒绝、禁用后默认键回退、重启及重新启用、标准/兼容模式、四档字号一次撤销、阅读限制、模拟 composition 和窄窗。截图与结果：`docs/audit/markdown-shortcuts-1795706273025/`、`docs/audit/markdown-line-focus-1795705990934/`。
- 查找专项浏览器 29 项通过；隔离移除陈旧结果保护后，同计数正则的旧写入断言如预期变红。证据：`docs/audit/cherry-workbench-1795706299526/`、`docs/audit/cherry-workbench-1795706320461/`。
- 隔离 Windows WebView2 Release 首次 12 项、重启 14 项通过，控制台错误 0；验证独立应用身份、真实生产包、SQLite 偏好重载、重绑与一次撤销。证据：`docs/audit/cherry-shortcuts-desktop-20261126231139/`。
- 工程默认 9 项通过：单测 1,629 项、集成 139 项；类型、lint、写作动作、MCP 能力矩阵、生产构建和两个生产 Worker 通过。证据：`docs/audit/checks-20261126-231754-d552bb66/`。
- 附加 W02 查找／替换桌面全流程复验已通过：首轮 13 项、重启 5 项，控制台错误 0。上一轮失败是脚本误把兼容输入框的当前源码块与全文比较，未改产品行为。现分别比对全文、回显块、SQLite 与重启恢复；见[诊断和证据](markdown-source-search.md#2026-11-26-桌面复验)。
- 本次只改前端快捷键，未跑 `-Full` 的 Rust lib 单测或正式发布验收；原生验证用上述独立 Release。未验真人中文输入法、实体读屏、macOS 或非美式实体键盘。

## 扩展后的操作与边界

- 写作栏 ⌘ 入口打开原版结构的锚定面板，提供「自定义快捷键」和「内置快捷键」。双击键帽、点铅笔或在键帽上按 Enter 开始录入；录入只预览，按 Enter 或点勾保存，按 Esc 或点取消作废，Tab 正常离开。第二次 Esc 关闭面板并回到入口。窄窗约束两侧边界，保留可滚动内容和可见焦点。
- 加粗、斜体、删除线以外，新增标题 1–5 级、下划线、代码块和行内公式。保留原默认绑定，新增命令默认未绑定。允许 `Ctrl+B/I`、`Ctrl+Shift+1–9` 和 `Ctrl+Shift+Y`（Mac 对应 `⌘`）；普通输入、AltGr、保留组合和已占用键不录入。录入在面板内，不监听全局按键。
- 总开关只停用自定义快捷键，保留其绑定；可单项解绑或恢复默认配置。保存、查找、撤销和普通输入不受总开关影响。偏好保存失败可重试，不改正文；已绑定的格式命令仍走原格式事务，一次撤销。Vim 和其他原版映射未接入。
- 复用 Cherry Markdown 0.11.13 Apache-2.0 面板结构及键帽样式；宿主按钮、图标、定位、键盘和偏好适配见[第三方声明](../../public/EDITOR-THIRD-PARTY-NOTICES.txt)。热键偏好仍登记为本机交互例外；标题、下划线、代码块、行内公式可由既有 `markdown_format_v1` 授权执行，不改冻结工具协议。

## 本轮验收

```powershell
$env:MOSAICMIND_CHROMIUM = 'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'
node scripts/check-markdown-shortcuts.mjs
node scripts/check-markdown-line-focus.mjs
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/run-checks.ps1
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/run-markdown-chart-desktop.ps1 -Scenario shortcuts -CdpPort 19977
```

- 隔离 Edge 25 项通过，浏览器错误 0：同一夹具验证新增 8 个动作和撤销、标准与兼容输入、源码／分栏／即时编辑、只读、模拟组合输入、候选确认、冲突拒绝、禁用重载、默认恢复、查找、焦点和 520px 高对比。证据 `docs/audit/markdown-shortcuts-1795675871047/`。
- 行聚焦 24 项通过：`docs/audit/markdown-line-focus-1795676053992/`；测试复用当前「更多编辑选项」入口。
- 隔离 Windows WebView2 Release 首次和重启各 7 项通过，控制台错误 0：验证独立身份与真实构建、候选未写入、兼容输入、一次撤销、SQLite 偏好重载和正常关闭。证据 `docs/audit/cherry-shortcuts-desktop-20261126145111/`。
- 工程检查 9 项通过（单测 1,589 项、集成 139 项），证据 `docs/audit/checks-20261126-144949-62f1b817/`。未验真人中文输入法、实体读屏、macOS、非美式实体键盘或正式发布；未重跑默认 `-Full` 的 Rust 单测，原生部分只跑本专项 Release。

## 首期历史记录（2026-11-22）

从写作栏「?（快捷键帮助）」进入。加粗、斜体、删除线支持录入组合键、单项禁用和恢复默认。选择当前键位按钮进入录入，有冲突时保留两项原设置并提示相占的命令；Esc 取消并回到原按钮，Tab 正常离开。设置立即应用并走现有本机偏好保存链，保存失败沿用现有错误与重试入口。

- 保留默认加粗 `Ctrl+B`、斜体 `Ctrl+I`（Mac 使用 `⌘`）；删除线默认未绑定。首期候选仅为这两组键与 `Ctrl+Shift+7/8/9`（Mac 对应 `⌘` 与 `Shift`）。这是刻意有限的录入范围，不接管保存、查找、标签页、AltGr 或文本输入。
- 重绑只改变 Markdown 编辑器中的键位，不改变工具栏命令或 Rich Text。禁用命令键后不会回退到浏览器富文本格式；只读和组合输入不执行写入。快捷键执行仍走原格式事务及撤销，键位变更本身不写文档。
- 对照 Cherry Markdown 0.11.13（`3a5868d51ce28634cafbf4259e4ff6e3eb36fb57`）`ShortcutKeyConfigPanel.js` 的录入与重置交互；宿主只开放少量现有 Markdown 命令，不移植全局监听或整套配置。`workbench.local_view.writing_shortcuts` 只登记本地展示例外；授权格式命令沿用 `markdown_format_v1`。

## 复现与边界

```powershell
$env:MOSAICMIND_CHROMIUM = 'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'
node scripts/check-markdown-shortcuts.mjs
node scripts/check-markdown-line-focus.mjs
npm test
npm run test:integration
npm run typecheck
npm run lint
npm run build
python scripts/mcp-capabilities.py --check
```

- 浏览器 **17 项**通过、浏览器错误 **0**，覆盖标准输入、520px 兼容输入、即时编辑原生投影；默认键、键盘焦点、冲突和保留键拒绝、取消、重绑、禁用和复用、偏好重载、恢复、撤销、原查找和模拟组合输入。证据 `docs/audit/markdown-shortcuts-1795351570699/`。
- 行聚焦浏览器回归 **24 项**通过：`docs/audit/markdown-line-focus-1795351585044/`。快捷键设置测试覆盖旧值回退、重复配置、重载和输入保护。
- 全量测试 **1,442 项**、集成测试 **132 项**通过，类型、lint、生产构建及能力矩阵校验通过：`docs/audit/markdown-shortcuts-engineering-20261122204810/`。
- 未重跑原生 Tauri/WebView2、真实中文输入法、实体读屏、macOS 或非美式实体键盘。
