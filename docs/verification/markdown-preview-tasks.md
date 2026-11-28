# Markdown 分栏任务勾选

2026-11-18 · [Cherry 差距报告](../research/CHERRY_FEATURE_GAP_2026-11-18.md)续做。

- 分栏预览原生复选框支持鼠标和键盘；用任务文字区分控件，勾选后焦点仍在该项。阅读、冻结、超过 262,144 UTF-16 单元的文档以及仅渲染/导出入口保持只读。即时编辑沿原入口，无第二份任务状态。
- 生产 GFM AST 识别任务，按原始 UTF-16 精确定位已核实的标记；代码、转义普通文本、无法精确定位或未渲染的扩展块不作任务处理。支持可定位的有序与嵌套任务、CRLF、非 BMP 字符。不 stringify 正文。复用现有 remark-gfm 4.0.1（MIT，随锁文件）和原 Markdown 编辑事务，无新增依赖。
- 活动会话、预览版本、组合输入、弹窗、冻结及关闭状态均在执行时重新检查；过期预览不落笔。只替换 `[ ]`/`[x]`/`[X]` 中的一个字符，一次原文事务、一次撤销，不绕过保存和恢复协调器。
- 分栏等待解析时保留已显示的对象控件及任务框，避免无关布局闪动；编辑入口仍绑定显示版本，过期写入被拒绝。浏览器专项记录勾选期间的 DOM 移除，覆盖表格和 Mermaid 控件以及任务焦点。

## AI / MCP

`markdown_tasks_v1` 读固定活动快照，每页 64 项，需要 `read + draft_read`；返回会话/版本绑定 ID、任务项和标记位置及状态。`markdown_task_set_v1` 使用相同快照、完整原文和目标布尔值，另需 `edit`，沿 `notes_patch` 转发原 operationId。不同操作的过期快照不写，合法重试返回原回执；任务正文增删用 `notes_patch`，结果、取消及重试仍用 `operations_get/cancel/retry`。不改旧 v1 schema 或 Action 枚举。

## 复现

```powershell
$env:MOSAICMIND_BROWSER_NODE_MODULES = "$PWD/docs/audit/browser-runtime/node_modules"
node scripts/check-cherry-workbench.mjs --tasks-only
node scripts/check-cherry-workbench.mjs --tasks-only --tasks-negative-control
& scripts/run-markdown-chart-desktop.ps1 -Scenario tasks
& scripts/run-checks.ps1
```

负例只在隔离浏览器中禁用复选框的实际原文补丁，须命中「键盘只修改目标标记」的断言；环境启动或拦截配置错误不算通过。

## 实测

| 范围 | 结果与证据（`docs/audit/`） |
| --- | --- |
| Edge 专项 | 13 项通过，错误 0。键盘、回焦、严格原文及一步撤销；阅读、冻结、过期、合成组合输入负例；进程内 MCP 精确定位与 UI 同步。`cherry-workbench-1794997151861/`。 |
| 故障注入 | 禁用实际原文补丁后命中键盘标记原文断言。`cherry-workbench-1794997037972/failure.json`。 |
| 隔离 Release / WebView2 | 34 项通过、正常重启 6 项通过，错误 0。含真实鼠标、兼容输入、命名管道 MCP、原回执和过期拒绝、合成 SQLite 回读与重启后的勾选状态。`cherry-tasks-desktop-20261118181951/`。 |
| 工程 | Vitest 1,285 项、仓储集成 131 项通过；类型、lint、生产构建与 MCP 清单通过。含 CRLF、嵌套/有序、非 BMP、代码/转义、固定快照分页、权限与取消。全量 Vitest 有一条 worker 退出超时警告，测试退出码仍为 0。`checks-20261118-181843-e00d69bb/`。Cherry 通用浏览器回归 391 项通过：`cherry-workbench-1794997168802/`。 |

未重验真人中文 IME、物理 DPI、系统读屏及真实模型会话；合成输入和 SDK 调用不替代人工或正式模型验收。
