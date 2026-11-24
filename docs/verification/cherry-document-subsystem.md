# Cherry / Markdown 文档子系统

2026-11-10，D43。六条工程链路已实现，最终 Full 与独立桌面编辑重开、恢复、历史验证通过。原桌面/人工发布阻断不因此解除。

## 当前实现边界

详见 [editor](cherry-document-subsystem.editor.md)。

## 工具栏与分栏增量（2026-11-10）

详见 [editor](cherry-document-subsystem.editor.md)。

## 文字与背景面板（2026-11-10）

详见 [editor](cherry-document-subsystem.editor.md)。

## 来源与商业分发

详见 [editor](cherry-document-subsystem.editor.md)。

## 验证记录

详见 [editor](cherry-document-subsystem.editor.md)。

## 中间失败与修正

详见 [editor](cherry-document-subsystem.editor.md)。

## 未完成目标

详见 [editor](cherry-document-subsystem.editor.md)。

## 待人工与专项验收

详见 [editor](cherry-document-subsystem.editor.md)。

## 标题背景覆盖修复（2026-11-12）

详见 [appearance](cherry-document-subsystem.appearance.md)。

## 文字/图片背景修复（2026-11-11）

详见 [appearance](cherry-document-subsystem.appearance.md)。

## 文字外围柔光（2026-11-11）

详见 [appearance](cherry-document-subsystem.appearance.md)。

## 半透明阅读底板（2026-11-11）

详见 [appearance](cherry-document-subsystem.appearance.md)。

## 草稿检查点额度修复（2026-11-24）

- 无未提交版本、固定保存意图、恢复暂停或待重试检查点时，关闭窗口不新建草稿检查点。
- 启动或打开「恢复草稿」核对时，仅清理旧版遗留的首代零编辑检查点：原文档未删除，身份、标题、正文和文本格式与库内记录完全一致，且记录没有未决提交、忽略标记或交接标记。清理仍受原生代次检查保护；其他记录和 64 会话额度不变。
- 保存前的检查点失败提示指向「恢复草稿」而非笼统归因磁盘权限；重试沿用原固定请求。可在隔离 Windows 上运行 `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/run-draft-checkpoint-capacity-desktop.ps1`，合成占满 64 会话的日志后验证阻塞、核对、重试与重启。测试不使用现用应用或真实库。

本轮隔离 Release/WebView2 通过容量、正常关闭与重启：62 份可核实的冗余记录清除，1 份未保存草稿、1 份原固定请求完整保留，重试后的正文从 SQLite 及重启界面核实，未新增关闭检查点。证据在 `docs/audit/draft-checkpoint-capacity-20261124124519/`。九项工程检查通过（前端 1560、仓储集成 132），原生草稿专项 14 项通过；全量 Rust 未通过，重跑分别遇到笔记历史和文档导出的 Windows 文件／暂存测试失败，未记为通过。
