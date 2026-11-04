# MosaicMind 整体架构评审与演进计划

日期：2026-10-29。状态：**架构改进提案，尚未实施**。本轮交付文档及现有测试的定向复验；不变更产品实现、数据库、v1 契约或发布结论。

落实本提案时使用[可执行开发计划](DEVELOPMENT_PLAN.md)及[任务台账](development-tasks.json)：任务卡、依赖、检查组、工作量、状态与回退方式以该处为准。[重构执行方案](REFACTOR_EXECUTION_PLAN.md)串联相关工作包，不能取代任务台账或本架构文档的边界决策。

本文维护全产品模块边界、跨域数据流、改造顺序和架构验收。已实现状态仍以 [STATUS](STATUS.md) 为准；不可破坏的行为以 [CONTRACTS](CONTRACTS.md) 为准；AI 专项沿用 [ADR](AI_PLUGIN_ARCHITECTURE.md)、[R1-A](ai/R1A_SPEC.md)及[持久化设计](ai/PERSISTENCE_DESIGN.md)，不在这里另建提案状态机。R2/R3 仍为按需研究，不因本计划而启动。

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

以下结论来自当前工作树，不依赖历史归档。“代码事实”与“潜在后果”分开列示；风险不等于已复现的生产事故。

| 编号 | 代码事实 / 证据入口 | 架构含义与优先级 |
|---|---|---|
| F01 | [main.tsx](../src/main.tsx) 顺序打开多个 Repository、恢复 AI、检查备份、初始化视图/导图/连接；外层异常统一显示“无法打开本地数据库”。[openRepository.ts](../src/repositories/openRepository.ts) 多处调用同一 Database.load | 启动阶段缺少精确失败分类和资源所有者。不能据多次 load 认定创建了多个独立物理连接，也不能据提示认定 SQL 插件就是根因。P0 |
| F02 | [DocumentSession](../src/editor/documentSession.ts)、[saveCoordinator](../src/editor/saveCoordinator.ts)、[workspace](../src/state/workspace.ts) 已有版本、固定意图、提交前授权检查与恢复保护；[mindmap/workspace.ts](../src/mindmap/workspace.ts) 有独立会话/保存/检查点 | 可靠内核已有价值。抽取公共外观时保留各域真实行为，禁止先用一个“通用 save”替换它们。保护级 P0 |
| F03 | [closeWorkspace.ts](../src/lifecycle/closeWorkspace.ts) 独立保护正文等多条 flush；[viewWorkspace.ts](../src/state/viewWorkspace.ts) 的 flushPending 顺序 await，某项拒绝会阻止后续视图 flusher | 顶层已有保护，内层仍需补齐“全部尝试、汇总阻断”。首个视图 promise 永不结束时，顶层等待也可能推迟正文 flush；需单独故障注入，不能归因为已报告的关闭超时。P0 |
| F04 | [LibraryRepository.create](../src/repositories/libraryRepository.ts) 分别 INSERT asset_records 与 inbox_items；[assetImporter.ts](../src/services/assetImporter.ts) 先 finish 文件再 create；[asset_files.rs](../src-tauri/src/asset_files.rs) discard 只删除 .part | 素材行、收件箱和已落盘文件不是一个事务。数据库部分成功/响应不明时，现有补偿不等于原任务核验；可能产生无收件箱记录或孤立 .bin。尚未做本轮故障复现。P0 |
| F05 | [LibraryRepository.findByHash](../src/repositories/libraryRepository.ts) 不接收 projectId；[0005](../src-tauri/migrations/0005_library.sql) 对 sha256 全局唯一；importAsset 命中即返回旧 Asset | 物理字节去重与逻辑项目归属混合。跨项目重复导入可能返回原项目对象，不能直接作为未来带权限的素材 API。需区分存储去重和授权对象。P0 约束修复 / P2 数据演进 |
| F06 | [App.tsx](../src/App.tsx) 同时处理项目创建、素材动作、查询刷新和导航；[KnowledgeViews.tsx](../src/views/KnowledgeViews.tsx)、[CanvasView.tsx](../src/views/CanvasView.tsx) 直接依赖具体 ExplorerRepository；[mindmap/Workbench.tsx](../src/mindmap/Workbench.tsx) 包含多类 IO 与交互编排 | 组合根挂载是合理的，但业务动作和异步生命周期散在 UI。改动容易遗漏 UI/AI/MCP 一致性；按用例提取，不按行数拆。P1/P2 |
| F07 | [application/service.ts](../src/application/service.ts) 汇集授权、排队、账本、恢复、确认和各域执行；[contracts.ts](../src/application/contracts.ts)、[mcp.ts](../src/application/mcp.ts) 为静态契约 | 首先分离协议适配、政策检查和领域 handler；保留 v1 原封包。当前不能称动态注册已完成。P1 |
| F08 | [NoteRepository](../src/repositories/noteRepository.ts) 引用服务/应用层类型；[sqliteNoteRepository.ts](../src/repositories/sqliteNoteRepository.ts) 导入应用请求及账本；openRepository 从 BackupPanel 引入服务类型 | 接口依赖倒置尚未完成，持久层知道上层协议。迁出接口/DTO、增加回执适配器，比盲目移动目录更有收益。P1 |
| F09 | [AIRepository.save](../src/repositories/aiRepository.ts) 通过 ai_operations 单语句触发 [0006](../src-tauri/migrations/0006_ai_pipeline.sql) 原子更新；ExplorerRepository 同类走 explorer_operations 与 [0007](../src-tauri/migrations/0007_multi_view_exploration.sql)/[0009](../src-tauri/migrations/0009_explorer_history.sql) | AI 审核和知识事务并非缺失。后续重点检查跨域编辑、重新审核的版本/所有权规则；本轮未证明二者并发修改一定安全或一定丢写。P2 |
| F10 | [EvidenceLocator](../src/domain/explorer.ts) 与 [SourceLocator](../src/ai/schemaDefinitions.ts) 分别定义偏移、页码/时间；AnalysisRun 有 assetHash，但通用 EvidenceLocator 不带来源版本/提取版本 | 有证据定位基础，但长期来源变化、重新 OCR、笔记修改后的定位可信度需要显式模型。P2 |
| F11 | [ExplorerRepository.listTimelineEvents](../src/repositories/explorerRepository.ts) 每页事件逐项查询 links；[AIRepository.listRuns/graph/search](../src/repositories/aiRepository.ts) 中部分入口无显式项目参数或无分页；viewWorkspace 已有 requestVersion 拒绝部分旧结果 | 查询边界与分页策略不一致，时间线有 N+1。不能把这些内部接口直接注册为工具，也不能将局部旧结果保护推断为全视图保障。P2 |
| F12 | [credentials.ts](../src/providers/credentials.ts) 的 get/has 把已保存 key 读到 renderer；[openAiCompatible.ts](../src/providers/openAiCompatible.ts) 默认 fetch，usage 缺省为 0，取消与超时共用错误 | G-mini 的方向正确，应连同旧素材分析迁移；“未知用量”和“真实 0”须分开。此处不声称发生过泄露或实测 CORS 失败。P1 |
| F13 | [CONTRACTS](CONTRACTS.md) 和 [v3 备份规则](verification/mindmap-backup-v3.md) 明确排除 AI/图谱/画布等 | 创作数据已有备份，知识闭环尚无等价完整迁移保障。先明确独立知识导出/恢复范围，再扩展复杂知识功能。P2 |

优先级含义：P0 保护数据与解除现有阻断；P1 为 R1-A 所需的最小接缝；P2 为 R1-A 后独立立项的全产品改造。不是把全部表格同时放进下一版本。

## 3. 目标模块与依赖方向

```mermaid
flowchart TB
  UI[工作台 UI 与官方面板] --> H[领域用例与查询接口]
  AI[内部 AI 编排] --> A[版本化授权适配]
  MCP[外部 MCP] --> A
  A --> H
  H --> DOC[文档会话与编辑端口]
  H --> TEX[LaTeX 项目与编译端口]
  H --> DIA[图示语义与编辑端口]
  H --> MAP[独立导图会话]
  H --> KNOW[素材与知识领域]
  H --> TASK[操作核验与确认适配]
  DOC --> STORE[领域 Repository 端口]
  TEX --> STORE
  TEX --> COMPILE[受控编译任务与 PDF 产物]
  DIA --> STORE
  MAP --> STORE
  KNOW --> STORE
  TASK --> STORE
  STORE --> DB[SQLite 单语句事务 / 窄 SQLx 事务]
  AI --> NET[窄原生认证传输]
  NET --> CREDS[系统凭据库]
  H --> FILE[受管文件与系统授权]
  UI --> QUERY[版本化视图投影与 Worker]
  QUERY --> H
```

图表示目标职责，不表示上述接口均已实现。官方 UI 可用可信上下文直接调用 handler，无须为了统一强制经过 MCP 的 JSON 信封。

| 模块 | 独占职责 / 对外端口 | 明确不拥有 |
|---|---|---|
| app / workbench | Bootstrap、模块装配、导航、焦点、主题、面板、菜单；消费 view model | 正文快照、SQL、模型请求策略、复制/导出业务实现 |
| documents | Note 内容协议、文档会话、Markdown/TipTap 适配、保存/恢复/历史；文档查询与命令端口 | 独立导图数据、知识关系、全局 UI 状态 |
| latex（拟新增） | TeX 项目源文件与资源、编辑会话、编译任务/诊断、PDF 预览与交付 | Markdown 正文、图示语义、通用原生命令执行权限 |
| diagrams（拟新增） | 架构/流程/泳道等图示的语义端口、编辑/预览/导出；按需共享布局与连线计算 | 强行替代独立导图或知识事件存储、替所有类型统一撤销 |
| mindmaps | 独立主题树、关系/样式、命令/撤销、会话、布局、IO；图的查询与命令端口 | Markdown 原文和 Entity 的修改权限 |
| materials | 逻辑素材、受管字节引用、导入任务、提取结果；来源读取端口 | 知识审核决定、项目外的哈希命中披露 |
| knowledge | Entity/Relation/Evidence/TimelineEvent、审核后知识变更、影响分析 | React Flow/Sigma 对象、笔记编辑会话 |
| knowledge-views | 图谱/层级/时间线/画布的有界查询与布局交互；来源导航 | 第二份知识正文、隐式删除来源、AI 审核权限 |
| ai | ContextManifest、生成/提取尝试、预算、提案、审核工作流 | 原文直写、直接 DB、任意 URL 或密钥 |
| operations / access | 版本化操作身份、领域核验适配、可信确认和授权策略、任务投影 | 替代各域回执、通用 execute、统一所有撤销栈 |
| native / infrastructure | 数据库初始化、窄事务、文件身份/授权、凭据、HTTP、IPC、计量 | 第二套 renderer 用例路由、插件通配调用 |

### 3.1 代码组织目标

先在现有路径中建立接口与依赖规则，最后才移动目录。以下是可到达的结构，不要求一次生成空目录：

```text
src/
  app/                         # bootstrap、runtime 装配、生命周期
  workbench/                   # shell、导航、菜单、主题、焦点
  modules/
    documents/                 # domain / application / ports / adapters / ui
    latex/                     # 拟新增：项目源文件、编译/诊断、PDF 适配
    diagrams/                  # 拟新增：图示子类型语义与按需共享的计算/渲染
    mindmaps/                  # 同样按需要组织，保留独立会话
    materials/
    knowledge/
    knowledge-views/
    ai/
  application/                 # access、operations、v1/v2 协议适配
  infrastructure/              # 私有数据库、原生、日志适配
  shared/                      # 极少量 ID、结果/定位基础类型
src-tauri/src/                 # 保持窄命令；按实际职责渐进分组
```

`domain` 不依赖 React/Zustand/Tauri；`application` 依赖领域与端口；`adapters` 实现端口；`ui` 调用用例/查询。跨模块只经公开接口。避免通过 index.ts 全量重导出造成循环与启动加载膨胀；高成本 UI 和解析器使用明确入口。

保留组合根对实现的注入特权，禁止 feature 之间互读私有 store、editor instance 或 SQL。首批边界检查可以复用 ESLint 导入限制；现有违例建立精确文件级豁免并逐项清零，不把整个 src 永久豁免。没有第三方动态扩展需求时，不增加 DI 容器、包管理系统或多仓库。

### 3.2 接口提取规则

- 将 BackupService 等业务接口从 UI 文件移到应用端口；将 ImportTarget、固定保存意图等按归属移动到领域/端口，旧路径临时 re-export。
- 将 SqlClient 移入私有持久化基础设施，不能让每个 Repository 通过 sqliteNoteRepository 获取通用数据库类型。
- 将“应用命令 → 原领域回执”的翻译留在应用适配器，Repository 只核自己的固定请求。v1 恢复输入、原哈希及序列化字节不得顺手改写。
- 抽取 handler 时，原 UI 路径与协议路径在同一切片切换到同一实现；保留旧接口作为薄转发，不保留两套副作用实现。

### 3.3 多元文档与图示扩展面（目标）

**实现按 LaTeX、Markdown、图示三类能力族划分，共同工作台负责装配。** 能力族是代码职责和注册归类，不是只有三个数据库表、三个进程或三个万能编辑器；具体文档类型仍有独立 schema、内容权威与会话语义。

| 能力族 | 权威与执行方式 | 复用边界 |
|---|---|---|
| LaTeX | `.tex` 项目源文件/资源为权威；编辑会话 → 固定输入编译任务 → 诊断/PDF | 可复用文本编辑基础与资源管理；编译、项目依赖和导出由本族适配 |
| Markdown | `content.source` 为唯一正文；原会话/transaction → 有界解析与预览 | 保留 CodeMirror、IME、历史和保存协调器；旧 TipTap 走原兼容适配，不强转 |
| 图示 | 每个类型固定语义模型或 DSL 源码权威；编辑命令 → 布局/渲染/导出 | 按需复用几何、选择、视口和 Worker；导图树、架构依赖、流程分支、泳道职责、时间事件分别校验 |

现有独立导图属于图示能力族，保留自己的领域/会话/Repository；知识时间线继续是知识域投影，独立时间线另定存储与历史。Markdown 结构导图仍通过局部 source patch 修改 Markdown。视觉化总结作为跨能力族的工作流，明确产物类型和来源版本，不另建万能内容权威。

共同工作台按文档类型注册创建/打开入口、编辑视图、预览、资源依赖、命令与导入导出适配；UI、内部 AI 和 MCP 复用各领域类型化 handler。新增能力使用独立版本描述符与信封，保持现有 v1 契约。共享身份、生命周期和可核验操作接口，不把不同格式统一成任意 JSON 或第二正文源。

- LaTeX 由独立适配维护源文件与项目资源，编译/PDF 作为派生产物；引擎、资源路径、执行边界、取消、诊断及重试在专项规格确定，不将 PDF 反向充当正文权威。
- 架构图、流程图与泳道图可评估共享渲染、布局和连线基础，但各自明确语义模型或文本源码权威；泳道的参与者归属及交接不是普通节点分组。DSL/引擎选择待规格评审，不因现有文档含 Mermaid 就宣称编辑能力完成。
- 独立导图与知识时间线沿用原领域；独立时间线的事件/布局/历史范围另定，不借新增视图隐式修改共享知识对象。
- 视觉化总结保存可编辑产物及来源/版本引用；人工组织可独立使用，AI 生成沿提案审核与原任务核验。跨类型转换明确新建或应用目标、损失预览与可撤销边界，不默认双向实时回写。

每种新类型先交付可独立验收的创建、编辑、预览、保存/恢复与导出闭环，再扩大互转范围；新资源提供作用域、预算、取消和 disposer。具体任务入口见[开发计划](DEVELOPMENT_PLAN.md#多元文档方向待拆分)。

### 3.4 借鉴 DSH 的插件化设计（目标）

2026-10-30 补充：将模仿 **DeepSeek Harness（DSH）插件化设计中的服务定义、依赖声明、作用域和 disposer** 明确为本项目架构方向。固定参考沿用 [R3 RFC 的 DSH/Cordis 来源](rfc/EXECUTABLE_EXTENSIONS.md#参考与适配取舍)（commit `f3803c96974ad4a94195fb97e5c637e9c2a3afe3`）；本轮仅核对本项目接缝，未重新审计 DSH 源码。参考为 developer preview，不视作稳定 ABI，也不据此确定引入 Cordis 或整套 Node 运行时。

目标组织为“宿主可靠内核 + 官方能力模块 + 受控扩展”：内核保留授权、保存/恢复、回执和窄原生事务；Markdown、LaTeX、各图示模块声明公开服务与贡献，由组合根显式装配。借鉴点及本项目落法如下：

| 借鉴点 | 目标落法 |
|---|---|
| 服务定义与依赖 | 依赖版本化端口并显式注入；校验缺失/循环依赖，避免跨模块直接导入 store、Repository 或编辑器实例 |
| 模块描述与贡献 | 官方描述符登记稳定 ID、版本、能力族、文档类型、服务依赖及命令/视图/预览/导出贡献；具体字段在实现前定 schema，宿主校验并冻结 |
| 作用域与生命周期 | 按 application → project → document/session → task 管理资源与 disposer；按需激活，失败释放本次注册，切视图不销毁会话 |
| Provider 与 UI 插槽 | 编译/解析/布局/导出 Provider 命名并明确选择；菜单、面板和编辑视图使用有限的宿主注册点，保留 App.tsx 的装配职责 |
| 工具与执行一致性 | UI、内部 AI、MCP 消费同一 handler；新增协议独立版本化，单次模型调用固定所用描述符，模块声明依赖不授予读写或外发权限 |

**当前需要渐进调整模块接缝。** `App.tsx` 直接装配工作台和导图，`EditorHost.tsx` 按格式选择编辑器；`contracts.ts`、`mcp.ts` 与 `service.ts` 仍使用静态枚举/注册及写命令列表。因此已有静态组合不等于文档插件注册已完成，更不等于运行时动态加载已完成。

调整顺序：先在现有路径提取 Markdown/导图的查询、命令和会话端口；按 [D22](DEVELOPMENT_PLAN.md#d22)建立有限官方静态注册与依赖/资源校验；新 LaTeX 和图示类型在各自立项时通过这些入口接入，再验证第二个实现能只增模块/注册而不改已有领域业务。会话仍由运行时持有；停用或升级遇到草稿、unknown、未决提交时保留保护和核验入口。保存/恢复内核继续留在宿主，数据库和 v1 不因分类而重写。

内置模块可在同一 renderer 内静态编译、按需加载；scope/disposer 只解决资源归属，不能作为第三方代码隔离。R2 仍仅声明式数据包，R3 可执行社区代码继续走独立研究门槛，不允许通过本次“DSH 式插件化”提前开放任意代码或公共 SDK。

## 4. 数据权威、会话与视图

### 4.1 不合并的现有数据权威

下表描述已有数据权威，与 LaTeX/Markdown/图示三类实现是不同维度；例如图示能力族可消费独立导图或知识投影，两者仍有不同所有者。新增 LaTeX 与图示类型须另定自身 schema/权威和恢复规则，不挤入既有笔记或知识模型。

| 对象 | 权威 | 可丢弃/重建的派生内容 | 提交与撤销 |
|---|---|---|---|
| Markdown / 旧富文本笔记 | 当前会话草稿；已提交版本由 Note Repository 持有 | Markdown AST、HTML、目录、检索投影；旧格式按自身协议 | 原编辑器 transaction、原协调器；旧富文本不静默转换 |
| 独立导图 | MindmapDocument + 每图会话 | 布局测量/路由缓存、搜索展开、导出预览 | applyCommand/会话历史/原生回执 |
| 知识对象 | 已提交 Entity/Relation/Evidence/Event；候选属于独立审核记录 | 邻域、层级树、检索和可视化图模型 | 显式知识事务与有范围的知识历史 |
| 画布/视图布局 | 来源引用与布局记录 | React Flow/Sigma 实例、可视区域几何 | 布局修订与布局历史，不伪装成正文 undo |

统一的是对象引用和操作语义，不是内容 JSON 或编辑器。内部可引入严格 `ObjectRef` 判别联合，但不要提前替换 v1 noteId、typed object 或把全部内容存为任意 JSON。

### 4.2 会话身份与工作台状态

应用运行时负责持有文档/导图会话，UI 只绑定当前视图；模式、面板和路由切换不 dispose 会话。当前笔记并非已经具备多文档常驻会话池；本次架构提取先保持其现有打开/保存语义，多标签会话另立预算和恢复任务。

每个异步结果明确携带其需要的身份：workspace/project、objectId、sessionId、localVersion 或 savedRevision、requestId。比较规则属于具体模块；不能用一个全局时间戳替代。选择对象、打开对象、切换工作区是不同动作，不以设置 selectedId 偷偷切走草稿。

计划提供 `SessionStatus` 只读投影，展示 dirty/saving/unknown/conflict/recoveryHold 与原任务入口；它不成为第二个可写会话状态机。持久草稿由原 journal 管理，导航和面板偏好由 shell 管理，可重建缓存由视图管理，三者禁止混存。

### 4.3 Markdown 结构导图

按 [PRODUCT](PRODUCT.md) 的单独功能提案实施：原文 → 带 sourceHash/localVersion 的结构投影 → 手势计划 → 小范围 source patch → 同一 CodeMirror transaction。节点稳定 ID 使用编辑映射，不以标题文字或数组下标充当身份。无法安全表达的语法/重排明确拒绝，保留原文。

这是 documents 的新视图，不复用独立导图存储，也不把知识层级当笔记树。解析和布局可复用计算接口，修改协议不能复用为跨域通用节点写入。

## 5. 生命周期与可靠操作

### 5.1 启动与关闭是产品能力

建议引入应用内部 `WorkspaceRuntime` 所有者，统一创建、依赖注入与幂等 dispose；不重建业务状态机。启动记录有限阶段：native-ready → database-ready → recovery-inspected → close-protection-ready → sessions-ready → optional-modules-ready。

错误至少区分 SQL 插件未就绪、迁移失败、数据库权限/空间、恢复检查失败、模块初始化失败、关闭保护注册失败。记录脱敏阶段/错误码/耗时/本轮启动 ID；用户界面展示可理解原因与正确重试入口。禁止在失败后自动重建库、删除 journal 或清空操作账本。

核心存储/恢复/关闭保护未就绪时不开放写入。某个非核心模块失败可设计为有原因的不可用状态，但若该模块持有未决写入，必须登记恢复与关闭阻断；不能借“可选加载”跳过保护。先定义这一条件，再改变当前全量启动顺序。重复尝试释放本次监听/Worker/连接，不继承旧 MCP 授权。

关闭逐步改成显式参与者清单：冻结新动作准入 → 各域独立启动 flush → 核检查点及未决任务 → 汇总阻断 → 释放派生资源 → destroy。各阶段有真实状态和重试；一个 flush 拒绝或悬挂不阻止其余域被尝试，依赖关系仍须保留。超时只能提示“仍未核实”，不能跳过保存或把 Promise.race 当真实取消。最终决策仍沿原关闭保护，不并行运行第二套 close handler。

### 5.2 命令、任务、回执三层

| 层 | 责任 | 明确限制 |
|---|---|---|
| 用例 handler | 验参数、上下文、范围、当前快照，调用原领域入口 | 不依赖 MCP transport，不接模型自报权限 |
| 应用操作身份/任务 | 固定 operationId/request、状态、恢复输入、确认与可见性 | 不是提交证明；不把未知变失败后另发 ID |
| 领域事务/回执 | 原子数据变更和原结果；按原请求核验 | 不反推 UI 草稿已无变化，不接任意 SQL/业务 commandId |

`application/service.ts` 逐步拆成版本路由、授权政策、操作生命周期和领域适配器。外部命令先授权、再读取/执行，异步后披露前复核。UI 的可信上下文由宿主创建，不能接受工具传入的 actor/confirmed 字段。保存、导出、审核分别使用自己的确认语义，不创造一个万能 `approve`。

当前应用服务队列共享于相同 WorkspaceStore，并不等于所有 UI/Repository 写入已被单一调度器收口。近期保留现有队列和原事务。模型等待、文件读取、解析与布局在提交入口外执行；进入短提交段时再核权限和版本。只有实测队列争用后才考虑按对象分区，并先证明跨对象批量事务、关闭和取消不死锁；不提前建设三队列平台。

统一任务面板先做各域状态的有界投影：任务 ID、类型、阶段、是否可取消、阻断原因、结果查询与重试入口。域适配器决定如何取消/核验；已提交后取消不能回滚，实际收费重试与原写入重试不能使用同一含混按钮。自动保存无需逐字符新建应用账本；有恢复/授权/跨入口需要的业务动作才持久登记，继续遵守容量约束。

## 6. 持久化与素材重设计

### 6.1 事务与迁移原则

保留已有 note_operations、ai_operations、explorer_operations 等单语句触发器路径；它们与已有 Rust 事务共同构成当前原子边界。长期可逐域比较触发器与窄 SQLx 命令的可维护性，但不能同时启用两套提交实现。读模型不需要全面搬到 Rust，新增复合写入也不能用跨 IPC 的 BEGIN/COMMIT 拼装。

所有变更追加 0021+，实际编号在实施时按工作树最新序号分配。先扩展结构/读兼容，使用合成旧库验证，再切唯一写入口；稳定后是否收缩旧结构另审。回退分三类：纯代码回退、关闭新功能、带迁移的前向修复。数据库已升级后不能承诺直接降级 EXE；v3 不是完整数据库回滚镜像。

### 6.2 素材：物理去重与逻辑归属分离

近期先止住边界风险：查询重复项必须核目标项目；跨项目命中不得直接返回别的项目 Asset 或静默挂接。现有全局唯一约束暂不适合“每项目一份逻辑对象”，应返回明确受限结果及可行入口；不能只加 projectId 过滤就宣称完成，因为后续 INSERT 仍会撞全局 UNIQUE。

后续建议的数据关系为：

```mermaid
erDiagram
  projects ||--o{ material_items : owns
  asset_blobs ||--o{ material_items : stores_bytes
  material_items ||--o{ extraction_versions : extracted_as
  extraction_versions ||--o{ evidence_anchors : locates
```

这些是逻辑模型名称，**不表示已存在表**。asset_blobs 保存不可变内容摘要、大小与受管存储身份；material_items 保存项目归属、名称、来源及状态；extraction_versions 保存提取器/版本/文本摘要与定位映射。跨项目可共用不可见的物理字节，但每个授权对象独立；哈希命中本身不能泄露其他项目是否持有该内容。

不要立即重建被多处 FK/触发器引用的 asset_records。先把现有 ID 保留为兼容逻辑对象，补齐所有引用方清单（审核、Evidence、附件、备份资源、来源 URI）；追加显式映射或新逻辑表。遇到旧数据无法判断归属时保留原值并要求独立处理，不自动复制/移动。已有 note 资源授权链与素材分析入口保持隔离，不因物理去重互相授予权限。

素材导入目标协议：

1. 持久化原导入意图与固定对象/存储 ID，核范围/容量；以流式读取生成字节与 hash。
2. 原生发布不可覆盖的受管文件；文件与数据库之间不存在伪造的跨系统原子事务。
3. 窄数据库事务一次写入逻辑素材、收件箱关联和原回执；失败/丢响应先核原任务，确定未提交才考虑补偿。
4. 启动可枚举原任务。只清理已核所有权且确定无引用的暂存/孤立文件；不明或被任何历史/恢复引用的文件保留。批量任务逐文件显示真实状态。

验收必须覆盖 finish 后、第一条 INSERT 后、数据库 commit 后回执前的中断，及软删除后重复导入、两个项目同 hash、并发同 hash、磁盘满、附件引用和关闭等待。现有 mock 导入测试不能证明这些窗口安全。

### 6.3 备份与知识可携带性

v3 格式与范围冻结。先为知识数据制定独立可版本化的导出/恢复协议，或另立 v4；二者选定一个维护入口后再实现，不能把新字段偷偷塞进 v3。

范围须逐项决定：素材字节、提取结果、审核记录、实体/关系/证据、事件、画布来源与布局，以及恢复后如何保留引用。默认导入为新对象并确定性映射 ID；不恢复 live Grant、外部连接身份或凭据。未决写入、AI apply intent 和原操作身份具有不可重放约束，不能随“知识包”自动继续。

每个可写领域必须登记“是否被备份 / 独立导出入口 / 未覆盖提示”。知识包通过前，不宣传完整工作区备份；AI 提案与扩展 KV 继续按既有设计独立告知与导出。

## 7. 证据知识与多视图

### 7.1 证据是带版本的引用

建议在现有 locator 之上逐步增加版本化 SourceAnchor：明确来源对象/项目、笔记 revision 或素材 hash、提取版本、坐标系、定位信息和 quoteHash。笔记用原文 UTF-16；PDF 页码和提取文本区间需同时说明；音频使用毫秒并关联转写版本。不要把不同坐标塞进无语义的 start/end。

读取结果区分 valid、source_changed、unresolvable、source_unavailable 等拟新增状态，由新契约公开。来源变化后不能自动接受模糊匹配为原证据；可以提出重定位候选，人工确认产生新的锚点版本。旧 locator 保留解码与降级展示，不能伪造缺失的历史 hash。

AI 审核的候选与已确认知识继续分离。先梳理 AI 重审与知识手动编辑触及同一 Entity/Relation 时的所有权和 expectedRevision：新审核应基于固定旧投影计算差异，在同一事务核版本/引用，再发布变化。保留已提交旧审核记录与撤销关系；不得通过整批覆盖抹掉后续人工编辑。这里是需要补验和设计的风险项，本轮没有宣布现有流程已发生覆盖。

### 7.2 共享查询，不共享绘图库模型

新增 KnowledgeQueries 对外返回领域 DTO，Graphology、React Flow、时间线列表分别做局部转换。查询统一显式 scope、上限、分页、排序与版本；按权限过滤后再分页。每页时间线 links 通过有界批量查询获得，避免每事件一个 IPC 往返；验证执行计划和查询次数，而非只比较平均耗时。

统一失效机制先采用有界的提交通知，携带对象/项目及 revision，不携带正文、不作为提交凭据。UI/MCP 完成同一 handler 后刷新同一查询投影；若提交成功但通知丢失，重新进入/显式刷新按 Repository 当前版本重建。只有后续需要跨进程订阅才评估事务 outbox，不先引入事件总线基础设施。

所有后台查询与 Worker 结果须校验 project epoch、请求版本及涉及对象快照；旧结果释放并丢弃。新拖动与旧布局回执必须按本地手势版本区分，不能让旧回执“保存成功”覆盖新位置。手动/锁定布局继续受保护；树视图保留环、多父和非树关系。

搜索先提供有范围、可核验的统一入口，复用各域查询；FTS/索引调整以实际数据量和中文搜索质量验证，不先上向量数据库。索引是派生数据，来源版本不匹配时须拒绝定位或重新查询。

## 8. AI/MCP 与扩展：在现有计划上收口

R1-A 的传输 T → G-mini → 官方单次生成/提案/apply 顺序不变。本文只补充它与全产品模块的关系：

- Provider 协议解析与网络/凭据分离；旧素材分析一起经过受限原生认证路径。raw credential_get 的读取面按专项方案收回；使用固定 route 和批准，不提供通用 HTTP 代理。
- 请求/响应预算覆盖完整字节、解析、时间和取消；缺 usage 标 unknown，用户取消与超时分开。重试生成创建新 attempt 并说明收费可能性，原 apply 重试只核原 operation。
- R1 只提取实际需要的 Markdown handler、上下文读取和任务查询，不顺带重写知识模型或全部旧 UI。内容修改仍限当前活动对象/同会话/同快照，非活动对象仅只读引用或明确新建。
- v1 23 个工具保持黄金基线；v2 名称、schema、错误和 operation 解码独立。静态官方贡献点可以注册，动态 registryEpoch/listChanged 只有实现并验证后才能宣称支持。
- 每个新增能力同步 UI、内部 AI/MCP handler 与验证证据；例外必须登记原因、替代入口、验收人和复查条件。能力矩阵的 partial 不因封装 handler 自动变成完成。
- R2 包只作声明式数据和归属，R3 才研究执行身份与沙箱；安装启用、读取外发、应用内容分别批准。官方 module 接口不直接等同公开 SDK。

建议后续命令注册描述符统一声明：版本、参数/结果 schema、权限需求、结果类别、幂等/确认/恢复政策、所属模块。元数据帮助发现与自动检查，执行时仍做真实 guard；禁止把一个 `requiresConfirmation` 布尔值当作全部批准机制。

## 9. 性能、资源与可验证边界

保留 CONTRACTS 中已有输入/预览/首开预算和专项口径；本计划不把未通过的实测改成通过，也不降低原阈值。新增门槛先记为目标，测出基线后再固定。

| 关注点 | 架构措施 | 验证方式 |
|---|---|---|
| 启动 | 显式阶段、一个运行时所有者、按需加载非核心模块 | 隔离 Release 冷启动、每阶段故障、重试无重复监听/连接；分别记录总耗时与阶段耗时 |
| 大文档 | 原文本体不因每次查询复制；有界派生缓存、Worker 最新请求、旧结果释放 | 100k 与 1 MiB 分别测输入/预览/切换；保留慢样本和实际限制 |
| 导图 | 继续复用样式/测量/几何；按变更范围评估失效，视口裁切与虚拟大纲 | 同一合成图的编辑/新增/拖动 p95，多关系场景单列；不能以关掉关系换通过 |
| 视图查询 | 分页、有界批量 links、范围化索引 | 固定数据量记录查询次数、返回字节、SQL 计划、切项目旧结果拒绝 |
| 关闭 | 独立 flush、阶段追踪、未决阻断可重试 | 每个参与者 reject/悬挂/丢回执，其他域仍启动保存；不以强关冒充成功 |
| 长稳 | module disposer、Worker 取消、缓存预算/引用计数 | 自然 30 分钟和重复切换/启停；JS heap、renderer/native 私有内存分开，GC 诊断与自然样本分开 |
| 磁盘 | 活动任务容量、永久身份、WAL/临时文件实计 | 逻辑配额与物理大小分别报告；磁盘满不删未决任务或原身份 |

观测采用本地、有界、脱敏事件：启动/关闭阶段、operationId 的核验关联、队列长度、耗时、错误码、逻辑字节。正文、凭据、完整模型输入输出和源路径不进入普通诊断。恢复输入与诊断日志的保留目的严格分离。

不将模块行数、测试总数、工具数量作为架构成功标准；使用数据不丢、冲突可恢复、接口一致、真实性能和功能闭环作为证据。

## 10. 实施路线与可交付切片

实施顺序、W0–W10 到 D00–D42 的映射、依赖、估算、验收和回退统一见[开发计划](DEVELOPMENT_PLAN.md)及[任务台账](development-tasks.json)；本文只维护架构边界与理由，不另维护一套任务表。

主线为 R0 可靠性 → 真实传输验证与最小接缝 → R1-A；全产品模块化、知识链路与后续产品分别按门槛选择。T 在 R0 内的受控验证沿用 [AI ADR](AI_PLUGIN_ARCHITECTURE.md)，全量架构重构不作为 R0 发布前提。环境不足继续保留原阻断。

### 10.1 第一批可直接拆任务的工作项

从 [D00 基线](DEVELOPMENT_PLAN.md#d00)开始；启动诊断 [D01](DEVELOPMENT_PLAN.md#d01)、关闭参与者 [D04](DEVELOPMENT_PLAN.md#d04)、素材导入 [D05–D07](DEVELOPMENT_PLAN.md#d05)、首个 Markdown handler [D13](DEVELOPMENT_PLAN.md#d13)的具体输入、失败窗口、验证与回退只在对应任务卡维护，不打包成大重写。

## 11. 架构验收与决策维护

### 11.1 每类改动的最低验证

| 改动类型 | 必须验证 |
|---|---|
| 纯接口/模块提取 | 类型、lint、相关行为测试、build、依赖边界；不修改 v1 黄金基线容纳变化 |
| 正文/会话 | 原文保真、CRLF/Unicode、同实例/选区/滚动/undo、真实 IME；固定保存/未知/冲突/恢复 |
| 新事务/迁移 | 合成旧库升级、同 ID 同参/异参、竞态、回执丢失、各持久窗口中断、磁盘/权限失败、旧解码兼容 |
| AI/工具 | schema 正反例、权限/范围/撤销/确认、取消与重复收费、原任务重试、UI 一致性、真实模型闭环 |
| 文件/导出/备份 | 原生授权、路径/句柄身份、不覆盖、固定字节回读、引用完整、旧格式恢复、失败清理归属 |
| 生命周期/性能 | 独立 appId、合成数据、PID/EXE/StartTime/存储核验；自然长稳、真实关闭和人工项目 |

功能改动完成后运行项目要求的 Full 及对应专项；测试不能覆盖到的系统能力保留待验。结构提取不降低类型，不添加镜像实现的无意义测试；优先补真实失败窗口和行为契约。

### 11.2 决策归档与停止条件

本文负责模块边界与设计理由；开发计划和台账负责实施顺序与任务；CONTRACTS 负责不可破坏语义；专项规格负责具体协议；STATUS 只写真实完成与阻断。计划落地时更新对应主文档，不复制一套相同状态表。

出现以下情况应停止当前切片并缩小范围：必须整篇重序列化原文、必须清旧账本/草稿才能迁移、需要放宽 v1 或权限才兼容、两个入口开始双写、模块提取导致编辑实例重建、没有隔离身份就需要操作真实库。停止该切片不代表放弃其余独立工作。

允许重评的设计包括：触发器是否逐域迁为 SQLx、素材物理/逻辑表的具体迁移形式、知识包还是 v4、以后是否按对象细化提交并发。重评须提供具体痛点、测量与兼容方案。禁止把这些待定点包装成已完成基础设施。

## 12. 本次评审验证记录

已阅读 README、STATUS、DEVELOPMENT、CONTRACTS、PRODUCT、AI/MCP ADR、R1-A、持久化设计和相关 RFC/验收入口；抽查了启动/关闭、编辑保存、导图会话、素材、AI 审核、知识查询、Provider、MCP 适配及其迁移/测试。未扫描历史归档，未访问现用数据库或凭据，未调用云端模型。

2026-10-29 在当前工作树运行：

- 定向 Vitest：**8 个文件、245 项全部通过**。范围：workspace、sourceHistory、closeWorkspace、operationRecovery、v1ContractGolden、aiRepository、sqliteNoteRepository.integration、mindmap/workspace。覆盖现有保存/撤销/恢复/原子审核行为，不证明本文提出的未来接口已实现。
- `node scripts/check-writing-actions.mjs`：两份设计示例与 15 项负例通过；这是设计契约验证，不是 R2 产品验收。
- `python scripts/mcp-capabilities.py --check`：检查通过，输出 345 actions / partial 38 / fully verified MCP 0；保留既有覆盖事实。
- 新文档及修改入口的相对链接、结构与 whitespace 完成静态检查。

原始测试记录：[定向测试日志](audit/architecture-review-20261029-f9d41789/targeted-tests.log)（本机忽略目录，不作为仓库交付必需文件）。本轮未运行 Full、原生 Release、真实桌面/IME/模型/安装验收；不替换 STATUS 中现有 Rust 失败、启动失败与发布阻断结论。
