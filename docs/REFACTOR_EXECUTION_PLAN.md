# MosaicMind 后端与 UI 重构执行方案

日期：2026-11-04  
状态：执行方案，尚未实施  
适用范围：后端模块化、DSH 式官方插件运行时、工作台 UI 重构、AI/MCP 一致性与发布验收

本文是对现有设计和任务卡的综合说明，不是第二套路线图：当前事实以 [STATUS](STATUS.md) 为准，架构边界以 [ARCHITECTURE_PLAN](ARCHITECTURE_PLAN.md) 为准，AI/扩展准入以 [AI_PLUGIN_ARCHITECTURE](AI_PLUGIN_ARCHITECTURE.md) 及其专项规格为准，任务顺序、阶段门槛和估算以 [DEVELOPMENT_PLAN](DEVELOPMENT_PLAN.md) 与 [任务台账](development-tasks.json) 为准。本文中的阶段拆分和首 10 个工作日安排仅供理解/讨论；若与任务计划或台账不同，不构成排期、依赖或验收变更。

## 1. 目标与边界

MosaicMind 的重构目标不是把现有代码全部重写，而是把当前“可靠编辑内核 + 多个领域模块 + 组合根编排”演进为：

```text
宿主可靠内核
  ├─ 生命周期、授权、操作回执、保存/恢复、关闭保护
  ├─ SQLite、文件、凭据、窄原生事务
  └─ 版本化领域 handler 与查询接口

官方能力模块
  ├─ Markdown / 旧富文本
  ├─ 独立导图
  ├─ 素材与知识
  ├─ LaTeX（新增）
  ├─ 架构图 / 流程图 / 泳道图（按需新增）
  └─ AI / MCP 适配

受控扩展层
  ├─ 官方内置模块：静态注册与有限贡献点（对应 D21–D22）
  ├─ R2：声明式写作包与可携带数据
  └─ R3：只有在 R2 无法满足需求时，单独研究可执行扩展
```

此处的官方静态模块是宿主内部模块化工作，不等同于 AI/扩展 ADR 中的 R1-A，也不引入第三方代码加载；R2/R3 的准入仍完全按 ADR 执行。

本方案假定 DSH 指仓库现有架构文档中引用的 DeepSeek Harness。借鉴范围是服务定义、依赖声明、作用域、贡献注册和 disposer；该参考属于 developer preview，不作为稳定 ABI，也不引入整套 Node 运行时、Cordis 或任意第三方代码执行环境。

必须保留的约束：

- Tauri 2、React、TypeScript、SQLite、CodeMirror/TipTap 继续使用。
- Markdown `content.source` 仍是正文唯一权威；旧 TipTap 不静默转换。
- 现有编辑会话、选区、滚动位置、undo/redo、IME composition、保存快照、operationId、原始回执和 recoveryHold 不能被“通用编辑器”替换。
- 已应用迁移 0001–0020 不修改；新增结构从 0021 起追加并注册。
- v1 的 23 个 MCP 工具、请求/结果 schema、错误枚举和黄金测试冻结；v2 必须使用独立版本信封和独立解码路径。
- 不提供 `execute_anything`、任意 SQL、通配 `invoke`、模型自批、插件直接写库或插件直接改编辑器实例。
- R0 发布阻断未解除前，不以插件数量、UI 改版或新功能数量代替稳定性验收。

## 2. 当前事实与优先级

当前版本为 0.1.1，状态仍为暂不可发布。已有 Markdown、独立导图、素材、知识视图、AI 审核、MCP 和恢复链路，但 MCP 只有部分能力接入，桌面隔离启动、关闭超时、自然内存增长、人工输入、安装升级和真实模型会话仍有阻断或待验。

当前最重要的架构事实：

| 事实 | 影响 | 处理顺序 |
|---|---|---|
| `main.tsx` 顺序打开多个 Repository，异常统一成数据库错误 | 启动失败无法定位，重试可能重复资源 | 先做 `WorkspaceRuntime` 阶段诊断 |
| `closeWorkspace.ts` 已有保护，但视图 flush 可能顺序阻塞 | 某个视图挂起可能延迟其他正文保存 | 改成参与者清单、独立尝试、汇总阻断 |
| 素材文件发布与数据库登记跨两个边界 | 可能出现孤立文件、部分登记或响应不明 | 固定导入意图和原回执，再做窄事务 |
| `App.tsx` 同时负责导航、项目、素材、刷新、业务动作 | UI 重构容易产生第二套业务规则 | 先抽 handler/controller，再重排界面 |
| `application/service.ts` 混合授权、排队、账本、确认和领域执行 | 新模块难以复用，UI/MCP 容易不一致 | 分离协议、政策、操作生命周期、领域适配器 |
| `contracts.ts`、`mcp.ts` 和 `service.ts` 是静态 v1 接缝 | 不能把静态列表称为动态插件注册 | 先做有限官方静态注册，保持 v1 不变 |
| Repository 依赖应用层类型，部分查询没有显式 scope/分页 | 依赖倒置和跨项目安全不足 | 迁出端口、补 scope、版本和有界分页 |

执行原则是：先解除 R0 阻断，再提取可复用端口，再建立静态模块运行时，最后才评估声明式包和可执行扩展。

## 3. 目标后端架构

### 3.1 分层与依赖方向

```text
UI Shell / Feature UI
        ↓
Use-case handlers / Queries / View models
        ↓
Domain sessions / Policies / Ports
        ↓
Repositories / Native adapters / Workers
        ↓
SQLite / managed files / credential store / restricted HTTP
```

建议逐步建立以下目录，不要求一次移动全部文件：

```text
src/
  app/
    WorkspaceRuntime.ts
    bootstrapStages.ts
    moduleRuntime.ts
  workbench/
    Shell.tsx
    navigation.ts
    commandPalette.ts
    taskStatus.ts
  modules/
    documents/
      domain/
      application/
      ports/
      adapters/
      ui/
    mindmaps/
    materials/
    knowledge/
    knowledge-views/
    ai/
    latex/
    diagrams/
  application/
    v1/
    v2/
    access/
    operations/
    handlers/
  infrastructure/
    sqlite/
    native/
    files/
    credentials/
  shared/
    ids.ts
    results.ts
    scopes.ts
    versions.ts
```

依赖规则：

1. `domain` 不依赖 React、Zustand、Tauri、MCP、SQLite 或具体 Provider。
2. `application` 依赖领域和端口，负责上下文、授权、快照、任务和回执翻译。
3. `adapters` 实现端口，不把通用 `SqlClient` 或 `EditorView` 暴露给上层。
4. UI 只调用 handler/query 和只读 view model，不直接访问 Repository、SQLite、Tauri invoke 或插件私有 store。
5. 组合根可以装配实现和注入依赖，但不承载包专属业务分支。
6. AI、MCP 与 UI 调用同一 handler；协议层只做 envelope、授权上下文和结果适配。

### 3.2 WorkspaceRuntime

新增一个应用级资源所有者，解决 `main.tsx` 中资源创建、失败清理和重复初始化问题。它不重写现有业务状态机，只负责装配和生命周期。

启动阶段固定为：

```text
native-ready
  → database-ready
  → recovery-inspected
  → close-protection-ready
  → sessions-ready
  → modules-ready
  → ui-ready
```

每个阶段必须返回结构化诊断：`startupId`、`stage`、`errorCode`、`retryable`、`elapsedMs`、脱敏 detail。错误至少区分 SQL 插件未就绪、迁移失败、数据库权限/空间、恢复检查失败、模块初始化失败和关闭保护注册失败。

`WorkspaceRuntime` 要求：

- 启动幂等；重复重试释放本轮 listener、Worker、连接和临时资源。
- 核心存储、恢复和关闭保护未就绪时不开放写入。
- 非核心模块失败时可以降级为不可用，但如果它持有未决写入，必须继续参与关闭阻断和恢复核验。
- 关闭顺序固定为冻结新动作 → 各域独立 flush → 核未决任务/检查点 → 汇总阻断 → 释放派生资源 → destroy。
- 任一 flush reject 或挂起不能跳过其他参与者；超时只能显示“仍未核实”，不能强关冒充成功。

### 3.3 DSH 式服务与模块描述符

先定义内部 TypeScript 契约，只给官方静态模块使用。示意结构如下，字段在实现前用 Zod 冻结：

```ts
type ServiceToken<T> = {
  id: string;
  version: 1;
  __type?: T;
};

type ModuleScope = 'application' | 'project' | 'document' | 'session' | 'task';

type ModuleDescriptor = {
  apiVersion: 1;
  id: string;                 // 例如 core.documents.markdown
  version: string;            // 只允许宿主支持的 semver 主版本
  family: 'documents' | 'mindmaps' | 'materials' | 'knowledge' | 'ai' | 'latex' | 'diagrams';
  dependsOn: Array<{ id: string; range: string; optional?: boolean }>;
  services: {
    provides: string[];
    requires: string[];
  };
  scopes: ModuleScope[];
  contributions: {
    commands: string[];
    views: string[];
    providers: string[];
    exporters: string[];
  };
  activate: (host: ModuleHost) => Promise<ModuleActivation>;
};

type ModuleActivation = {
  dispose: () => Promise<void> | void;
};
```

`ModuleHost` 只提供明确的宿主服务：命令注册、有限 UI slot、查询/handler 注册、Worker 创建、日志、scope 生命周期和 disposer。它不提供数据库连接、任意 invoke、宿主全局 store、编辑器实例或凭据。

依赖解析器必须在激活前完成：

1. 校验模块 ID、版本、贡献 ID 和服务 token 格式。
2. 拒绝重复 ID、重复贡献、缺失必需依赖和循环依赖。
3. 按拓扑顺序激活，按反向顺序释放。
4. 任一模块激活失败，释放本次已激活模块；保留已有草稿、操作和恢复记录。
5. `dispose` 幂等；重复停用、切项目和窗口关闭都不能重复提交或泄露 listener。
6. 模块声明的 scope 只表示资源归属，不是代码隔离或权限授予。

### 3.4 Scope 与 disposer

作用域只允许宿主创建：

| Scope | 创建时机 | 典型资源 | 销毁时机 |
|---|---|---|---|
| application | 应用启动 | 命令、全局快捷键、只读配置 | 应用退出 |
| project | 项目切换 | 项目查询缓存、项目 Worker | 切项目或退出 |
| document | 打开对象 | 文档查询、附件投影 | 关闭对象 |
| session | 编辑器会话 | 编辑器绑定、滚动/选区监听 | 会话真正结束 |
| task | 长任务开始 | AbortController、进度订阅、临时文件 | 终态并完成核验 |

切换 Tab、模式或右侧面板不能销毁 session。停用模块不能清除草稿、unknown 操作、固定 intent 或恢复链。所有资源都必须有 disposer、取消入口和关闭状态。

### 3.5 Handler、操作和协议

将当前 `application/service.ts` 拆成四层：

```text
protocol adapter      v1/v2 JSON-RPC、MCP、内部 AI envelope
access policy         principal、scope、action、confirmation
operation lifecycle   operationId、task、recovery、cancel、retry、receipt query
domain adapter        notes/mindmaps/materials/knowledge/AI handler
```

每个公开能力必须登记：

- 稳定 action ID 和版本。
- 输入、成功 data、错误枚举的运行时 schema。
- scope、权限和人工确认条件。
- 幂等、取消、恢复、unknown 处理方式。
- UI、内部 AI、MCP 的调用入口和验证证据。

v1 保持原封包；v2 使用独立 `version=2` 描述符、错误和操作解码。不能把新命令塞入旧 `requests` 或旧 `scope_get.actions`。

## 4. 数据与持久化执行策略

### 4.1 迁移和原子性

- 0001–0020 只读兼容，禁止修改历史迁移。
- 新增迁移按实际工作树使用 0021+，先增读兼容，再切换唯一写入口。
- 不使用 renderer 跨 IPC 拼 `BEGIN/COMMIT`。
- 不同时保留两套“正式写入路径”；旧入口只能作为薄转发并最终调用新 handler。
- 任何跨文件系统与 SQLite 的动作都按可恢复任务处理，不宣称跨系统原子事务。

### 4.2 P0 素材导入重构

按现有 D05–D07 执行：

1. 先持久化固定导入意图：`operationId`、逻辑对象 ID、存储身份、目标项目、请求 hash。
2. 流式写入不可覆盖的受管文件，记录临时身份和文件摘要。
3. 用窄数据库事务一次登记逻辑素材、收件箱关联和原始回执。
4. finish、首条 INSERT、数据库 commit、响应回执前都注入中断测试。
5. 丢响应先查询原任务；只有确认没有引用且属于当前任务时才清理暂存文件。
6. 区分物理 blob 去重与项目逻辑素材归属；跨项目 hash 命中不得泄露其他项目对象。

### 4.3 AI/R1-A 数据边界

R1 只实施提案、固定 apply intent、预算 reservation、操作核验和恢复所需数据；不提前创建 R2 的插件 KV、安装接管和 owner 表。

AI 请求前固定 `ContextManifest`：目标对象、项目、revision、session、选区、实际片段、hash、Provider/model、提示版本和批准引用。生成失败、取消、超时、截断和未知 usage 分开记录；未知 usage 不写成 0，不自动重发可能收费的请求。

apply 只允许当前活动对象、同会话、同快照；补丁通过现有 editor/save coordinator，一次 transaction、一次 undo。创建新对象时不切走原草稿。claim 或执行结果不明时查询原 operation，不重放未知 patch。

### 4.4 R2/R3 停止条件

只有在 R1-A 稳定且存在重复写作需求时进入 R2：声明式包、包 hash、scope、安装/启用批准、可携带数据和有限 KV。只有明确 R2 缺口、完成独立安全研究并有专用隔离环境时，才进入 R3 可执行扩展研究。R3 研究失败时保持关闭，不提供全权限回退。

## 5. UI 重构蓝图

UI 目标是成熟的桌面工作台：信息密度高、状态清晰、路径稳定、少装饰、适合持续写作与知识整理。不会用营销首页、装饰性卡片堆叠或大面积渐变替代工作流。

### 5.1 目标信息架构

```text
应用壳层
  ├─ 项目切换器 / 全局搜索 / 命令面板 / 任务与连接状态 / 设置
  ├─ 主导航
  │   ├─ 文档
  │   ├─ 素材
  │   ├─ 知识
  │   ├─ 图示
  │   ├─ AI 审核
  │   └─ 扩展与设置
  ├─ 工作区
  │   ├─ 对象列表或资源树
  │   ├─ 编辑器/画布/查询视图
  │   └─ 检视器/任务/历史/来源
  └─ 状态栏
      ├─ 保存状态
      ├─ 当前 revision/session
      ├─ 未决操作与恢复入口
      └─ 当前 scope/离线状态
```

现有 `App.tsx` 的功能迁移关系：

| 当前实现 | 目标归属 |
|---|---|
| `App.tsx` 顶层导航、主题、面板开关 | `workbench/Shell.tsx` 与 shell store |
| 项目创建/切换/刷新 | `project` handler + `ProjectSwitcher` |
| `FileWorkbench` | `modules/documents/ui/DocumentBrowser` |
| `EditorHost`、Markdown 设置 | `modules/documents/ui/editor`，保持 session 不变 |
| `MindmapWorkbench` | `modules/mindmaps/ui`，按命令/IO/检视器拆分 |
| `KnowledgeViews`、`CanvasView` | `modules/knowledge-views/ui`，只消费有界查询 DTO |
| `AnalysisReviewPanel` | `modules/ai/ui`，展示 attempt/proposal/apply 状态 |
| 素材导入区 | `modules/materials/ui`，绑定持久任务和逐文件状态 |
| `closeWorkspace` 状态 | shell 只展示，实际由 `WorkspaceRuntime` 持有 |

### 5.2 桌面布局

桌面宽屏使用三栏工作台：左侧对象/范围，中间编辑或视图，右侧检视器/任务。小屏保留同一信息架构，左侧和右侧改为抽屉，编辑器和画布始终优先可见。切换面板不重建编辑器，不丢选区、滚动或撤销历史。

建议断点：`<800`、`800–1050`、`1050–1280`、`>=1280`。布局使用稳定的 grid track、`minmax(0, 1fr)`、容器查询和显式 `aspect-ratio`，避免动态文本、状态标签和图标导致布局跳动。

### 5.3 设计系统

先建立 `src/workbench/design-tokens.css`，组件只引用语义 token：

- 颜色：`--color-bg`、`--color-surface`、`--color-panel`、`--color-text`、`--color-muted`、`--color-border`、`--color-focus`、`--color-danger`、`--color-warning`、`--color-success`。
- 间距：4/8 基线，组件内 8/12/16，区域间 24/32。
- 字体：Segoe UI/系统中文字体；正文不低于 13px，重要阅读区按内容密度调整，避免使用负字距。
- 圆角：普通控件 4–6px，真正的卡片/对话框不超过 8px。
- 图标：统一使用现有 lucide 图标体系；图标按钮必须有 `aria-label` 和 tooltip。
- 状态：保存、冲突、unknown、recoveryHold、离线和权限状态同时使用图标、文字和颜色，不能只靠颜色。
- 动效：只用于面板展开、任务状态变化和空间连续性；尊重 `prefers-reduced-motion`，不阻塞输入。

### 5.4 关键页面工作包

**Workbench Shell**

- 项目切换、当前 scope、全局搜索、命令面板、主题、连接状态和任务入口。
- 只管理导航和视图生命周期，不直接执行领域写入。
- 启动错误显示具体阶段和可用重试入口。

**文档工作区**

- 文档树/列表、编辑器、目录、历史、附件和保存状态。
- Markdown source/分栏/预览模式继续共享同一 session。
- 把冲突、unknown、recoveryHold 作为可操作的状态条，不做假进度。

**素材与知识工作区**

- 素材导入显示真实逐文件进度、取消、失败项重试和操作 ID。
- 知识图谱、时间线、画布使用各自 DTO 和工具栏，不共享绘图库对象。
- 来源跳转显示 source revision/hash 和无法定位原因。

**AI 审核工作区**

- 来源清单、外发批准、模型/费用/usage unknown、生成阶段、候选差异、应用/拒绝。
- apply 前明确展示目标对象、会话、快照和选区；过期时保留候选，不自动覆盖。
- 任务面板区分生成重试、原操作核验、写入重试和取消，不使用一个“重试”按钮混淆语义。

**扩展与设置工作区**

- 第一阶段只展示官方静态模块、版本、依赖、贡献点、启用状态和失败原因。
- 安装/启用、读取/外发、提案/应用分开表达和确认。
- R2 包显示来源身份、hash、scope、配额和可携带数据；卸载默认保留数据，不自动删除草稿或操作记录。

### 5.5 UI 验收

- 键盘：Tab 顺序与视觉顺序一致；命令面板、抽屉、对话框可用 Escape 关闭并恢复焦点；拖拽动作有按钮/键盘替代。
- 可访问性：焦点环可见，图标按钮有名称，表单有 label 和字段级错误，动态任务状态使用有限 live region。
- 主题：深色和浅色分别检查正文、辅助文字、边框、焦点、禁用和状态颜色对比度。
- 响应式：小窗口无横向滚动，窄屏优先保证编辑区和当前任务，长标题、路径、ID 可换行或通过 tooltip 展开。
- 性能：大列表虚拟化；编辑/预览/布局保持 Worker；面板切换不重复初始化 repository、session 或 Worker。
- 视觉回归：固定桌面宽屏、窄窗、浅色、深色、键盘焦点和 reduced-motion 截图；截图只写入忽略的 `docs/audit/`。

## 6. 分阶段执行路线

以下阶段只用于说明工作包之间的关系，不重复估算。阶段投入与依赖以开发计划及任务台账为准；多人开发时只并行无迁移/同文件冲突的任务。

### 阶段 A：R0 可靠性封板

对应现有 D00–D11。

交付：启动阶段诊断、隔离 SQL 启动修复、原生测试资源释放、独立 flush、素材失败窗口修复、跨项目素材边界、MCP 阶段一剩余验收、关闭/内存归因、人工与安装验收。

门槛：Full、Rust、桌面、关闭、素材和人工验收结论均适用于同一候选；仍有发布阻断时暂停后续产品扩展。

### 阶段 B：T 与 R1-A 官方 AI

对应 D12–D20；T 的先决条件和 R1-A 入口门槛以 AI ADR、开发计划及台账为准。

交付顺序：

1. D12：真实 WebView 传输验证，确认 G-mini 窄原生认证路线。
2. D13：提取领域端口和首个 Markdown handler。
3. D14：独立 v2 协议和操作解码。
4. D15：原生认证传输，迁移旧 Provider，密钥不返 renderer。
5. D16：提案、操作、预算和 guarded claim 持久化。
6. D17：固定上下文与单次生成。
7. D18：apply、保存、恢复和 unknown 核验。
8. D19：官方 AI 面板、任务面板和 v2 MCP 工具。
9. D20：真实模型、冲突、取消、撤权和费用重试验收。

### 阶段 C：模块运行时与 UI 壳层

对应 D21–D23，前置和验收以任务台账为准。这里的模块运行时和 UI 壳层工作安排在 R1-A 稳定之后，不改变 AI ADR 的阶段定义。

实施顺序：

1. 在现有 `main.tsx` 周围建立 `WorkspaceRuntime`，先只迁移生命周期和资源所有权。
2. 把 `App.tsx` 拆成 Shell、导航、项目切换、任务状态和面板容器。
3. 提取 Markdown、导图的公开端口；旧入口保留薄转发。
4. 建立静态模块 descriptor、service registry、依赖解析和 disposer。
5. 把 Markdown 和独立导图登记为第一批官方模块。
6. 建立有限命令、视图、Provider、导出 slot；禁止包专属分支继续增长。
7. 建立 design tokens、状态组件、任务面板和响应式三栏/抽屉布局。
8. 运行模块切换、项目切换、重复初始化、失败激活和关闭 disposer 测试。

### 阶段 D：素材与知识模块化

对应 D24–D30。

交付：逻辑素材/物理字节分离规格与迁移、SourceAnchor 版本化、知识有界查询与分页、时间线批量查询、多视图失效与布局冲突保护、KnowledgePackage v1 独立导出/恢复。

数据迁移要求先做旧库夹具、增读兼容、双版本回读和中断恢复，再切唯一写入。知识成果包不能偷偷扩展文档备份 v3，也不能携带 live Grant、凭据或可自动重放的未决任务。

### 阶段 E：能力逐项接入与发布审计

对应 D31–D36；其中 D35 只在本阶段列入能力接入，不重复归入阶段 C。

按动作而非页面接入：

1. 笔记文件、历史、设置。
2. 独立导图剩余能力。
3. 素材分析和审核。
4. 图谱、时间线、画布。
5. 连接身份、脱敏诊断和任务查询。

每项能力必须同时具备 UI handler、内部 AI handler、MCP v2 工具、schema、权限/冲突/取消/恢复测试和能力矩阵记录。`partial` 不能因为加了一个按钮而改成 `complete`。

### 阶段 F：按需能力与扩展研究

对应 D37–D42，只有实际需求和入口门槛满足才执行：

- D37：独立导图 AI 生成与提案。
- D38：显式控制的补全，先完成 IME、候选窗和 Tab 语义验收。
- D39：Markdown 结构导图，限定 source patch 和语法范围。
- D40：声明式写作包与两个真实例包。
- D41：有真实需求时实现 package KV、owner 和 scope 生命周期。
- D42：R3 可执行扩展限时研究；研究失败则维持关闭。

## 7. 首个 10 个工作日的具体任务

这是按当前任务卡整理的示例节奏，不替换现有任务台账或开发计划中的周期建议；具体开始时间、依赖和投入均以任务台账为准：

| 日程 | 任务 | 产出 | 验收 |
|---|---|---|---|
| 1 | D00 基线和候选身份冻结 | 基线、隔离 appId/路径、检查命令 | DOC |
| 2–3 | D01 启动阶段诊断 | 分阶段 bootstrap 与本轮 attempt disposer、结构化错误；完整 `WorkspaceRuntime` 归 D21 | CORE/LIFECYCLE |
| 3–5 | D02/D03 | 隔离 SQL 启动复现、原生资源释放修复 | NATIVE/DESKTOP |
| 4–6 | D04 | 关闭参与者清单、全部 flush 尝试和阻断汇总 | LIFECYCLE/SAVE |
| 5–7 | D05 | 素材失败窗口与跨项目最小复现 | MATERIALS |
| 7–10 | D06/D07 | 固定素材意图、原回执、项目归属边界 | PERSISTENCE/CONTRACT |

第 10 日只做阶段检查，不开始 UI 大改。只有 D01–D07 的证据稳定后，才进入 D08–D12 或同步准备 UI 设计 token 文档。

## 8. 测试、观测与质量门槛

### 8.1 自动化测试

- 单元：descriptor schema、依赖拓扑、版本范围、scope、disposer、handler 输入输出和错误映射。
- 集成：模块激活/失败回滚、项目切换、任务取消、原回执查询、SQLite 事务和迁移夹具。
- 合约：v1 golden 不变；v2 正反例、未知字段、未知版本、越权 scope、异参数 operationId。
- 原生：Tauri 命令权限、文件身份、凭据不返 renderer、磁盘满和临时文件清理。
- 桌面：独立 appId、合成数据库和合成文件；每次写入/结束进程前核实 PID、EXE、StartTime、身份和存储路径。
- UI：键盘焦点、主题、窄窗、任务状态、真实错误/取消/重试、编辑器 session 不重建。

### 8.2 性能与长稳

记录启动总耗时和每阶段耗时、模块激活耗时、Worker 数量、任务队列长度、查询次数、返回字节、JS heap 和 native private memory。保留自然样本和含 GC 的诊断样本，不用强制 GC、删历史或提高预算制造通过。

继续使用已有门槛：Markdown 100k/1 MiB、导图 4800 节点及复杂关系、30 分钟自然长稳和正常关闭。新插件运行时增加：重复启停 100 次、项目切换 100 次、模块激活失败恢复、Worker 取消后无残留。

### 8.3 观测数据

普通诊断只记录脱敏的启动阶段、operationId 关联、队列长度、耗时、错误码和逻辑字节。正文、凭据、完整模型输入输出和真实源路径不进入普通日志。原始日志和截图写入已忽略的 `docs/audit/`。

## 9. 回滚与故障处理

代码重构按切片提交，推荐顺序：

1. 纯接口/适配器提取。
2. WorkspaceRuntime 和静态模块运行时。
3. 单个官方模块迁移。
4. UI Shell 迁移。
5. 新增迁移和唯一写入口切换。

每个切片必须有关闭开关或降级路径：

- 模块激活失败：回到旧官方入口，保留草稿和操作。
- UI Shell 失败：保留旧布局作为临时壳，领域 handler 不回退到第二套实现。
- 新迁移失败：阻止写入并显示恢复入口，不删除数据库、不清空 journal、不降级覆盖。
- v2 工具失败：关闭 v2 发现/调用，v1 保持原黄金契约。
- AI 传输失败：禁用生成写入，保留只读查询、候选和原任务核验，不退回 renderer 读取密钥。
- R3 研究失败：扩展能力保持关闭，不使用全权限回退。

数据库已升级后不承诺直接降级 EXE；必须提供前向修复、导出或独立恢复路径。

## 10. 完成定义

后端重构完成的证据不是“有插件目录”，而是：

- 核心启动、关闭、保存、恢复和素材任务有阶段状态、原回执和可恢复失败。
- Markdown、独立导图至少通过同一套静态模块注册、依赖校验、scope 和 disposer。
- 第二个官方能力模块可以只增加 descriptor、handler、view 和测试，不修改既有领域业务路由。
- UI、内部 AI、MCP 对同一动作返回同一对象 ID、revision、operation 状态和错误语义。
- v1 golden 完整通过，v2 有独立 schema 和能力登记。
- 所有新写入都有权限、冲突、取消、幂等、丢回执、磁盘满和恢复测试。
- 仍未接入的能力在矩阵中明确标记 partial/unsupported，并写明原因、替代入口、验收人和复查条件。

UI 重构完成的证据是：

- Shell 只管理导航、焦点、主题和面板；领域写入由 handler 完成。
- 三栏桌面布局、窄屏抽屉、键盘路径、焦点恢复、主题和 reduced-motion 均通过验收。
- 面板切换、模式切换和项目查询不会重建正在编辑的 session。
- 保存、冲突、unknown、recoveryHold、权限和任务状态都有真实可操作入口。
- 大文档、大导图和长任务不因 UI 重构降低原有性能或可靠性门槛。

## 11. 最终建议

建议执行脉络为“R0 可靠性 → T/R1-A 官方 AI 与 handler → D21–D23 WorkspaceRuntime/静态模块/UI Shell → D24–D30 知识与素材模块化 → D31–D36 能力接入 → D37–D42 按门槛选择”。实际顺序、阶段门槛和任务状态以开发计划与台账为准。第三方代码平台、通用组件树、云同步和全量重写均不属于当前门槛内的工作。

本方案与现有 `docs/DEVELOPMENT_PLAN.md`、`docs/development-tasks.json`、`docs/ARCHITECTURE_PLAN.md`、`docs/CONTRACTS.md` 和 `docs/AI_PLUGIN_ARCHITECTURE.md` 配套使用。任务状态、依赖、估算、证据和验收人仍以开发计划及现有台账为唯一事实来源。
