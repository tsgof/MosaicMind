# Markdown 可视表格多格粘贴

2026-11-18 · [Cherry 差距报告](../research/CHERRY_FEATURE_GAP_2026-11-18.md)续做。适用现有顶层 GFM 可视表格，无新正文格式或依赖。

- 聚焦左上角目标格后粘贴。读取这次粘贴事件的 `text/plain`，以制表符分列、LF/CRLF 分行，支持引号包裹、成对双引号和末尾空单元格；一列多行也可粘贴。空值清空对应格。不读取 HTML、不推断逗号分隔、不访问剪贴板 API。单格文本沿原生输入，IME 组字期间不接管粘贴。
- 目标可从表头或数据行开始。非矩形、含单元格内换行、超容量或超出现有行列时整块拒绝；不会自动扩大表格、截断或部分覆盖。复用 100 行/32 列/2,000 格、单格 8,192 UTF-16 和 262,144 UTF-16 限额。
- 粘贴后保留当前格焦点并显示暂存尺寸。暂存结果可继续编辑或放弃，应用前不写正文，沿既有关闭/保存保护和旧快照检查。应用按原表格序列化并验证形状：保留表头结构、列对齐、转义与 EOL；沿用单元格外侧空白规范化，表格以外原文不变；整批一次撤销。同内容不产生写入。

## AI / MCP

`markdown_table_paste_v1` 单独接收调用者提供的矩形 `cells`，不读取系统剪贴板。先用现有 `markdown_tables_v1` 和 `notes_read` 取得表格起点和固定原文；`row`、`column` 均从 0 起（0 行为表头）。需 `read + draft_read + edit`，核对会话/版本/revision，应用一个原文补丁；重复 operationId 返回原回执，过期的新操作不写。任务控制沿 `operations_get/cancel/retry`，不扩充冻结 `markdown_table_v1` action 枚举。

## 复现

```powershell
$env:MOSAICMIND_BROWSER_NODE_MODULES = "$PWD/docs/audit/browser-runtime/node_modules"
node scripts/check-cherry-workbench.mjs --table-paste-only
node scripts/check-cherry-workbench.mjs --table-paste-only --table-paste-negative-control
node scripts/check-cherry-workbench.mjs --tables-only
node scripts/check-cherry-workbench.mjs --table-sort-only
& scripts/run-markdown-chart-desktop.ps1 -Scenario paste
& scripts/run-checks.ps1
```

浏览器与 WebView2 使用合成 `ClipboardEvent`，不读写用户系统剪贴板。负例仅在隔离浏览器移除暂存数组写入，必须命中「精确四格且不改正文」断言。

## 实测

| 范围 | 结果与证据（`docs/audit/`） |
| --- | --- |
| Edge 专项 | 多格粘贴 14 项、原表格 42 项、排序 13 项通过，控制台错误 0。覆盖单格和合成 IME 回退、范围/列数负例、保留焦点、暂存关闭保护、过期拒绝、原文及一次撤销、560px 浅色容器。`cherry-workbench-1795000157467/`、`cherry-workbench-1794999996826/`、`cherry-workbench-1795000034381/`。 |
| 故障注入 | 移除真实暂存写入后命中精确四格断言。`cherry-workbench-1794999970851/failure.json`。 |
| 隔离 Release / WebView2 | 36 项、正常重启 6 项通过。合成粘贴事件、命名管道 SDK、原回执/过期拒绝、SQLite 原文回读及重启后表格渲染。`cherry-paste-desktop-20261118190533/`。 |
| 工程 | Vitest 1,293 项、仓储集成 131 项；类型、lint、生产构建、MCP 清单及冻结协议通过。覆盖 CRLF、双引号、空值、越界、容量、授权和取消。`checks-20261118-190816-56ee9bca/`。 |

未手验 Excel 等应用的真实系统剪贴板、真人中文 IME、物理 DPI、读屏或真实模型会话。未改 Rust 源码，原生侧运行隔离 Release 构建，未重跑 Rust 单测。
