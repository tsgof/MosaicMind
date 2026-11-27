# W02 · 源码查找：Cherry 对照与实施边界

2026-11-20 · **已接入右上浮层、全字、标准输入多选与有限正则。** 不改阅读查找、旧 TipTap 或保存协议。

## 固定基准

- Tencent Cherry Markdown **0.11.13**，`3a5868d51ce28634cafbf4259e4ff6e3eb36fb57` 的原发布基础库，不是 Cherry 桌面端／Milkdown。原版 `dist` JS/CSS、`zh_CN`、默认工具栏 `search`、`enableReplace: true`、`expandReplaceOnOpen: false`；独立 Edge，浅色分栏 1200×760、深色纯编辑 640×560。
- 结构／图标 `toolbars/searcher/panel-dom.js`，样式 `sass/components/searcher.scss`，入口 `toolbars/hooks/Search.js`，行为为 `SearcherPanel.js`、`SearcherBridge.js` 和 `search-utils.js`。源码仓库 Apache-2.0；隔离运行完整发布包；生产抽取原 `panel-dom.js`、原图标和编译后的 Searcher CSS。记录 Apache-2.0 版权；字体沿宿主，无第二套 Cherry/CodeMirror 或 Searcher 写入运行时。
- [可复跑探针](../../scripts/check-cherry-search-upstream.mjs)复用 [W01 的隔离启动器](../../scripts/cherry-upstream-browser.mjs)，验 tarball SHA-512、Edge PID/EXE/启动时间及独立 profile，只允许回环夹具网络。用合成正文，不访问 MosaicMind、系统剪贴板或真实数据。

```powershell
npm pack cherry-markdown@0.11.13 --pack-destination docs/audit
node scripts/check-cherry-search-upstream.mjs docs/audit/cherry-markdown-0.11.13.tgz
# 这里应因上游零宽装饰错误退出非零；不是产品负例
node scripts/check-cherry-search-upstream.mjs docs/audit/cherry-markdown-0.11.13.tgz --zero-width-negative
```

## 动作对照

| Cherry 0.11.13 动作／结果 | MosaicMind 入口／结果 | 证据与状态 |
|---|---|---|
| 工具栏/Ctrl+F 开右上浮层，首行展开箭头、查找／清空、`Aa`、`ab`、`.*`、计数、前后；Ctrl+H 展开替换行并聚焦 | 复用实际结构、图标、配色和顺序，常规源码栏宽度为 438px、距右上 16px，浮层不占正文行高。窄分栏内保留顺序并换行；再次点击工具栏或在面板内 Ctrl+F 可关闭 | 上游 `01`、`07–09`、`13`；本地 `w02-split-light-*`、`w02-source-dark-*` 和窄分栏截图；常规布局已对照 |
| `ab` 切全字，`Aa` 独立切大小写；在夹具中 `cat` 普通 10 项、全字 7 项、叠加大小写 6 项。独立「中文」因 ASCII `\b` 无命中 | 使用 CodeMirror Unicode 字符边界；`cat` 紧挨汉字不算全字，因此全字 5 项、叠加大小写 4 项。`中文` 只匹配独立那处；不做中文分词。普通字面搜索与范围保持精确、不重叠 | 上游 `02–06`；本地双输入、Unicode、同文档更新专项；明确宿主差异 |
| 「选中全部匹配」在替换行末；0 项禁用；成功后关面板、回正文，选区修改不直接写原文 | 可编辑标准输入建立真实多选区，之后输入可一次撤销，最多 1000；超限、只读或兼容输入不部分选择。兼容输入继续查找／替换，未自动更换模式 | 上游 `08–12`；本地合成浏览器及隔离 WebView2 标准／兼容路径；宿主限制 |
| `.*` 默认关；正则 `编号$1` 按字面替换；无效模式与无结果混同，零宽报错，快速确认可使用旧命中 | 保持默认字面及 `$1` 按字面替换。正则独立 Worker，非法／零宽／超限／超时报明原因；重算先撤掉旧动作，完成后核对原查询和文档，替换一笔正文撤销 | 上游 `13–16`、`18–19`；本地 stale 负例、系统隔离及 Worker 超时；不复刻上游错误 |
| 查找 Enter 下一项，Shift+Enter 上一项；Esc 先清空后关闭 | 前后按钮可用；查找 Enter 下一项、替换 Enter 替当前，Shift+Enter 保留换行。Esc 关闭并回实际正文，合成候选期间不接管。保留多行 textarea 与旧单次撤销 | 上游 `07`、`17`；本地多行／撤销、兼容焦点与合成 composition；明确键盘差异 |

## 实施边界

- 用户优先要求 Cherry 原版布局；只移植 UI 和可见行为，不接原 `SearcherPanel` 的旧匹配缓存、分次写回、内部编辑器或第二正文权威。阅读、旧 TipTap、存储协议未改。替换、全部替换、撤销沿活动编辑器的原文事务；不新增保存入口。
- 正则使用 JavaScript Unicode `u` 和选配忽略大小写，单次限 262144 UTF-16 原文、512 UTF-16 模式、10000 命中和 750ms Worker 墙钟时间，超限拒绝而不是部分应用。零宽出现即拒绝这一查询。改变模式／查询／正文或关闭时取消旧计算，重新校验结果。捕获组不插值；清空替换字段仍可显式删除匹配。
- `markdown_search_v1` 是独立 schema，只读固定草稿并分页返回原始 UTF-16 坐标与会话版本 ID，界面和 MCP 使用相同字面查找与正则 Worker；不暴露用户正在输入的查找词、选区或光标。外部写入按 `notes_patch` 送显式原文补丁，沿权限、冲突、取消与原回执；不增冻结 v1 枚举。限制、替代入口、验收责任见 `note.source_search`。

## 本项目专项入口

```powershell
node scripts/check-cherry-workbench.mjs --source-search-only
node scripts/check-cherry-workbench.mjs --source-search-only --source-search-stale-negative
powershell -ExecutionPolicy Bypass -File scripts/run-markdown-chart-desktop.ps1 -Scenario source-search
npm test -- src/application/markdownSearchTool.test.ts src/editor/MarkdownInteractions.resources-and-search.test.tsx src/editor/MarkdownInteractions.native-input.test.tsx src/editor/MarkdownInteractions.settings-and-live.test.tsx
```

负例只在隔离浏览器移除旧结果失效保护，预期在「同计数的新查询不能借旧结果写」失败。隔离桌面脚本确认应用身份，覆盖双输入、真实 SQLite 保存及正常重启；不启动用户安装实例。

## 本轮证据

- 上游 17 条观察、浏览器错误 0；`docs/audit/cherry-search-upstream-1795178918711/`。零宽负例在 CodeMirror 底层 `Mark decorations may not be empty` 上失败，`docs/audit/cherry-search-upstream-1795178795085/observations.json`；未将其当作通过。
- 本项目既有源码查找/兼容输入/模式/富粘贴：4 文件 34 项通过。W01 上游探针改为共享启动器后仍记录 22 条观察、错误 0，`docs/audit/cherry-paste-upstream-1795178930829/`。脚本语法、Prettier 和 `git diff --check` 通过。
- 本项目浏览器 29 项通过、控制台错误 0（`docs/audit/cherry-workbench-1795182013979/`）；移除失效守卫后，同计数查询的陈旧替换断言按预期拒绝（`docs/audit/cherry-workbench-1795182033169/failure.json`）。W01 富粘贴回归 59 项通过。
- 最终隔离 WebView2 Release：12 项交互／身份／SQLite 检查、4 项重启检查；两次正常关闭、控制台错误 0，`docs/audit/cherry-source-search-desktop-20261120213825/`。包含生产 Worker 和原文保存；不是实际外部 SDK 或模型会话。
- 前端最终全套 148 文件、1335 项通过；typecheck、lint、写作契约、MCP 矩阵、生产构建和既有生产 Worker 检查通过。全套早轮曾因导出测试超时和未同步的新面板／发现计数断言失败，保留日志；最终结果见 docs/audit/w02-engineering-20261120213414/npm-test-verified.log。
- 真实中文 IME、读屏、物理 DPI、外部 SDK 与跨进程模型会话仍待人工或独立宿主验收。T5/T8/T12/T14 旧驱动已同步新入口并做脚本静态检查，未重跑它们各自完整的系统剪贴板、OS 对话框或长稳夹具；本轮隔离 Release 只覆盖上面列出的 W02 路径。

## 2026-11-26 桌面复验

- 复现旧断言：诊断记录 `docs/audit/cherry-source-search-desktop-20261126233414/w02-native-replace.json`。正则替换后的完整编辑器正文与期望逐字相同；有折叠结构时，兼容 textarea 只显示当前源码块，本夹具范围为 `[8, 73)`，并非全文。上一轮把投影与全文比较造成误报。
- 验收脚本现在分别按固定夹具检查完整 Markdown、兼容输入框的源码区间及其中的替换结果，保留 Worker、焦点返回和真实 SQLite 断言。重启复验完整原文与当前块，并确认不会复开查找面板。没有改产品逻辑或保存协议。
- 隔离 WebView2 Release 首次 **13 项**、重启 **5 项**通过，两次正常关闭，控制台错误 0。结果、截图和两阶段原文/回显对照：`docs/audit/cherry-source-search-desktop-20261126233715/`。
- 同轮 4 个定向测试文件、30 项通过，浏览器 29 项通过；移除陈旧结果保护的负例在预期断言失败。证据：`docs/audit/w02-continuation-unit.log`、`docs/audit/cherry-workbench-1795707274316/`、`docs/audit/cherry-workbench-1795707458304/`。本轮仅改验收脚本和文档，没有重跑全量工程、真实 IME、读屏或正式发布验收。

## 2026-11-27 重复查找

在源码或分栏正文内，`Ctrl+G` 或 `F3` 查找下一处，`Ctrl+Shift+G` 或 `Shift+F3` 查找上一处（Mac 对应 `⌘`）。从文末／文首循环，无匹配则保留当前位置；可浏览折叠区中的命中。不修改正文、草稿版本或保存，也不接管查找输入框、阅读区或组合输入。`Ctrl+Alt+G` 仍独立跳行。

| 固定 Cherry 0.11.13 | MosaicMind | 状态 |
|---|---|---|
| 无查询时打开默认底部 CodeMirror 面板。 | 打开现有 Cherry 浮层并聚焦查询词；不增加第二套界面。 | 用户批准的界面差异，见[基线](../research/CHERRY_FEATURE_GAPS_2026-11-26.md#重复查找已接入)与 `repeat-*-fallback.png`。 |
| 已有查询，从正文向前／向后移动，面板关闭后仍可用；在 Cherry 查询框内不切换。 | 双输入复用本机查询和单选区。字面匹配复用 CodeMirror，正则沿现有 Worker 预算，结果须与当前文档、选区、焦点及查询一致。 | 行为对照，见 `repeat-*-wrap.png`、`repeat-*-regex.png`。 |

只增加本机导航，不开放按键、窗口焦点或选区给外部调用者；现有 `markdown_search_v1` 仍以调用者提供的查询扫描授权快照，参见 [MCP 覆盖边界](../mcp/verification.md)。复验沿用[本项目专项入口](#本项目专项入口)。

- 固定原版 10 个观察点通过：`docs/audit/cherry-find-next-upstream-1795752333659/`。隔离浏览器 W02 57 项、快捷键回归 106 项通过，控制台错误 0：`docs/audit/cherry-workbench-1795752552299/`、`docs/audit/markdown-shortcuts-1795752552374/`。陈旧查询负例在预期断言失败：`docs/audit/cherry-workbench-1795752429732/failure.json`。
- 独立 Windows WebView2 Release 首次 24 项、重启 5 项，控制台错误 0：`docs/audit/cherry-source-search-desktop-20261127121327/`。上一轮已通过新快捷键检查，但既有撤销保留多选导致输入切换被拦住；用原有 Esc 收起多选后重跑，不改变保护规则。
- 默认工程检查 9/9 项通过，单测 1,630 项、集成 139 项：`docs/audit/checks-20261127-121039-8deac491/`。无 Rust 业务改动，未跑 Rust lib 全量、真人 IME、真实读屏、物理 DPI 或 macOS 实机；本轮未发布。

### F3 键位复验

向[原版脚本](../../scripts/check-cherry-find-next-baseline.mjs)传入固定包路径及 `--f3`，确认原版无查询时打开底部默认面板，有查询时前后导航，在 Cherry 查找输入框内不导航。产品复用 `Ctrl+G` 已批准的浮层和同一查找命令；兼容输入桥将 `F3` 转发给宿主键位。没有新增工具或窗口权限。

- 原版 10 个观察点通过，`docs/audit/cherry-find-f3-upstream-1795753235678/`。
- 浏览器 W02 89 项通过，覆盖两种输入、源码／分栏、前后循环、查找框焦点、组合输入、折叠、正则和无匹配，`docs/audit/cherry-workbench-1795753297632/`。既有陈旧正则替换负例仍按预期失败。
- 独立 Windows WebView2 Release 首次 36 项、重启 5 项通过，控制台错误 0：`docs/audit/cherry-source-search-desktop-20261127122222/`。默认工程检查 9/9 项通过：`docs/audit/checks-20261127-122442-e28feeb1/`。未验真人 IME、读屏、物理 DPI 或 macOS 实机。
