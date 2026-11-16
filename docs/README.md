# 项目文档目录

先读根 [README](../README.md) 与 [STATUS](STATUS.md)，再按任务选择入口。当前代码和可运行测试决定事实；设计提案、历史验收和当前实现分别维护，不扫描历史归档。

## 日常开发

| 问题 | 唯一维护位置 |
|---|---|
| 当前能力、最新验证、发布阻断 | [STATUS](STATUS.md) |
| 模块定位、环境、启动和检查命令 | [DEVELOPMENT](DEVELOPMENT.md) |
| 原文、会话、保存、恢复、数据与安全不变量 | [CONTRACTS](CONTRACTS.md) |
| 多元文档处理瑞士军刀定位、八类能力、交互边界与后续需求 | [PRODUCT](PRODUCT.md)，能力范围见[产品矩阵](PRODUCT.md#多元文档能力范围) |
| 开发约定 | [AGENTS](../AGENTS.md) |

## 设计与实施

以下计划与 RFC 不表示功能已实现；任务状态只在台账维护，当前发布结论只在 STATUS 维护。

| 范围 | 主文档与配套材料 |
|---|---|
| 全产品模块边界、三类文档实现与 DSH 式插件化目标 | [架构方案](ARCHITECTURE_PLAN.md)，含当前代码证据与渐进调整顺序 |
| 实施顺序、任务卡、检查组与回退 | [开发计划](DEVELOPMENT_PLAN.md)；[任务台账](development-tasks.json)以 taskFiles 指向按任务编号拆分的分组，维护状态、依赖、负责人和证据 |
| 现有 AI/MCP 架构、授权、生命周期与阶段门槛 | [MCP 架构](mcp/architecture.md)、[实施增量与可靠性细则](mcp/architecture.reliability.md)；[能力覆盖 CSV](mcp/capabilities.csv)，用 `python scripts/mcp-capabilities.py --check` 校验，按动作筛选 |
| MCP 配置、宿主兼容与复现 | [客户端接入](mcp/clients.md)；[验证边界](mcp/verification.md) |
| 官方 AI 与扩展的阶段决策 | [AI/MCP/扩展 ADR](AI_PLUGIN_ARCHITECTURE.md) |
| Cherry 选型来源（历史调研，非当前依赖清单） | [开源编辑器目录](research/OPEN_SOURCE_EDITOR_CATALOG_2026-11-09.md)；生产来源与版本见 [Cherry 子系统](verification/cherry-document-subsystem.md#来源与商业分发) |
| Cherry 接入审查与商业演进建议（日期快照，非冻结排期） | [2026-11-12 评估](research/CHERRY_INTEGRATION_REVIEW_2026-11-12.md)；实际状态与任务仍以 STATUS/台账为准 |
| 近期官方 Markdown AI（待实施） | [R1-A 规格](ai/R1A_SPEC.md)；[持久化设计](ai/PERSISTENCE_DESIGN.md)维护 ERD、状态机与事务 |
| 按需声明式写作包（RFC，未立项） | [R2 RFC](rfc/DECLARATIVE_WRITING_PACKAGES.md)、[schema](schemas/writing-action-package-v1.schema.json)、[选区改写例](examples/writing-actions/rewrite-selection.json)、[周报例](examples/writing-actions/weekly-report.json) |
| 可执行扩展（条件性研究 RFC） | [R3 RFC](rfc/EXECUTABLE_EXTENSIONS.md) |

## 功能与验证

[验收索引](verification/README.md)集中维护工作台、Markdown、独立导图、AI/MCP、回归与人工验收入口。Markdown 旧性能轮次精简为摘要、限制与结果 JSON 入口，完整旧稿按维护记录恢复；导图性能按主题保留记录。旧轮次不作当前基线，工程通过不替代桌面、模型或人工验收。

原始日志、截图、合成库和整理前原件写入忽略的 `docs/audit/`；冻结结果 JSON 保持原样。需要旧证据时按[维护与恢复记录](verification/maintenance.md)查找，不为了修复历史路径改写验收结果。

## 维护规则

- 一项事实只在上表指定主文档维护，其他文档链接引用；新增文档先确认已有主题是否可容纳。
- 架构方案维护边界与理由，开发计划维护实施任务，专项规格维护协议；避免复制同一套路线、状态机或验收清单。
- 删除重复/失效方案前，把仍有效的独有需求移到主文档；旧稿与失败原件先备份到忽略的审计目录，精简摘要保留日期、候选、口径和结果入口。现行链接和生成器路径同步更新，冻结结果不改写。
- 历史报告中的“当前/本轮/待接入”只描述其日期和候选；补充后续进展时链接当前结论，不改冻结结果。区分“领域功能已实现”“局部适配器可用”“已注册外部工具”“真实宿主验收通过”，不能互相替代。检查项数从现行 runner 核对，其他入口引用开发指南，避免继续复制旧数字。
- 仅改文档时检查本地链接、章节锚点、合并正文完整性及差异；功能变更继续按 AGENTS 和对应任务运行工程与专项检查。

- [图示白板实现与验证](verification/whiteboards.md)：固定 Drawnix 发行物、宿主数据边界、AI/MCP 和复现入口。
