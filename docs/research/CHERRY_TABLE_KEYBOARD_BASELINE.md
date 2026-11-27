# Cherry 连续单元格编辑：原版基线与待确认方案

**2026-11-26 · 原版与实施前宿主的基线，保留当时的观察。** 方案随后获用户确认并实施；[当前实现与验收](../verification/markdown-table-cell-inline.md#连续键盘编辑)另记。 本项来自[差距复核](CHERRY_FEATURE_GAPS_2026-11-26.md)，按[对标实施与验收](CHERRY_IMPLEMENTATION_BACKLOG.md#对标实施与验收)先确定可见差异。

## 固定基线

- 上游提交 `3a5868d51ce28634cafbf4259e4ff6e3eb36fb57`；npm 发布元数据 `gitHead` 一致。使用独立 `@cherry-markdown/milkdown@0.0.2`（Apache-2.0）及其原样样式，配套 `@milkdown/kit@7.21.3`、`cherry-markdown@0.11.13`。普通表使用默认可写配置；图表表显式注入上游 `echarts`、`tableChart`，测试用 `echarts@6.0.0`。这不是 Cherry 基础库的分栏预览，也不使用桌面客户端。
- 上游入口：`packages/milkdown/src/editor.ts` 注册 `cherryTableFocusPlugin` 与 Milkdown `tableBlockComponent.tableBlock`；`src/wysiwyg/table-focus.ts` 用 ProseMirror `posAtCoords` 定位点击，再更新原编辑器选区。原版依赖可写的 ProseMirror 节点和事务，没有独立的单格暂存输入框或应用/取消按钮。
- 浏览器：隔离 Edge Chromium，1200×760；上游对普通表和启用渲染器的图表表走 `e2e/table-editing.spec.ts` 的核心按键序列，并补测跨行和表首尾；重复中文表夹具用于两边的浅深色截图。未运行完整上游 demo/测试矩阵。

| 动作 | 原版实测 | MosaicMind 当前表现 | 状态 |
|---|---|---|---|
| `Tab` / `Shift+Tab` | 在表内按行顺序选中目标格文本；可跨行；按键本身不写 Markdown，后续输入直接替换目标格并更新 Markdown，能撤销该次输入 | 在输入框中，`Tab` 聚焦「应用」，不切格；在浮层之外，可用方向键选格并以 `Enter` / `F2` 打开 | 未对齐 |
| 首格 `Shift+Tab`、末格 `Tab` | 焦点分别离开编辑器到前后控件；不新增行，不改变 Markdown | 现有表格外层是单 Tab 停靠点，原位输入框走常规焦点顺序；不是 Milkdown 边界 | 未对齐 |
| 单击字形右侧后输入 | 光标落在点中的格内位置；`1` 后输入 `7` 得 `17`，不替换整格 | 点单元格时在原格覆盖现有 textarea；还没有把渲染字形点击位置映射到原始 Markdown 字符位置的契约 | 未对齐 |
| 修改后移动、撤销或取消 | 输入已进入编辑器文档；该流程没有单格 Apply/Cancel | 只有「应用」或 `Ctrl+Enter`/`Cmd+Enter` 才写正文；可取消，冲突时保留暂存供复制；合成 composition 中不应用 | 宿主差异，待批准 |

## 已批准的宿主适配方案（实施前提案）

不能直接接入原版单元格组件：它直接编辑 ProseMirror 文档，并用其选区及历史；在分栏中照搬会另建正文状态或绕过现有显式应用路径。建议**保留当前覆盖原格的输入框及应用/取消控件，不引入 Milkdown 到生产依赖**，只复用原版验证过的行序和选择语义。拟改变的交互如下：

- 在可写分栏、普通顶层 GFM 表、输入框确实持焦且没有未应用修改时，`Tab` / `Shift+Tab` 打开同一表中的后一格 / 前一格并选中原始输入值。不跨到下一张表、不增行；到表首尾不吞键，保留宿主焦点顺序。现有 **Tab 焦点模式**开启时不拦截 Tab。
- 有待应用修改时，Tab 不切格、不提交、不丢弃，仍可按现有焦点顺序访问应用/取消。保留 `Ctrl+Enter` 单格应用、`Esc` 取消；建议另加显式 `Ctrl+Shift+Enter`（macOS `Cmd+Shift+Enter`）「应用并前往下一格」供连续录入。先经现有 `set_cell` 成功提交一次，再在同会话的新预览中核验唯一目标并打开；失败或目标无法核验不跳格，不重放写入。到末格仅应用并按现有行为返回焦点。
- 输入法组合、只读、冲突或过期时不接管切格，也不触发应用。仍走固定意图、单次正文事务/撤销和原保存链。简单纯文本可尝试按点击位置设光标；遇到链接、转义、样式或 `<br>` 等无法确认一一对应的内容，保留既有定位，不根据渲染字符数猜源码偏移。合并表格、嵌套表格及链接/公式点击不扩权；已有图表实时联动作为回归，不扩大图表能力。
- 仍用 `markdown_tables_v1` / `notes_read` 定位、用 `markdown_table_v1` `set_cell` 写入；不从外部接管键盘或读取未应用文本。沿用 `note.table_cell_ui.stage` 的宿主例外。若批准实施，再同步覆盖记录并验证同一文档/会话、冲突、幂等和 UI 同步；冻结 schema 不变。

## 证据与下一步

- 上游：`docs/audit/cherry-gap-2026-11-26/milkdown-browser/`。`upstream.log`、`upstream-chart.log` 和两份 `*observations.json`；两个配置均通过三段切格/替换、撤销、点击定位、两个跨行方向与两个表边，无控制台错误。`01–07` 是原版交互与浅深对照，`chart-` 为可选图表配置。首轮隔离宿主少 favicon 导致 404，修正后重跑，保留 `first-run*`。复现使用目录内固定 npm 锁文件：`node docs/audit/cherry-gap-2026-11-26/milkdown-browser/probe.mjs`，可加 `--chart`。
- 本项目：`node scripts/check-cherry-workbench.mjs --tables-only --table-cell-only`，28 项通过，浏览器错误 0；`docs/audit/cherry-workbench-1795669376428/` 含 `t03-inline-light.png`、`t03-inline-dark-compatible.png`、冲突保留及 `results.json`。加 `--table-cell-pending-negative` 后，只在隔离 harness 去掉保护，按预期在「待应用时应禁止切模式」断言失败；`docs/audit/cherry-workbench-1795669605316/failure.json`。
- 定向 Vitest：`npm test -- src/editor/cherry/markdownTables.test.tsx src/editor/MarkdownPreview.test.tsx`，2 个文件、22 项通过，日志 `docs/audit/cherry-gap-2026-11-26/milkdown-browser/mosaicmind-unit.log`。
- 用户已批准上述交互差异。实施验收须覆盖正反向/跨行/表首尾、重复表只改目标、应用一次撤销一次、取消无写入、兼容输入/只读/过期、并发后不跳格不覆盖、窄窗横向滚动及浅深/高对比/减少动效。隔离桌面、真人中文 IME、读屏及实际新行为暂未验；本轮浏览器检查不是新增功能验收。
