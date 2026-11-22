# Cherry 交互待实现：表格与列表

返回[总索引与约束](CHERRY_IMPLEMENTATION_BACKLOG.md)。本轮核心目标：**用户看到哪一行、哪一列，就在哪儿操作**。保留现有面板作为多格输入、排序和批量暂存工作区；不再造一套表格模型。

## T01 表格行列就地菜单

**已接入 UI · 人工验收待补。** 可写分栏的顶层 GFM 表格，指针移到行列交界线时显示「＋」，直接插入。键盘插入、删除和对齐仍走表格旁的「行列操作」。原面板继续处理多格编辑及暂存。[验收与限制](../verification/markdown-visual-tables.md#分栏行列操作t01)。

- **借鉴** `C/toolbars/PreviewerBubble.js` 的表格事件分派；`C/utils/tableContentHandler.js` 的 `$drawSymbol`、`$drawMenu`、`$getMenuConfig`：贴着边界给插入提示，菜单标明操作行/列，悬停反馈作用范围。借位置、状态及文案；不用上游 DOM 顺序或文本匹配向源码寻址。
- **适配** [`MarkdownPreviewContent`](../../src/editor/MarkdownPreviewContent.tsx) 已带源码位置；用活动快照验证表、行、列，沿 [`planMarkdownTableEdits`](../../src/editor/markdownTables.ts) 和现有补丁入口。首期只在可写分栏开放，不改变阅读模式、即时模式源码投影或面板暂存。点击或键盘确认才提交；已经存在未应用的面板编辑时不抢写。只显示一个当前对象菜单，必有键盘可达入口，不把操作藏在悬停里。
- **验收** 两张相同表、窄窗宽表横向滚动、表头/分隔行保护、最后一列不可删除、只读/过期/候选中不写；原文表外逐字节不变，一次撤销恢复同一张表。用[可视表格专项](../verification/markdown-visual-tables.md)基线和现有冻结工具正反例；本项不发明第二份增删动作。

## T02 手工移动行或列

**已接入：拖动、菜单与 AI/MCP。** 在可写分栏中，悬停数据行或表头分别显示行／列拖动把手；「行列操作」菜单保留键盘及触控入口，外部工具可直接指定最终位置。与排序分开，[专项](../verification/markdown-table-move.md)记录原文边界与验收。

- **借鉴** `C/utils/tableContentHandler.js` 的 `$dragLine`、`$dragCol`、`$dragSymbol`：有明确拖动把手、跨越边界提示、放下才变更。不要照搬按 `|` 切分和重拼的实现，转义管道和代码跨度必须由本项目已有解析定位。
- **适配** 独立类型化 move 动作，约定目标索引是最终位置。数据行移动不碰表头或分隔线；列移动同时移动表头、对齐分隔单元与所有数据格；同位置是无变更。优先保持未移动行、非目标片段的原始 Markdown，遇不规则行且会丢内容则拒绝或显式降级。两种入口共享 planner 和固定快照；拖动只画落点，`Esc`、离开窗口、目标消失不提交。新增外部动作独立版本、不能往 `markdown_table_v1` 旧枚举塞值。
- **验收** 首末往返、索引前后移动、单行/单列边界、缺格和额外格、转义竖线/反引号、LF/CRLF、重复表、键盘替代、滚动拖动、过期和原快照回执；列移动后视觉对齐不串列，一次撤销恢复精确原文。MCP 正反例含越权、取消、重复原请求与 UI 同步。

## T03 单元格原位编辑与换行

**单元格原位输入与视觉换行已接入。** [T03 对照与专项](../verification/markdown-table-cell-inline.md)。可写分栏点格或用键盘进入原位覆盖层。Enter 和多行粘贴只改暂存；Ctrl+Enter 或 ✓ 应用为 `<br>`，Esc 或 × 取消。分栏和阅读显示换行，旧会话、冲突和未应用保护不变；仍用原 `set_cell`，Markdown 表格行不跨物理行。

## T04 按尺寸新建表格

**已接入 · [上游对照与专项验收](../verification/markdown-table-size.md)。** 生产写作栏「表格 → 新建表格」使用 `BubbleTable` 原版 9×9 网格，行数指数据行、另加表头。原两列「快速插表」和已有表格编辑入口保留。

- 网格按键与外点取消不写；确认后复用局部正文补丁，一次撤销，不移动被选文字。AI/MCP 用独立版本工具指定尺寸，不模拟网格点击。

## T05 普通列表项和任务文字就地编辑

**可写分栏已接入。** 点击原位输入，Ctrl+Enter 应用／Esc 取消，失焦不写回；顶层单行纯文字可改，格式、嵌套、多段与续项仍用源码。原勾选入口不变，另有独立版本 AI/MCP 工具。[上游对照与专项验收](../verification/markdown-list-inline.md)。上游 `C/toolbars/PreviewerBubble.js` 把满足条件的 `LI > P` 设为 `contenteditable`，`C/utils/listContentHandler.js` 失焦时转换局部 HTML，回车可续项；明确排除引用内列表，不能推断任意嵌套都可用。

- **借鉴** 激活当前项与清楚的反馈，不移植 DOM→HTML→Markdown 或失焦默认写入；让链接跳转、任务勾选和编辑文字各有入口。首期只支持固定位置的简单单段列表项，保护列表标记、任务勾选、缩进、行内语法和相邻项。复杂结构回源码，后续再考虑续项和跨项写入。沿用现有[任务映射](../verification/markdown-preview-tasks.md)的固定快照思路，不把改任务文字和切换状态并成同一动作。
- **验收** 普通/任务/编号列表、重复文本、带格式、引用/多段/嵌套拒绝、链接仍可用、中文候选、键盘取消和一次撤销；新增改文字能力有可验证的版本化 handler，不替代现有切换任务工具。

## T06 特殊表格与图表联动：按需，不阻塞首批

- **嵌套、脚注、HTML、合并格。** `C/utils/tableContentHandler.js` 有引用/脚注/HTML 源码定位分支，不等于组合已实测。`C/addons/advance/cherry-tapd-table-plugin.js` 用专用标记生成 `rowspan`/`colspan`，非标准 GFM。本项目继续以顶层 GFM 为首发范围。有真实引用/脚注用例再做 AST 支持，不放宽任意 HTML 或引入 TAPD 合并格式来凑功能数。
- **表格与图表联动。** 基础库可选 `C/addons/advance/cherry-table-echarts-plugin.js`，独立 Milkdown 有 `M/wysiwyg/table-chart-plugin.ts` 和更新节流测试。本项目已接入[数据快照插入](../verification/markdown-table-chart.md)及[按当前表显式重生成](../verification/markdown-table-chart-refresh.md)：选择相邻图、预览确认后只替换围栏正文。持久绑定、实时联动、ECharts／地图类型仍待需求，不默认双向同步或静默重写。
