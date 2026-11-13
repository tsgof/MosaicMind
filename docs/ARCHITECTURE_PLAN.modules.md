# MosaicMind 整体架构评审与演进计划：modules

[返回总览](ARCHITECTURE_PLAN.md)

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

每种新类型先交付可独立验收的创建、编辑、预览、保存/恢复与导出闭环，再扩大互转范围；新资源提供作用域、预算、取消和 disposer。具体任务入口见[开发计划](DEVELOPMENT_PLAN.extensions.md#多元文档方向待拆分)。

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
