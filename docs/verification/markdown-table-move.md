# T02：Markdown 表格手动移动行列

## 已接入：拖动、菜单与工具

- 可写分栏的顶层 GFM 表格：打开「行列操作」，点击单元格或用键盘选行列，再用「上移行／下移行」「左移列／右移列」。表头不可移动；越界按钮不可用。受保护的原文、候选输入、过期快照和待应用面板沿既有写入防护，不抢写。
- `move_row` / `move_column` 的 `from`、`to` 是移动前与移动后的最终零基索引；第 0 行是表头，数据从 1 开始。数据行保留完整物理行；列位移连同表头、对齐分隔单元及各数据格移动。按生产 GFM 解析器给出的单元格边界取原始片段，不用裸 `|` 拆正文，也不序列化 AST。分隔行的语法独立校验。重解析比对形状、内容与对齐，拒绝不保真的重排；缺格可以保真移动整行，但不能移动列，额外格仍由原范围保护拒绝。
- 表外不改，CRLF 及 BOM 保留；相同位置不提交（外部工具返回结构化 `invalid_arguments`，无新回执）。每次动作一笔编辑器事务与一次撤销，复用原保存协议。
- AI/MCP：独立 `markdown_table_move_v1`，沿用 `markdown_tables_v1` 及 `notes_read` 固定活动原文，需 `read + draft_read + edit`；写入及原操作回执沿 `notes_patch`、`operations_get/cancel/retry`。原 `markdown_table_v1` 和排序 schema 不变，新增描述符单独固定。焦点与选中位置不暴露为外部工具，外部调用用最终索引；产品负责人在独立窗口控制有实际需求时复查。
- **拖动入口**：悬停数据行时左侧显示抓手（宽表先回到最左侧），悬停表头时上方显示列抓手。按住后移动到同表另一行或列，落点线指示最终位置；宽表可用横向滚轮或触控板滚动，不自动滚边。仅松手确认；`Esc`、失焦、离开窗口、对象消失或预览切换均不提交；过期快照由原 handler 拒绝。阅读模式不出现抓手；键盘和触控继续用「行列操作」。
- 行列拖动借鉴待办中固定的 Cherry 0.11.13 交互（提交 `3a5868d51ce28634cafbf4259e4ff6e3eb36fb57`，Apache-2.0）；指针捕获与取消沿仓内图片拖宽模式，写入继续复用本 planner，未引入上游源码或依赖。MCP 不模拟拖动：这是本地手势层，替代入口为 `markdown_table_move_v1` 的最终索引；验收人为产品负责人，只有出现经授权的独立窗口手势需求时复查。

## 验收入口

```powershell
npx vitest run src/editor/markdownTableMove.test.ts src/application/markdownTableMoveTool.test.ts src/application/markdownTableTool.test.ts src/application/v1ContractGolden.test.ts
$env:MOSAICMIND_BROWSER_NODE_MODULES = "$PWD/docs/audit/browser-runtime/node_modules"
node scripts/check-cherry-workbench.mjs --table-move-only
# 预期非零：注入「列移动未带走对齐」错误，原文对齐断言必须失败。
node scripts/check-cherry-workbench.mjs --table-move-only --table-move-negative-control
# 预期非零：拖动把落点误传为起点，预览能显示但松手后的原文断言必须失败。
node scripts/check-cherry-workbench.mjs --table-move-only --table-drag-negative-control
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/run-markdown-chart-desktop.ps1 -Scenario table-move
```

## 菜单与工具首轮验收

- 类型、lint、生产构建通过；Vitest **1332 项**通过，旧 v1 与已有表格 schema 黄金测试未改。覆盖跨位首末往返、单行/列边界、缺格/额外格、转义竖线、代码跨度、BOM/CRLF、授权不足、取消、未来/过期版本和原回执重试。
- 隔离 Edge：T02 **13 项**，T01 就地操作 **37 项**、原可视表格 **42 项**通过；标准/兼容输入、深浅色、560px 窄窗、键盘、重复表与精确撤销。移除对齐位移的负向夹具在目标断言失败（预期）。T02 截图 `docs/audit/cherry-workbench-1795168844881/`，回归与负例日志在 `docs/audit/t02-checks/`。
- 独立 appId Release/WebView2 + SDK **36 项**通过、正常关闭重启 **5 项**通过，控制台无错误；验证 UI 移行、工具跨位移列、对齐同步、原回执及 SQLite 回读。两次退出无强退，证据在 `docs/audit/cherry-table-move-desktop-20261120180115/`。
- 首轮未验拖动、真实 IME 候选窗、读屏及真实模型交互。本轮未复跑完整 Cherry 浏览器套件，原[局部模糊像素断言](markdown-visual-tables.md#分栏行列操作t01)仍不记通过。

## 拖动续测（2026-11-20）

- 类型、lint、生产构建及 Windows Release 构建通过；Vitest 147 个文件、1332 项通过；MCP 能力清单生成检查通过。未改工具 schema、授权与保存协议。
- 隔离 Edge：T02 **31 项**、T01 **37 项**、可视表格 **42 项**通过。覆盖两种输入链、深浅色、560px 窄窗横向滚动、强制色和减少动效模拟、两张相同表、过期快照、待应用面板、表头／同位／表外拒绝和 `Esc`。拖动错用起点、列对齐不随动的两个负例分别在对应原文断言失败（预期）。T02 截图与断言：`docs/audit/cherry-workbench-1795170790840/`；负例日志：`docs/audit/t02-drag-checks/`。
- 完整 Cherry 浏览器链路仍在既有局部模糊像素断言失败（`29.44 → 19.24`，`docs/audit/cherry-workbench-1795170416521/failure.json`）；不计通过，也不以表格专项代替。
- 独立 appId 的 Release WebView2 **39 项**通过，正常关闭后重启 **5 项**通过；验证拖中原文不变、松手固定移行、单次精确撤销，以及既有 SDK 跨列移动、原回执和 SQLite 重启回读。两次关闭无强退。结果及截图：`docs/audit/cherry-table-move-desktop-20261120182841/`。
- 真人 IME 候选窗、实机触控板与读屏需要人工环境，本轮未运行；未运行真实模型会话，SDK 工具回归不替代它。
