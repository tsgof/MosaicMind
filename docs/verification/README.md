# 功能规则与验收索引

先读 [STATUS](../STATUS.md)，本目录按任务查阅；其他文档见[项目文档目录](../README.md)。工程通过不等于桌面/人工/模型会话通过；原始证据只在忽略的 docs/audit，报告路径可能是历史位置。

| 任务 | 规则与证据 |
|---|---|
| 公共工作台、文件、副本、有损转换 | [工作台](workbench-file-workflow.md) |
| Markdown 即时行为与两条输入通道 | [统一规则与历史验证](markdown-live-editing.md)，含[中文兼容输入修复](markdown-live-editing.md#markdown-native-live-fix) |
| Markdown 格式转换导出 | [格式范围、授权与验证](markdown-conversion-export.md) |
| Markdown 关闭/性能/内存归因 | [合并记录](markdown-performance.md)：关闭与大文档 → 内存 → 输入/解析 → 长段；各节保留原结果 JSON |
| 独立导图功能/交互/导出 | [统一参考](mindmap.md) |
| 导图备份、搜索、版本恢复 | [v3 备份](mindmap-backup-v3.md)、[图内搜索](mindmap-search.md)、[历史](mindmap-history.md) |
| 导图性能与可访问性 | [合并记录](mindmap-performance.md)：前阶段与最终续测各保留对应结果 JSON；旧样本不作当前基线 |
| AI/MCP | [最新验证及历史边界](../mcp/verification.md)、[接入复现](../mcp/clients.md)；覆盖数以 STATUS/生成矩阵为准 |
| 桌面脚本、故障/性能/迁移回归 | [回归手册](regression.md) |
| D02 已取消的历史调查 | [既有验证记录](d02-startup.md)；取消不代表根因已确认或验收通过 |
| D03 原生测试环境 | [本轮结果与限制](d03-native.md) |
| D04 关闭保护 | [进展与待验](d04-close.md) |
| 人工待验 | [操作与结果表](manual-acceptance.md)、[原百度 IME 记录](ime-20261018.md) |
| 历史清理/证据恢复 | [恢复记录](maintenance.md)，日常不读归档 |

## T14 冻结依据

- acceptance-matrix.json：原始 54 项（40 通过/1 失败/13 待验），不改写；G01 后续解决见工作台报告。
- verification-summary.json：原结论与执行边界，releaseReady=false。
- performance-summary.json：完整慢样本与失败口径；package-final-result.json：程序/安装包哈希及未安装、未签名事实。
- t14-checks.json：原八项工程检查；checks.json：2026-10-19 整理工程检查，均不代表当前 Full 或重跑桌面。

冻结记录的旧 docs/audit 路径按 maintenance 中恢复说明提取；不能为补齐链接改写旧失败结论。后续只更新对应专题和当前结论，不继续叠加重复阶段报告。
