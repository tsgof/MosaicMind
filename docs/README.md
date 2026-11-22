# 文档目录

按任务查找主文档。项目介绍和启动方式见[根 README](../README.md)；当前事实以代码和可运行测试为准，不用先读历史材料。

## 日常开发

| 要查什么 | 主文档 |
|---|---|
| 当前可用能力、最近验证与发布阻断 | [STATUS](STATUS.md) |
| 启动、模块位置、工程检查和文件大小钩子 | [DEVELOPMENT](DEVELOPMENT.md) |
| 原文、编辑会话、保存/恢复、数据及安全不变量 | [CONTRACTS](CONTRACTS.md) |
| 产品能力矩阵、交互边界与长期方向 | [PRODUCT](PRODUCT.md)、[DESIGN](../DESIGN.md) |
| 本仓库工作约定 | [AGENTS](../AGENTS.md) |
| 功能验收、负例、桌面环境与证据 | [验收索引](verification/README.md)、[回归手册](verification/regression.md) |

## 设计与实施

| 范围 | 入口 |
|---|---|
| 架构边界、代码差距与目标模块 | [架构](ARCHITECTURE_PLAN.md) |
| 任务范围、检查组与回退 | [开发计划](DEVELOPMENT_PLAN.md)、[任务台账](development-tasks.json)（`taskFiles` 关联分组） |
| 已有 AI/MCP 接入、授权、覆盖与复现 | [客户端](mcp/clients.md)、[架构](mcp/architecture.md)、[验证](mcp/verification.md)、[动作矩阵](mcp/capabilities.csv)；`python scripts/mcp-capabilities.py --check` |
| 官方 AI 与扩展的阶段决策 | [ADR](AI_PLUGIN_ARCHITECTURE.md)；近期 [R1-A](ai/R1A_SPEC.md) 与[持久化设计](ai/PERSISTENCE_DESIGN.md)尚待实施 |
| 条件性扩展 | [R2 写作包 RFC](rfc/DECLARATIVE_WRITING_PACKAGES.md)、[schema](schemas/writing-action-package-v1.schema.json)、[改写](examples/writing-actions/rewrite-selection.json)/[周报](examples/writing-actions/weekly-report.json)示例；[R3 研究 RFC](rfc/EXECUTABLE_EXTENSIONS.md)。均非现有平台能力。 |
| 固定依赖来源与候选 | [选型入口](research/README.md)。图片/主题配色区分[产品接入](verification/image-theme-integration.md)、[算法研究](research/IMAGE_THEME_COLOR_SCHEME.md)与[研究证据](verification/theme-stress-evaluation.md)。 |

## 维护规则

- 每项事实只在所属主文档维护：当前能力和发布阻断归 [STATUS](STATUS.md)，任务状态和依赖归[台账](development-tasks.json)，不变量归 [CONTRACTS](CONTRACTS.md) 或对应协议，测试计数和复现步骤归验收专项。新增文档前优先并入已有主题。
- 研究、代码接入、已注册工具、真实宿主或人工验收分开记录。记录结果必须保留候选、口径、未验与失败，不能用旧轮次代替当前验证。
- 原始日志、截图、夹具和被合并旧稿放忽略的 `docs/audit/`，不改冻结 JSON。需恢复时查[维护记录](verification/maintenance.md)，日常不用读取原件。
- 仅修改文档时检查本地链接/锚点、迁移后的规则和任务依赖、文件大小与差异；功能变更按对应专项运行工程、桌面或原生检查。
