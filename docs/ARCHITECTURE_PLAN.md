# 架构边界与演进

本页维护设计取舍与代码证据，不是重构排期。当前交付与阻断见 [STATUS](STATUS.md)，不变量见 [CONTRACTS](CONTRACTS.md)，实施依赖与验收见[开发计划](DEVELOPMENT_PLAN.md)。

- [模块与依赖](ARCHITECTURE_PLAN.modules.md)：目标分层、三类文档、官方贡献点。
- [数据与生命周期](ARCHITECTURE_PLAN.reliability.md)：原文权威、会话、事务、素材导入、知识视图。
- [验收与资源预算](ARCHITECTURE_PLAN.delivery.md)：性能、观测及切片停止条件；AI 协议按 [ADR](AI_PLUGIN_ARCHITECTURE.md)。

## 1. 结论与设计取舍

建议把 MosaicMind 演进为**以可靠编辑和证据知识为核心的模块化桌面单体**：在同一 renderer 内按领域组织代码，通过窄接口组合；Tauri/Rust 负责原生能力、受限网络和原子存储；SQLite 继续作为本地持久化基础。

产品定位扩展为[多元文档处理瑞士军刀](PRODUCT.md#多元文档能力范围)：目标覆盖 LaTeX、Markdown、架构图、流程图、思维导图、时间线、泳道图与视觉化总结。架构同时服务独立文档/图示创作与证据知识工作流；新增类型通过有边界的模块和注册入口渐进接入，不要求每份文档先转成知识实体。

当前最值得保留的是原文保真、编辑会话、固定保存意图、原回执、检查点和已有原子事务。最值得重构的是启动生命周期、素材导入边界、工作台中的业务编排、应用服务的职责混合、知识多视图查询和跨模块类型依赖。首要目标是让失败可定位、操作可恢复、一个业务动作只有一套规则；目录美化和插件数量不作为目标。

产品长期应有两条相互连接的闭环：

1. **创作闭环**：文档/图示 → 本地编辑与预览 → 安全保存/历史/恢复 → 导出；逐步扩展至上述多元表达，官方 AI 作为经批准的提案生产者接入。
2. **知识闭环**：素材 → 提取与证据 → 审核 → 实体/关系/事件 → 多视图与来源回访 → 可迁移的知识成果。

第二条闭环的证据版本、持久操作和可携带性，应先于社区代码平台投入。现有“官方 AI → 声明式包 → 可执行扩展”计划保留，但不能代替全产品架构计划。

| 选择 | 建议 | 理由与代价 |
|---|---|---|
| Tauri + React + SQLite | 保留 | 现有代码与验证投入大；当前问题没有证明换栈能解决 |
| 全量重写 / 只拆大文件 / 模块化演进 | 选择模块化演进 | 允许重设模块职责；逐动作替换，降低丢草稿与恢复不兼容风险 |
| renderer/Rust 分工 | renderer 做用例编排，Rust 做窄传输/事务 | 避免两套业务路由；跨语言 DTO 必须共同校验 |
| Repository 与原子提交 | 保留现有已验证入口，新增复合写用窄事务 | 现有单语句触发器也是原子事务，不应以重构为名全部搬迁 |
| 通用文档/节点大一统 | 不采用 | Markdown、TipTap、独立导图、知识图、画布有不同权威和撤销语义 |
| 全局 Zustand 大仓库 | 不采用 | 会话、查询缓存、布局、任务各有生命周期；只共享必要标识与通知 |
| 统一任务引擎 / 全量事件溯源 | 暂不采用 | 先统一可观察与核验接口，保留领域状态机；原回执不等于事件日志 |
| 插件化 | 静态官方注册优先，R2 按需，R3 有停止条件 | 可扩展不要求开放任意代码，也不要求提前做 SDK |
| 云同步、协作、CRDT | 暂缓 | 本地修订与恢复协议尚不能直接证明多端合并正确 |

## 2. 当前架构：证据与缺口

以下保留评审中的代码证据，启动/关闭项已按当前实现更新；其他项在立任务前复核对应代码。“代码事实”与“潜在后果”分开列示；风险不等于已复现的生产事故。

| 编号 | 代码事实 / 证据入口 | 架构含义与优先级 |
|---|---|---|
| F01 | [main.tsx](../src/main.tsx) 已通过 [bootstrapRuntime.ts](../src/startup/bootstrapRuntime.ts) 分阶段启动，按 attempt 释放资源并展示可重试诊断；[openRepository.ts](../src/repositories/openRepository.ts) 仍有多个 Repository 装配入口 | D01 已验收，不再重复安排基础阶段诊断。完整 WorkspaceRuntime 与模块资源所有权归 D21；已取消的 D02 历史根因调查不自动重启。P0/P2 |
| F02 | [DocumentSession](../src/editor/documentSession.ts)、[saveCoordinator](../src/editor/saveCoordinator.ts)、[workspace](../src/state/workspace.ts) 已有版本、固定意图、提交前授权检查与恢复保护；[mindmap/workspace.ts](../src/mindmap/workspace.ts) 有独立会话/保存/检查点 | 可靠内核已有价值。抽取公共外观时保留各域真实行为，禁止先用一个“通用 save”替换它们。保护级 P0 |
| F03 | [closeWorkspace.ts](../src/lifecycle/closeWorkspace.ts) 已独立启动多条 flush；[viewWorkspace.ts](../src/state/viewWorkspace.ts) 使用 allSettled 尝试全部视图 flusher，main 同样独立尝试视图与设置 | D04 代码已落地、隔离桌面仍待验。Promise 悬挂、正常关闭和故障清理仍需实际核验；不能把实现调整当成原关闭超时根因已确认。P0 |
| F04 | [LibraryRepository.create](../src/repositories/libraryRepository.ts) 分别 INSERT asset_records 与 inbox_items；[assetImporter.ts](../src/services/assetImporter.ts) 先 finish 文件再 create；[asset_files.rs](../src-tauri/src/asset_files.rs) discard 只删除 .part | 素材行、收件箱和已落盘文件不是一个事务。数据库部分成功/响应不明时，现有补偿不等于原任务核验；可能产生无收件箱记录或孤立 .bin。尚未做本轮故障复现。P0 |
| F05 | [LibraryRepository.findByHash](../src/repositories/libraryRepository.ts) 不接收 projectId；[0005](../src-tauri/migrations/0005_library.sql) 对 sha256 全局唯一；importAsset 命中即返回旧 Asset | 物理字节去重与逻辑项目归属混合。跨项目重复导入可能返回原项目对象，不能直接作为未来带权限的素材 API。需区分存储去重和授权对象。P0 约束修复 / P2 数据演进 |
| F06 | [App.tsx](../src/App.tsx) 同时处理项目创建、素材动作、查询刷新和导航；[KnowledgeViews.tsx](../src/views/KnowledgeViews.tsx)、[CanvasView.tsx](../src/views/CanvasView.tsx) 直接依赖具体 ExplorerRepository；[mindmap/Workbench.tsx](../src/mindmap/Workbench.tsx) 包含多类 IO 与交互编排 | 组合根挂载是合理的，但业务动作和异步生命周期散在 UI。改动容易遗漏 UI/AI/MCP 一致性；按用例提取，不按行数拆。P1/P2 |
| F07 | [application/service.ts](../src/application/service.ts) 汇集授权、排队、账本、恢复、确认和各域执行；[contracts.ts](../src/application/contracts.ts)、[mcp.ts](../src/application/mcp.ts) 为静态契约 | 首先分离协议适配、政策检查和领域 handler；保留 v1 原封包。当前不能称动态注册已完成。P1 |
| F08 | [NoteRepository](../src/repositories/noteRepository.ts) 引用服务/应用层类型；[sqliteNoteRepository.ts](../src/repositories/sqliteNoteRepository.ts) 导入应用请求及账本；openRepository 从 BackupPanel 引入服务类型 | 接口依赖倒置尚未完成，持久层知道上层协议。迁出接口/DTO、增加回执适配器，比盲目移动目录更有收益。P1 |
| F09 | [AIRepository.save](../src/repositories/aiRepository.ts) 通过 ai_operations 单语句触发 [0006](../src-tauri/migrations/0006_ai_pipeline.sql) 原子更新；ExplorerRepository 同类走 explorer_operations 与 [0007](../src-tauri/migrations/0007_multi_view_exploration.sql)/[0009](../src-tauri/migrations/0009_explorer_history.sql) | AI 审核和知识事务并非缺失。后续重点检查跨域编辑、重新审核的版本/所有权规则；本轮未证明二者并发修改一定安全或一定丢写。P2 |
| F10 | [EvidenceLocator](../src/domain/explorer.ts) 与 [SourceLocator](../src/ai/schemaDefinitions.ts) 分别定义偏移、页码/时间；AnalysisRun 有 assetHash，但通用 EvidenceLocator 不带来源版本/提取版本 | 有证据定位基础，但长期来源变化、重新 OCR、笔记修改后的定位可信度需要显式模型。P2 |
| F11 | [ExplorerRepository.listTimelineEvents](../src/repositories/explorerRepository.ts) 每页事件逐项查询 links；[AIRepository.listRuns/graph/search](../src/repositories/aiRepository.ts) 中部分入口无显式项目参数或无分页；viewWorkspace 已有 requestVersion 拒绝部分旧结果 | 查询边界与分页策略不一致，时间线有 N+1。不能把这些内部接口直接注册为工具，也不能将局部旧结果保护推断为全视图保障。P2 |
| F12 | [credentials.ts](../src/providers/credentials.ts) 的 get/has 把已保存 key 读到 renderer；[openAiCompatible.ts](../src/providers/openAiCompatible.ts) 默认 fetch，usage 缺省为 0，取消与超时共用错误 | G-mini 的方向正确，应连同旧素材分析迁移；“未知用量”和“真实 0”须分开。此处不声称发生过泄露或实测 CORS 失败。P1 |
| F13 | [备份合同](CONTRACTS.md#导入资源导出与备份)明确排除 AI/图谱/画布等 | 创作数据已有备份，知识闭环尚无等价完整迁移保障。先明确独立知识导出/恢复范围，再扩展复杂知识功能。P2 |

优先级含义：P0 保护数据与解除现有阻断；P1 为 R1-A 所需的最小接缝；P2 为 R1-A 后独立立项的全产品改造。不是把全部表格同时放进下一版本。
