# 功能规则与验收索引

先读 [STATUS](../STATUS.md)，本目录按任务查阅；其他文档见[项目文档目录](../README.md)。工程通过不等于桌面/人工/模型会话通过；原始证据只在忽略的 docs/audit，报告路径可能是历史位置。

| 任务 | 规则与证据 |
|---|---|
| 公共工作台、文件、副本、有损转换 | [工作台](workbench-file-workflow.md) |
| 工作台 UI：分栏焦点、专注写作、章节路径、阅读预设、命令面板 | [P0–P2 实现与验收](ui-workbench.md) |
| Markdown 新写作栏（隔离候选，不替代默认） | [对照入口、工具边界及验证](markdown-writing-prototype.md) |
| Cherry / Markdown 正文、会话、保存、恢复、版本与附件 | [当前集成与验证](cherry-document-subsystem.md)；背景/底板/柔光以[统一阅读增强](markdown-reading-enhancement.md)为当前规则 |
| Markdown 四模式、阅读查找、代码复制和对象入口 | [范围、MCP 与专项验收](markdown-object-actions.md) |
| 输入 `#` 创建标题时预览闪动 | [状态栏布局修复与逐帧回归](markdown-heading-input.md) |
| 正文自适应柔光玻璃 | [产品实现、v3 兼容、浏览器/隔离桌面与人工待验](adaptive-glass.md)；[独立选型实验](glass-material-evaluation.md)不作为产品通过证据 |
| Markdown 即时行为与两条输入通道 | [当前规则与历史摘要](markdown-live-editing.md)，含[中文兼容输入修复](markdown-live-editing.md#markdown-native-live-fix) |
| Markdown 格式转换导出 | [格式范围、授权与验证](markdown-conversion-export.md) |
| Markdown 可视表格与 AI/MCP | [原文范围、事务、限制与验证](markdown-visual-tables.md) |
| Markdown 图片调整与 AI/MCP | [尺寸/对齐、资源/导出边界与验证](markdown-image-adjustment.md) |
| Markdown 正文图片查看 | [授权、缩放和验证](markdown-image-viewer.md) |
| Word／网页富内容粘贴与 AI/MCP | [转换、原文事务、安全与验证](markdown-rich-paste.md) |
| Cherry 自动目录与 AI/MCP | [目录语法、定位、撤销与验证](markdown-auto-toc.md) |
| Markdown 预览标题编号 | [本机偏好、原文边界与验收](markdown-preview-heading-numbers.md) |
| 文档左侧快速导航、书签与 AI/MCP | [交互、位置校验、持久化/备份及实测](quick-navigation.md) |
| Markdown 关闭/性能/内存归因 | [历史摘要](markdown-performance.md)：保留四轮结果 JSON 与旧锚点；完整旧稿按维护记录恢复。Cherry/CM 本轮同机 A/B 见[渲染性能](rendering-performance.md)：100k P95 低于 50ms、1MiB 热打开低于 2000ms；1MiB 多段输入仍明显延迟 |
| 独立导图功能/交互/导出 | [统一参考](mindmap.md) |
| 导图备份、搜索、版本恢复 | [v3 备份](mindmap-backup-v3.md)、[图内搜索](mindmap-search.md)、[历史](mindmap-history.md) |
| 导图性能与可访问性 | [合并记录](mindmap-performance.md)：前阶段与最终续测各保留对应结果 JSON；旧样本不作当前基线 |
| AI/MCP | [最新验证及历史边界](../mcp/verification.md)、[接入复现](../mcp/clients.md)；覆盖数以 STATUS/生成矩阵为准 |
| 桌面脚本、故障/性能/迁移回归 | [回归手册](regression.md) |
| D02 已取消的历史调查 | [取消结论与证据](d02-startup.md)；不继续执行旧计划，取消不代表验收通过 |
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

- 新增 [Drawnix 图示白板](whiteboards.md)：独立格式/资源/保存恢复、v4 备份、whiteboards_v1、真实浏览器和隔离桌面；未通过项保留待验。

绘制架构现状：[按收益收敛](vector-ui.md)、[逐项处置/证据](rendering-convergence.md)、[受控A/B数据](rendering-performance.md)。全量SVG实验记录仅保留为历史。
