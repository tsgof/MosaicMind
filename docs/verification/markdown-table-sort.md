# Markdown 可视表格排序

2026-11-18 · [Cherry 差距报告](../research/CHERRY_FEATURE_GAP_2026-11-18.md)续做。适用原可视表格的顶层 GFM、100 行/32 列/2,000 格/262,144 UTF-16 上限；至少两条数据行。未引入新的依赖或表格格式。

- 在可视表格中先选当前列，再按自然文本或十进制数字升序/降序。文本比较行内 Markdown 原文，使用宿主中文自然排序（例如 `A2` 在 `A10` 前）。数字模式精确比较有符号十进制，不把单位、千分位、指数或格式标记猜成数值。空白总在末尾；相同排序键保留原行相对顺序，表头不参与。
- 排序先在面板暂存，可继续改单元格或放弃；键盘排序保留焦点和当前列。关闭有未应用保护，过期快照和输入法组字时不写。按「应用到正文」复用一次原文事务和一次撤销，不额外触发保存。净顺序不变时不写入。
- 仅排序时直接重排原始数据行，保留表头、分隔行、缩进、行尾空白、转义及 CRLF；混合修改继续用原可视表格的局部表格序列化。重新解析校验形状与排序结果，文档其余原文不变。

## AI / MCP

`markdown_table_sort_v1` 是独立工具。先以 `markdown_tables_v1`、`notes_read` 获取活动表格起点和固定原文；排序需 `read + draft_read + edit`，只对活动会话、版本及 revision 生效。排序仅写一个表格范围，重复 operationId 返回原回执，不同操作的过期快照拒绝；任务控制仍用 `operations_get/cancel/retry`。冻结的 `markdown_table_v1` action 枚举和工具描述不变。

## 复现

```powershell
$env:MOSAICMIND_BROWSER_NODE_MODULES = "$PWD/docs/audit/browser-runtime/node_modules"
node scripts/check-cherry-workbench.mjs --table-sort-only
node scripts/check-cherry-workbench.mjs --table-sort-only --table-sort-negative-control
node scripts/check-cherry-workbench.mjs --tables-only
& scripts/run-markdown-chart-desktop.ps1 -Scenario sort
& scripts/run-checks.ps1
```

负例仅在隔离浏览器中禁用实际比较器，必须命中「表格面板确实暂存了正确行顺序但正文未写」断言。独立 WebView2 fixture 使用合成库和专属 appId，关闭及重启前后核验身份与存储路径。

## 实测

| 范围 | 结果与证据（`docs/audit/`） |
| --- | --- |
| Edge 专项 | 排序 13 项、原可视表格 42 项通过，控制台错误 0。覆盖键盘回焦和选中列、待应用保护、过期拒绝、560px 浅色容器、精确原文、一次撤销及 MCP 回执。`cherry-workbench-1794997962009/`、`cherry-workbench-1794998066877/`。 |
| 负例 | 禁用排序比较器命中暂存行序断言；既有管道转义、焦点回归两个负例仍命中各自断言。`cherry-workbench-1794997978467/`、`cherry-workbench-1794998085457/`、`cherry-workbench-1794998103373/`。 |
| 隔离 Release / WebView2 | 36 项通过、正常重启 6 项通过。真实 SDK discovery、精确原文与一次撤销、幂等与过期拒绝、合成 SQLite 及重启后排序一致。`cherry-sort-desktop-20261118183303/`。 |
| 工程 | 9 项检查通过，含 Vitest 1,289 项、仓储集成 131 项、类型、lint、生产构建、MCP 清单及冻结协议。含符号、小数、大整数、稳定并列、CRLF 和权限/取消。`checks-20261118-183202-f1cddb3c/`。 |

未重验真人中文 IME、读屏、物理 DPI 或真实模型会话；未更改 Rust 源码，原生侧使用隔离 Release 编译并运行，未重跑 Rust 单测。
