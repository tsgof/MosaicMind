# MosaicMind 可执行开发计划

日期：2026-10-29。状态：**待实施计划**。范围：从当前可靠性修复，到官方 AI，再到模块化、知识闭环与能力接入；条件性功能单独排期。本文件不代表已解除发布阻断，也不授权提交、发布、使用真实数据或自行批准模型外发。

设计依据：[整体架构计划](ARCHITECTURE_PLAN.md)。任务状态、依赖、工作量、负责人和证据的唯一台账：[development-tasks.json](development-tasks.json)。[重构执行方案](REFACTOR_EXECUTION_PLAN.md)提供后端与 UI 工作包的综合说明；与本计划或台账不一致时，以本计划的阶段门槛及台账记录为准。协议细节继续在 [CONTRACTS](CONTRACTS.md)、[AI ADR](AI_PLUGIN_ARCHITECTURE.md)、[R1-A](ai/R1A_SPEC.md)、[持久化设计](ai/PERSISTENCE_DESIGN.md)维护；当前事实见 [STATUS](STATUS.md)。

## 1. 交付目标与执行方式

交付顺序为：**现有功能可可靠验收 → 官方 Markdown AI 可用 → 工作台和知识链路模块化 → 既有能力逐项接入 AI/MCP → 按需求增加多元文档/图示、导图/补全/模板包。** 保留 Tauri/React/SQLite，重设模块职责，不先换技术栈。产品长期定位见[多元文档处理瑞士军刀](PRODUCT.md#多元文档能力范围)。

本计划包含 43 个任务/工作包，D00–D42。D00–D20 是当前主线；D21–D36 是 R1-A 稳定后可选择执行的完整改造范围；D37–D42 有独立需求门槛，不是必须顺序做完的发布清单。D31–D34 是按动作拆分的接入工作包，开始时必须再拆为可独立验收的小任务。

### 如何开始一个任务

1. 阅读 README、STATUS 和该任务的台账记录；只补读卡片列出的模块/专项规格，不重扫归档。
2. 检查 `dependsOn` 已验收、`entryGates` 已满足。默认先做 **D00 → D01 → D02**；D03、D05 可独立准备。当前不启动产品级 R1/R2/R3。
3. 保留现有未提交工作；需要分支时采用 `codex/` 前缀。先登记任务范围与验证方法，再改实现；不自动 commit/push。
4. 每个切片只改一个业务闭环。一般控制为 1–3 人日可评审；超出就按失败窗口或用户动作拆分，不以删测试缩短。
5. 运行任务指定检查组及通用完成标准，将原始证据写入新建的 `docs/audit/<任务ID>-<唯一轮次>/`。
6. 更新台账的实际负责人、证据、耗时和状态；更新对应事实主文档。未验系统能力仍保留阻断。

台账状态：planned（未开始）、ready（依赖满足）、in_progress、blocked（写明缺少什么）、verified（通过卡片验收及通用标准）。没有证据链接和验收人不能标 verified；`dependsOn` 表示该依赖已通过，不仅是代码写完。

### 阶段、粗估与排期

估算以 1 名熟悉项目的主开发者为基准，人日包含实现、对应自动测试及文档；不含等待配置/隔离环境，人工操作按实际投入计。角色可由同一人承担，但真实系统验收必须有实际操作者。下表由任务台账汇总，是初始估算，不是完成承诺。

| 阶段 | 任务 | 初始投入 | 退出条件 |
|---|---|---:|---|
| R0 可靠性 | D00–D11 | 16–34 人日 | 原发布阻断及本轮修复全部有实际结论；未验不得放行 |
| T 传输验证 | D12 | 0.5–1 人日，时间盒 | 云端/localhost 可行性与 G-mini 成本报告；未决就重估 |
| R1-A 官方 AI | D13–D20 | 19–36 人日 | 原生认证、生成/提案/apply/恢复及 UI/MCP 真实闭环 |
| 全产品改造 | D21–D36 | 45–86 人日，接入工作包置信度较低 | 模块边界、知识可携带性、能力逐项验收，不以工具数量代替 |
| 可选产品增量 | D37–D39 | 12–21 人日 | 各自通过，不互相替代 |
| R2 声明式包 | D40–D41 | 7–13 人日 | 实际需求成立；KV 无需求则不做 D41 |
| R3 可行性研究 | D42 | 最多 5–10 人日 | 1–2 周内形成可核验结论；不包含平台产品开发 |

R0+T+R1-A 共 35.5–71 人日；再加全产品改造约 80.5–157 人日。规划时另预留约 25% 未知问题缓冲；到每阶段入口重新估算，不能把缺 VM/真实模型配置的等待折算为确定上线日期。

建议前两个工作周期：第一周期完成 D00/D01 并定位 D02，独立处理 D03/D05；第二周期集中 D04/D06/D07，之后进入 D08/D09。每周期以完成证据为边界，任务未通过顺延。多人开发只并行无文件/迁移冲突的任务；原生构建、桌面和性能轮次串行。此处是排期建议，不启动子代理或新聊天。

```mermaid
flowchart LR
  A[D00 基线] --> B[D01-D07 可靠性修复]
  B --> C[D08-D11 R0 验收]
  B --> T[D12 受控传输验证]
  C --> D[D13-D16 接口与持久化]
  T --> D
  D --> E[D17-D20 R1-A]
  E --> F[D21-D36 全产品改造]
  E --> G[D37-D39 按需产品增量]
  E --> H[D40-D41 按需声明式包]
  H --> I[D42 有明确缺口才研究]
```

图为阶段概览，精确依赖以台账为准；例如 D37 还依赖导图接入，D40 还依赖静态贡献点。

## 2. 通用完成标准、回退与外部依赖

### 所有功能任务的完成标准

- UI、内部 AI/MCP 调用同一类型化用例或查询；输入/输出有运行时 schema，结果可查询核验。旧能力未接入如实登记；新增动作不能仅有按钮。
- 原文权威、IME、会话/选区/滚动/撤销和原保存协议不变。unknown/conflict/recoveryHold 保留固定意图与草稿；不能提升 revision 重放。
- 单条 SQL 触发器与窄原生事务继续作为原子边界；跨 IPC 多次调用不称事务。迁移只能追加，序号按实施时最新版本分配，不预占 0021。
- 覆盖范围/授权、异参同 ID、并发、取消、丢响应、恢复和界面一致性；按任务影响选择有意义测试。不能新增 `any`、放松断言或更新 v1 黄金基线使破坏通过。
- 新能力同步对应工具和能力清单；系统/人工例外记录原因、替代入口、验收人、复查条件。R0 若新增可见恢复/查询动作，同批提供最小独立版本接口，不扩 v1；D14 复用该接缝，不能因此提前搭平台。
- 有真实错误、阶段、重试、键盘/焦点、浅深主题及小屏路径；没有总量时不显示虚假百分比。AI 不自批上传/应用。
- 相关检查通过后运行项目要求的 Full 和专项。无法做的系统验收写明缺口，任务不得把“自动测试通过”写成“产品已可发布”。
- 完成记录说明改了什么、哪些数据可能受影响、验证范围和回退方式；只保存必要结论，原始日志在忽略目录。

### 回退代码（各任务引用）

| 代码 | 方式 |
|---|---|
| R-A | 无持久格式变化：回退该切片代码，保留原始数据与证据；不得覆盖用户其他未提交工作 |
| R-B | 有新增数据/迁移：关闭新动作准入，继续提供旧数据读取及原任务核验；前向修复，不直接降级 EXE/删表 |
| R-C | 外部请求/已提交副作用：取消尚未开始部分，已执行的核原结果；保留 unknown、预算预留与回执，不假回滚 |
| R-D | 条件研究：停止研究/启用入口，清理该研究拥有的派生资源；不删除草稿、任务或恢复链 |

### 已知外部依赖

| 依赖 | 当前状态 / 影响 | 解除方法 |
|---|---|---|
| 可还原 Windows VM/独立账户及专用测试卷 | 当前缺少；阻断 D10 的安装、升级、卸载、真实 ACL/满盘/断电和相应发布结论 | 准备后按人工验收执行；不在现用账户替代 |
| 专用真实 MCP 宿主模型配置 | 当前缺少；阻断 D08 真实模型部分 | 独立配置、合成正文、明确读取/外发范围与费用；不读取现用登录/密钥 |
| T 的云端与 localhost 模型 | 当前未验；阻断 D12/后续认证边界验收 | 明确 endpoint/模型、专用凭据和可用本地服务，批准合成请求范围 |
| 人工 IME、读屏、DPI 操作者 | 尚待安排；影响 D10、D20 及补全/结构导图 | 登记环境版本、操作者与真实操作证据 |
| R1-A 后功能范围 | 条件性；不是现在的产品实施授权 | 到阶段入口按收益选择，继续使用已有 ADR 门槛 |

缺依赖时继续无依赖的故障复现、单元/迁移测试及必要设计；不将阻断任务伪装完成，也不以建设 R2/R3 消耗等待时间。

## 3. R0：可靠性修复与发布门槛

<a id="d00"></a>
### D00 冻结开发基线与隔离验证入口

**位置**：README、STATUS、DEVELOPMENT、`scripts/run-checks.ps1`、桌面 runner、验收索引。只记录当前树和实际版本，不归档扫描。

**实施**：记录 HEAD、未提交清单、锁文件/迁移版本、Node/Rust/WebView2、合成目录；建立本轮证据目录。核对将运行的 runner 在写入/结束进程前检查 PID/EXE/StartTime/appId/存储。`run-desktop-regression.ps1` 当前存在按端口/命令行/孤儿 debug 进程筛选的清理逻辑，未经收紧和复核，不作为本计划默认入口；优先核验现有独立 Release runner。统一检查数量以当前 run-checks 代码为准，旧回归文档的数字不得直接复制。

**验收**：DOC；记录允许使用的具体 runner、环境与限制；不启动真实默认应用、不删除存量目录。**回退**：R-A。**产出**：基线清单与脚本使用边界；D01/D03/D05 可开始。

<a id="d01"></a>
### D01 启动阶段诊断与重试清理

**位置**：`src/main.tsx`、`src/startup.ts`、`src/repositories/openRepository.ts`；必要时新增内部 bootstrap 类型/测试。

**实施**：将 native/数据库/恢复检查/关闭保护/会话/连接初始化标成有限阶段；为当前 attempt 统一持有 disposer。区分模块导入失败、数据库打开/迁移、权限/磁盘、恢复和监听失败；只记录脱敏错误码与耗时。重试释放本次资源，过期异步结果不得设置新 runtime。

**验收**：CORE、LIFECYCLE；每阶段 reject、重试、组件卸载/StrictMode、迟到完成均覆盖；关闭保护或恢复检查失败不开放写入，重试不重复监听。**回退**：R-A，不改库格式。

<a id="d02"></a>
### D02 修复隔离 SQL 启动失败

**位置**：D01 模块、`src-tauri/src/lib.rs`、Tauri capability/config、隔离 runner。先用 D01 诊断确认真实失败点。

**实施**：在新 appId/合成路径重现，核插件注册、命令权限、迁移执行、目录/连接就绪和异常链；只修改已证实根因。多次 Database.load 本身不能证明多物理连接，禁止凭猜测换数据库插件或清库。

**验收**：CORE、NATIVE、DESKTOP；同一候选至少三次正常独立启动，覆盖空库首次迁移、同隔离库重开、受控打开失败后重试；首次编辑、保存、正常关闭与回读一致。**回退**：R-A；涉及迁移则 R-B。失败时保留身份与阶段证据。

<a id="d03"></a>
### D03 修复原生测试环境与资源释放

**位置**：`src-tauri/src/document_backup_tests.rs`、`document_export.rs` 及实际失败测试、`scripts/run-checks.ps1`。

**实施**：重现 STATUS 所列 TEMP 拒绝、备份清理占用、导出发布权限；区分测试目录/句柄生命周期与产品错误。仅对子进程使用独立临时目录，退出恢复环境；正确等待数据库/文件句柄释放。不得吞掉删除/发布失败、降低权限断言或永远只串行跑测试。

**验收**：NATIVE；原失败用例单跑与 Rust 全库默认并发均通过；失败根因、修复和临时目录策略有记录。**回退**：R-A。环境问题未定位不能宣布 Full 通过。

<a id="d04"></a>
### D04 关闭 flush 独立尝试与阻断汇总

**位置**：`src/lifecycle/closeWorkspace.ts`、`src/state/viewWorkspace.ts`、`src/main.tsx` 和关闭测试。

**实施**：先固定有真实依赖的阶段；让视图 flush 拒绝/悬挂不阻止正文、导图及其他独立参与者启动。视图内部逐项捕获并汇总；保留未决状态、真实阶段、可核重试和单一 close handler。Promise 超时仅用于显示仍未核实，不触发强关或第二次并发提交。

**验收**：LIFECYCLE、SAVE、DESKTOP；每个参与者 reject/悬挂、重复关闭、进入提交后取消、错误后重试，其他独立保存被尝试且阻断 destroy；正常关闭满足既有预算。**回退**：R-A；不重置 pending/恢复链。

<a id="d05"></a>
### D05 素材导入失败窗口与跨项目复现

**位置**：`src/services/assetImporter.ts`、`assetStorage.ts`、`src/repositories/libraryRepository.ts`、`src-tauri/src/asset_files.rs`、素材合成库测试。

**实施**：写能失败的行为测试：finish 后中断、素材 INSERT 后收件箱 INSERT 失败、commit 成功但响应丢失、软删除后同 hash、跨项目与并发同 hash。核对 .part/.bin、素材行、收件箱、重复返回与任务状态；区分 mock 与真实 SQLite/文件证据。

**验收**：MATERIALS；形成最小复现与失败窗口表；若某风险未复现如实注明，不为了证明计划制造假故障结论。**回退**：R-A。产物作为 D06/D07 的回归输入。

<a id="d06"></a>
### D06 素材固定意图与原子登记修复

**位置**：D05 模块、窄素材 Repository/原生命令、追加迁移及注册、导入 UI/关闭参与者。

**实施**：先固定 operationId、逻辑对象 ID、存储身份、请求摘要和目标；持久意图后发布不可覆盖文件。素材行/收件箱/原回执在一次数据库事务登记。原请求检查、提交、核验分别明确；文件发布与 DB commit 之间按可恢复任务处理，不假称跨文件系统事务。失败先核原回执，确定无引用且属于本任务才清理。

**验收**：MATERIALS、PERSISTENCE、NATIVE、DESKTOP、CONTRACT；D05 所有窗口、同 ID 异参、磁盘满、关闭等待、重启原任务继续均核验；不误删历史/其他引用。新增可见查询/重试提供最小版本化适配并登记能力。**回退**：R-B/R-C。

<a id="d07"></a>
### D07 跨项目重复素材的最小边界修复

**位置**：LibraryRepository、assetImporter、素材重复提示、对应查询/测试。

**实施**：按明确目标项目处理重复项；当前全局 sha256 唯一未改变前，跨项目命中返回清晰受限结果，不能直接暴露另一项目对象或静默挂接。若要求保留跨项目已有体验，应先设计授权引用方案，不靠删 UNIQUE 绕过。软删除同 hash 行如何恢复/拒绝明确呈现。

**验收**：MATERIALS、CONTRACT；项目 A/B 相同字节不串归属，授权不可通过 hash 推断别的项目内容；同项目合法重复不新建多份。**回退**：R-A；本任务不提前重建全部素材表，长期由 D25 完成。

<a id="d08"></a>
### D08 MCP 阶段一剩余验收

**位置**：`src/application/`、`src-tauri/src/external_connections.rs`、`scripts/mcp-gates.mjs`、`mcp-desktop.mjs`、`mcp-documents.mjs` 与 [MCP 验证](mcp/verification.md)。

**实施**：复用现有固定身份、容量和恢复代码，不重做已实现阶段。逐项补真实宿主模型、双客户端/UI 冲突、确认续办、撤权/取消/提交竞态、丢回执、renderer 崩溃、跨用户负例及长期资源预算；人工批准继续在可信界面进行。

**验收**：CONTRACT、MCP、DESKTOP；真实模型产生业务动作并核保存结果，discovery/SDK 直调单列；每次重连重新授权且不继承批准；unknown patch 不重放。缺专用模型时该部分 blocked，其他可执行测试继续。**回退**：R-A/R-C。

<a id="d09"></a>
### D09 关闭超时与自然内存性能归因修复

**位置**：关闭观测、Markdown/导图 Worker 与缓存、会话/disposer，以及现有性能驱动。

**实施**：用同候选/相同夹具复测关闭超时、导图自然 native 内存增长和慢交互；区分引用泄漏、分配器/缓存、WAL/句柄及正常历史增长。先记录再修，禁止直接加预算/强制 GC/删历史换通过。不把 D04 的风险推断当原关闭故障根因。

**验收**：PERFORMANCE、DESKTOP；自然 30 分钟、正常关闭、前后同夹具对比；慢样本全保留，明确已解决和未归因项；100k/1 MiB 与导图复杂关系单列。**回退**：R-A。未解决的原阻断继续保留。

<a id="d10"></a>
### D10 人工输入、系统和安装升级验收

**位置**：[人工验收](verification/manual-acceptance.md) M01–M07、独立候选/旧包、对应隔离 runner。

**实施**：真实微软拼音/百度候选、大粘贴/位图、拖放/附件另存、键盘/读屏、物理 DPI、外部阅读器；在可还原环境测试干净安装、真实旧版本升级、卸载重装保留、OS 满盘/ACL/断电。旧包先核来源/哈希，不用新库改迁移号冒充升级。

**验收**：MANUAL；每项记录环境、候选 SHA、操作者、实际步骤、结果、证据和时间。已知没有 VM 的项目保持待验，不能在现用账户补做。**回退**：恢复隔离环境快照，产品修复走 R-A/R-B；不触碰真实数据。

<a id="d11"></a>
### D11 R0 候选封板与门槛核对

**位置**：Full runner、STATUS、MCP/人工/性能专项结论、候选构建清单。

**实施**：固定同一候选源码状态与二进制哈希，运行 FULL；核所有依赖证据适用于该候选，修复后受影响专项重跑。原冻结 T14 矩阵不改写，用新结论关联旧失败；明确仍未覆盖项目。

**验收**：原 R0 阻断与新增 P0 风险均关闭才标 verified；候选构建不等于发布，发布仍需单独用户指令。**回退**：保留不可发布状态。D11 未过，仅继续 R0 修复、必要设计和受控 T。

## 4. T 与 R1-A：官方 Markdown AI

<a id="d12"></a>
### D12 真实云端与 localhost 传输验证

**位置**：Provider、打包 WebView、[R1-A 传输门槛](ai/R1A_SPEC.md)。时间盒 0.5–1 人日。

**实施**：专用云端/localhost、合成请求、明确外发/费用；记录打包 origin、CORS preflight/POST、完整响应、可选 SSE、取消与耗时；验证窄原生候选路线。完整响应不能修复 CORS，不自动重发收费请求。

**验收**：TRANSPORT、DESKTOP；形成端点兼容结果、未决问题、G-mini 方案及成本。缺配置就停在待验，不用 mock/curl 代替 WebView/真实模型。**回退**：R-D；本任务不修改用户现用凭据/宿主配置。

<a id="d13"></a>
### D13 提取领域端口与首个 Markdown handler

**位置**：`noteRepository.ts`、`openRepository.ts`、`application/service.ts`、editorPort、workspace、BackupPanel 的业务类型。

**实施**：迁出 UI 定义的业务接口及具体 Repository 内的 SqlClient；应用协议到领域回执的翻译放适配层。先提取一个 Markdown 查询/修改闭环，让 UI 与协议共用原实现；旧入口仅薄转发，不移动全部目录、不创建通用 repository 大接口。

**验收**：CORE、SAVE、CONTRACT；v1 字节基线不变；原请求/哈希/序列化和恢复输入兼容；编辑实例/undo 不变；域层不新增 UI/Tauri 依赖。**回退**：R-A。

<a id="d14"></a>
### D14 独立 v2 协议与操作解码接缝

**位置**：contracts、mcp、service、operationRepository、能力矩阵生成源；如 D06 已有最小分流则复用。

**实施**：冻结 v1 23 工具，新增独立严格 v2 描述符/信封/错误；按名称及版本先分流再解码。操作查询先过滤版本，不让 v1 parse 吞到新数据；v2 恢复只允许已登记命令。动态 registry、社区加载和 listChanged 不在本任务。

**验收**：CONTRACT、MCP；v1 正反例/黄金全过，v2 未知字段/名称拒绝；成功 data/错误分类明确；任务查询不能越主体/项目；旧矩阵 planned:v1 文案在真正新接口登记时改为实际版本，不能误改已冻结 v1。**回退**：R-A；若持久 v2 已写入则 R-B。

<a id="d15"></a>
### D15 G-mini 原生认证传输与旧 Provider 迁移

**位置**：providers、credentials、AnalysisReviewPanel、Rust 窄认证/HTTP 模块及注册；具体路由/预算按 R1-A。

**实施**：renderer 仅传固定 route/provider/model/body/approvalRef/requestId；原生核批准、限定目标/方法/字节/时限并注入凭据。迁移 chat、已有图片/音频等实际调用和健康检查；移除主 WebView 任意读取已保存 key 的路径。usage 缺失、取消、超时、响应截断分开建模；不自动重发。

**验收**：TRANSPORT、NATIVE、DESKTOP；真实两类模型、跨 origin 重定向/非法目标/超限/撤权/取消负例；旧素材分析仍可用；不以仅切 chat 宣称认证迁移完成。**回退**：R-C，必要时禁用生成但保留只读核验；不自动退回暴露 key 的正式路径。

<a id="d16"></a>
### D16 提案、操作与预算持久化

**位置**：[持久化设计](ai/PERSISTENCE_DESIGN.md)、新 AI Repository/窄事务、追加迁移、operation v2 适配。

**实施**：只建 R1 所需提案/固定映射/预算/操作支持，不建 R2 KV/installation。按规格实现 intent CAS → guarded claim，claim/取消/容量竞争由同库约束保证；恢复先查原映射。attempt 请求前预留，未知用量保留 reservation；永久身份共用容量规则。

**验收**：PERSISTENCE、NATIVE、CONTRACT；每一持久窗口中断、异参 ID、apply/reject/expire/cancel 竞争、容量满、磁盘满、旧版操作过滤；墓碑最长值实计，未决不淘汰。**回退**：R-B，保持核验/导出入口。

<a id="d17"></a>
### D17 固定上下文与单次生成任务

**位置**：AI 应用模块、Provider 适配、ContextManifest 和预算/提案端口；拟新增生成测试。

**实施**：用户明确来源，固定 source/revision/session/hash/选区/EOL 与提示版本；完整 prompt 计预算，超限要求缩小范围。一次 attempt 一次请求，流只作候选显示，完整结果验证后创建提案；恶意来源只能作数据。重启不自动再请求。

**验收**：TRANSPORT、PERSISTENCE；取消/超时/半帧/截断/未知 usage、撤权、来源改变、重载不重发；again-generate 明确新 attempt 和可能费用。**回退**：R-C；保留已有提案、未知预算与任务。

<a id="d18"></a>
### D18 提案 apply 与原任务恢复

**位置**：AI proposal handler、markdownPatch/editorPort、DocumentSession/saveCoordinator、原操作核验适配。

**实施**：可信 apply 绑定当前活动对象/会话/快照/原文；单次 CodeMirror transaction、一次 undo，禁止切开 CRLF/surrogate。创建新文档固定目标但不切走草稿。固定 intent 后原操作核验；claim 不明与执行不明分开，不重放未知 patch。

**验收**：SAVE、PERSISTENCE、CONTRACT；IME/多选/旧 TipTap/非活动/过期选区拒绝、用户新输入保留、重复 apply 不重复写、撤权不提交、丢回执查原 ID。**回退**：R-B/R-C；不得清空未知映射。

<a id="d19"></a>
### D19 官方面板与 AI/MCP 完整闭环

**位置**：workbench、官方 AI 面板、v2 tool adapter、任务/提案 view model。

**实施**：展示来源清单、费用/未知费用、真实生成阶段、差异、应用/拒绝、取消/原任务查询/重试；窄窗抽屉。同步生成任务 get/cancel/retry、proposal get/apply/reject、容量查询；确认返回可续办状态，模型不能自批。

**验收**：CORE、CONTRACT、MCP、DESKTOP；UI 和外部接口操作同一任务/提案，身份/结果一致；取消、容量/冲突可达；面板切换不重建编辑器，键盘/焦点/主题/小屏完整。**回退**：R-A/R-B。

<a id="d20"></a>
### D20 R1-A 真实模型与故障验收

**实施**：同一候选完成两类真实模型、选区改写与新建、两客户端/UI 冲突、确认/撤权、取消/收费重试、容量/恢复、原回执回读；确认 v3 排除提案/预算的提示及独立导出可用。真实 IME 另做。

**验收**：FULL、TRANSPORT、MCP、MANUAL；R1-A 每条验收有结果，任何 mock-only 或 discovery-only 项不能标通过。**回退**：R-B/R-C。本任务通过才进入全产品改造和按需功能入口。

## 5. 全产品模块化、知识链路与能力接入

<a id="d21"></a>
### D21 WorkspaceRuntime 与工作台职责拆分

**位置**：main/App、workspace/viewWorkspace、生命周期模块；拟新增 app runtime。

**实施**：将资源所有权/装配/幂等 dispose 收口；shell 只管理导航、主题、焦点/面板。项目创建、素材动作和查询刷新迁往对应 controller/handler。保持当前笔记打开语义，不把提取 runtime 顺带变成多文档常驻会话池。

**验收**：LIFECYCLE、SAVE、DESKTOP；路由/模式/面板切换同实例、滚动/选区/历史保留；重复初始化和失败清理无泄漏；MCP 旧授权不继承。**回退**：R-A。

<a id="d22"></a>
### D22 静态命令、视图注册与资源清理

**位置**：workbench commands/menu/settings、模块公开端口、lint 配置。

**实施**：登记宿主静态贡献 ID、明确 Provider 选择、激活/销毁资源；包专属业务不进 App。增加精确导入限制：domain 不依赖 UI/Tauri、feature 不互读私有 store。只为实际入口建注册点，不建通用组件树/DI 容器。

**设计补充（2026-10-30）**：沿[DSH 式模块化目标](ARCHITECTURE_PLAN.md#34-借鉴-dsh-的插件化设计目标)，为已有官方模块显式声明服务依赖和作用域；按 LaTeX/Markdown/图示归类贡献，类型描述符在引入对应能力时定义，不预建空模块或第三方运行时。只做静态依赖与有限注册校验，保持 v1 冻结和各域会话所有权。

**验收**：CORE、CONTRACT、DESKTOP；重复 ID、缺失/循环依赖拒绝，失败初始化清理、停用/切项目清理监听/Worker、快捷键与焦点一致；新增第二个静态贡献无需改领域实现，模式切换不重建编辑会话，停用不清除草稿/未决任务。**回退**：R-A。

<a id="d23"></a>
### D23 独立导图 Workbench 按用例拆分

**位置**：mindmap/Workbench、workspace、clipboard、exportPlan/export、search/history。

**实施**：按文件 IO、剪贴板、历史、选择/编辑、属性和渲染拆 controller；保留 domain.applyCommand、会话及原回执。共同样式/测量/关系几何保持单源，不换存储格式。

**验收**：MINDMAP、DESKTOP、PERFORMANCE；一次手势一次 undo、剪贴板真实身份、六格式回读、关系/折叠/搜索/历史；4800 节点与关系性能不倒退。**回退**：R-A，每个 controller 独立可回退。

<a id="d24"></a>
### D24 素材、证据数据迁移规格与夹具

**位置**：material/knowledge 类型、全部 asset_records 引用、AI/资源/备份读取和迁移。

**实施**：固定逻辑素材/物理字节/提取版本/SourceAnchor 格式；列出 FK、触发器、来源 URI、历史/恢复依赖。选兼容映射方案并写旧库夹具，优先保留原 Asset ID；不直接重建广泛引用的 asset_records。未归属数据保留 null，不伪造 workspace。

**验收**：DOC、PERSISTENCE；明确表级读写权威、升级顺序、恢复/查询方案、最长字段/配额和回退；每个原引用可说明迁后去向。**回退**：R-A，规格阶段不写真实库。

<a id="d25"></a>
### D25 物理字节与逻辑素材归属分离

**位置**：D24 固定模块/新表、Repository 与原生文件授权、追加迁移。

**实施**：物理 blob 可去重，逻辑素材按项目独立；原 ID/URI 兼容映射，跨项目命中不泄露存在性。迁移先增读兼容再切唯一写入口；数据/资源/回执一起核验，保留未决引用。明确引用计数/不可回收状态，但不引入自动破坏性 GC。

**验收**：MATERIALS、PERSISTENCE、NATIVE；旧笔记资源/审核/备份回读，相同字节多项目独立授权，迁移中断、软删除/恢复、容量/磁盘满无部分切换。**回退**：R-B，禁用新素材创建仍可核验旧任务。

<a id="d26"></a>
### D26 版本化证据与审核并发边界

**位置**：AI schema/review/repository、domain/explorer、证据来源导航及相关事务。

**实施**：SourceAnchor 显式来源版本/hash、提取版本、UTF-16/页码/毫秒坐标、quoteHash；旧定位器缺信息降级展示。来源变化不自动接受模糊匹配。AI 重审与人工修改同一知识对象时，按固定旧投影/expectedRevision 计算差异并原子核验，不能覆盖后来编辑。

**验收**：KNOWLEDGE、PERSISTENCE；重新 OCR/转写、原文变化/删除、旧引用降级、手动修改与重审竞争、审核撤销及依赖关系保护；可回访真实来源。**回退**：R-B。

<a id="d27"></a>
### D27 有范围的知识查询与分页

**位置**：ExplorerRepository、AIRepository、知识查询端口、索引迁移（确有需要时）。

**实施**：补显式 scope/limit/排序/版本游标；先授权过滤再分页；时间线 links 做有界批量查询。Graph/Tree/Timeline/Canvas 各自转换 DTO，不共享绘图库对象。搜索保持有来源的结果；FTS/中文策略先测再选，不先上向量库。

**验收**：KNOWLEDGE、PERFORMANCE；无项目/跨项目/删除/续页变更、返回字节上限、查询次数与执行计划；时间线消除每事件独立 links 查询。**回退**：R-A；索引迁移则 R-B。

<a id="d28"></a>
### D28 多视图版本失效与布局冲突保护

**位置**：viewWorkspace、KnowledgeViews、CanvasView、TimelineView、布局 Worker/client。

**实施**：提交通知仅含对象/项目/revision，视图按 Repository 重建；查询/布局携带 project epoch、request 和本地手势版本，丢弃晚到结果。新拖动不被旧回执覆盖；锁定/手动位置受保护，树投影保留环/多父/非树关系。通知不作为提交证明。

**验收**：KNOWLEDGE、DESKTOP；切项目/切视图/删除/重命名后 UI 与工具查询一致；通知丢失可刷新恢复；旧布局晚到不写新位置；取消释放 Worker。**回退**：R-A。

<a id="d29"></a>
### D29 知识成果包独立格式冻结

**决策**：本计划默认采用独立 `KnowledgePackage v1`，保持文档备份 v3 不变；这是待实施格式名。若实施评审改选 v4，先统一修改本卡片和 D30，再开始代码，不并行维护两套新格式。

**实施**：明确素材字节/提取版本、审核记录、知识对象/证据、事件/画布布局范围；固定快照、manifest/schema/hash、预算和 ID 确定性映射；跨格式引用要携带依赖或明确 unresolved，禁止默默遗漏。默认独立副本恢复，排除 live Grant、key 和可自动重放的未决任务。

**验收**：DOC、PERSISTENCE；正反夹具涵盖损坏、超限、路径穿越、未知版本、循环/悬空引用及旧数据；有事务/文件发布/失败恢复设计。**回退**：R-A。

<a id="d30"></a>
### D30 知识成果包导出、恢复与回读

**位置**：知识包服务/Repository/原生 IO、宿主导入导出 UI、新版本工具、追加迁移（需要时）。

**实施**：按 D29 流式导出、一致性快照、完整预检与预览、可信确认后独立副本恢复；固定 request 与原回执，不覆写源文件/旧对象。未决恢复可查询/取消/原重试；原生路径只由用户选择。

**验收**：PERSISTENCE、NATIVE、DESKTOP、CONTRACT；真实生成→新隔离库恢复→实体/关系/证据/素材/事件/布局回读，重复恢复同参幂等、故障无部分对象；v3 原用例不变。**回退**：R-B/R-C。

<a id="d31"></a>
### D31 笔记、文件、历史与设置能力接入

**位置**：现有工作台/笔记/旧 TipTap/资源/导入导出/历史/备份/设置 handler 及 capability 生成源。

**实施切片**：①项目/文件导航与组织；②旧格式安全读取和显式转换；③历史读取/可信恢复；④资源与导入导出/备份任务；⑤设置/窗口动作。沿原保存和原生授权，禁止任意路径/forceQuit/通配 editor command；外部 undo 必须明确作用域和后续编辑保护，不能盲调编辑器 undo。

**验收**：SAVE、CONTRACT、MCP、DESKTOP；每片固定动作 ID 集合，逐项输入/输出/权限/确认/取消/冲突/幂等/恢复/UI 一致性；人工文件选择返回可续办状态。**回退**：R-A/R-C。不以一个工具覆盖整个模块计完成。

<a id="d32"></a>
### D32 独立导图剩余能力接入

**实施切片**：①自由主题/样式/背景；②关系与布局；③剪贴板；④历史恢复/有范围撤销；⑤六格式预览/导出任务。复用 domain/workspace/几何/文件授权，不模拟点击、不用 noteId 装 mapId。

**验收**：MINDMAP、CONTRACT、MCP、DESKTOP；批量命令一次 undo、系统剪贴板限制、真实文件回读、范围固定/旧预览拒绝、非活动写入限制及授权重新核验；缺系统入口如实登记。**回退**：R-A/R-C。

<a id="d33"></a>
### D33 素材分析与审核能力接入

**实施切片**：①素材/处理状态/安全读取与导入；②Provider 配置存在性/诊断（不读 key）；③提取/OCR/转写任务；④候选编辑/拒绝/可信确认/撤销与定位。复用 D25/D26 和原审核事务，上传与审核是不同批准。

**验收**：MATERIALS、KNOWLEDGE、CONTRACT、MCP；AI 不能自行批准外发或确认候选、跨项目不可见、来源变化/部分处理/取消/原任务重试与 UI 一致。**回退**：R-A/R-C。

<a id="d34"></a>
### D34 知识、图谱、时间线与画布能力接入

**实施切片**：①知识对象 CRUD/影响分析/来源；②邻域/筛选/树投影；③时间线事件；④画布来源节点/纯布局边及布局任务；⑤各域历史。只有既有领域提供的动作才注册，缺少真实删除/恢复语义先补域用例，不生成假按钮/假工具。

**验收**：KNOWLEDGE、CONTRACT、MCP、DESKTOP；查询有界、来源/视图删除作用域清楚、手动布局不覆盖、取消/冲突/重试可核验，多视图更新一致。**回退**：R-A/R-B。

<a id="d35"></a>
### D35 连接定位、身份与脱敏诊断加固

**位置**：connections、ExternalConnections、宿主接入文档/测试、安装配置。

**实施**：设计稳定的本地实例发现记录，限制 owner 与生命周期；它只能定位当前实例，不能恢复旧授权或自动启动默认库。EXE 签名/身份展示区分已核验与未知；持久诊断有界脱敏，保留任务关联但不保存正文/凭据/完整 IO。兼容旧面板手动 endpoint 配置。

**验收**：NATIVE、CONTRACT、MCP、DESKTOP；多个实例、陈旧记录、PID 重用、reparse/跨用户、重启撤权、未签名二进制、诊断预算；无法核实就明确拒绝/显示未知。**回退**：R-A，恢复手动配置但不复活 Grant。

<a id="d36"></a>
### D36 整体改造集成与能力逐项审计

**实施**：同一候选运行 FULL、各域桌面/真实模型/自然长稳；对能力矩阵生成源逐动作核 UI、handler、schema、工具、权限、恢复、证据。missing/partial 逐项保留；系统例外与真实完成分别统计，禁止将例外算完整接入。

**验收**：任务依赖均有证据；模块导入规则、编辑/数据兼容和知识包回读通过；既有能力覆盖有明确剩余清单/责任人/复查条件。若“全接入”目标仍有缺口，不能把 D36 标成全接入完成。**回退**：按故障域关闭新准入，保留核验；不整体退回旧数据库。

## 6. 条件性产品与扩展任务

<a id="d37"></a>
### D37 R1-B 独立导图生成与提案

**实施**：生成完整语义树候选，严格校验节点/关系/深度/文本预算；布局/尺寸由宿主计算。仅新建或当前活动同会话图提案，批量 apply 一次 undo，半截 JSON 不入库。同步新版本工具、真实任务/预算/确认。

**验收**：FULL、MINDMAP、MCP、TRANSPORT；非法树、超限、重复 ID、冲突/取消/原回执、用户后续编辑和 UI 一致；不改 R1-A Markdown 范围。**回退**：R-B/R-C。

<a id="d38"></a>
### D38 R1-C 显式控制的补全

**实施**：按需上下文、单在途/最新请求、旧版本拒绝、严格预算；灰字不修改文档。默认独立接受，Tab 仅在用户启用且显式选中建议时接管；IME、多选、弹窗、只读不接管，Tab 焦点模式与帮助可达。

**验收**：FULL、SAVE、MCP、MANUAL、PERFORMANCE；真实 IME、焦点/Tab/Shift+Tab、快速输入/取消/旧结果、一次接受一次 undo；后台计算不占保存入口，不每键上传全文。**回退**：R-A/R-C，关闭补全保留普通编辑。

<a id="d39"></a>
### D39 Markdown 结构导图

**实施**：固定标题/列表支持范围与源码区间，版本化解析投影、稳定 ID 映射；手势产生局部 source patch，同一个 CodeMirror transaction。未知语法、围栏、跨树/循环/标题越界、CRLF/Unicode/IME/过期解析均有拒绝或明确处理。

**验收**：FULL、SAVE、MCP、MANUAL、PERFORMANCE；源码字节保真、双向改动范围、一次手势一次 undo、模式切换同会话；不建立第二正文或独立导图存储。**回退**：R-A，隐藏结构视图仍可正常读写原文。

<a id="d40"></a>
### D40 声明式写作包与两个真实例包

**依据**：[R2 RFC](rfc/DECLARATIVE_WRITING_PACKAGES.md)、现有 schema/两例。

**实施**：严格声明式模板/扁平参数、安装/hash/scope 归属、显式启用；选区改写/周报两例复用 R1 生成与 apply。包不变成 principal，不带 key/endpoint/脚本。第二例只增加包/注册数据，不改 domain/repositories/editor；发现缺端口先独立修共享接缝。

**验收**：FULL、CONTRACT、MCP、TRANSPORT；schema 负例、真实模型、安装/读取/外发/应用分离批准、停用清理、预算/取消/恢复/主题键盘。**回退**：R-D，保留提案/原任务/产物。

<a id="d41"></a>
### D41 按需包 KV 与 owner 生命周期

**实施**：仅有实际设置需求时按持久化设计建 owner/scope/namespace；窄原生原子写/升级/转移，installation 连续升级与重装分开。copy/takeover 明确批准和 binding CAS；同 pluginId 不接管旧数据/任务。独立导出并告知 v3 排除。

**验收**：FULL、NATIVE、PERSISTENCE、CONTRACT；跨 workspace/project、配额、重装/卸载、并发转移、迁移/磁盘满、旧主体查询隔离，未决不删。**回退**：R-B/R-D。

<a id="d42"></a>
### D42 可执行扩展限时可行性研究

**依据**：[R3 RFC](rfc/EXECUTABLE_EXTENSIONS.md)。前提是记录具体 R2 缺口及独立研究范围，不因“计划完整”默认开展。

**实施**：在隔离环境验证 WASM/OS 文件网络限权、异步可取消 RPC、稳定 Grant/activation/逐命令 ticket 与 descriptorHash；社区代码不进 renderer，Job Object 不冒充权限沙箱。研究最长 1–2 周。

**验收**：SANDBOX_RESEARCH；文件/网络/宿主调用负例、取消/退出/升级资源释放和失败关闭证据。负例不过即停止，不全权限回退。即使研究通过，也仅输出下一轮可评审实施计划，不把 SDK/插件市场/完整网关登记完成。**回退**：R-D。

<a id="多元文档方向待拆分"></a>
### 多元文档方向（待拆分）

2026-10-30 补充产品方向，目标范围以 [PRODUCT](PRODUCT.md#多元文档能力范围)为唯一维护位置。现有 D00–D42 与台账状态保持原义；以下是待细化工作方向，尚未分配任务 ID、冻结排期或登记实施完成。到阶段入口先选定最小范围、格式/引擎、依赖和验收，再新增任务卡与台账记录。

实现遵循[三类能力族与扩展面](ARCHITECTURE_PLAN.md#33-多元文档与图示扩展面目标)，参考 DSH 的服务/依赖/生命周期思路，优先复用 D13/D21/D22 的最小端口与官方注册。新类型不得为接入修改既有领域正文/保存实现或增加 App.tsx 包专属分支；选择第二个具体类型验证扩展性后再决定是否扩大基础设施。

| 工作方向 | 拆任务前需明确的闭环与验收 |
|---|---|
| LaTeX 文档 | 单文件/多文件项目范围、资源与引用、编译环境和执行边界；创建/编辑/保存/重开、真实编译诊断、PDF 预览导出、取消和失败重试 |
| 架构图、流程图、泳道图 | 各图语义和源码/模型权威，文本/可视编辑范围、布局和格式选择；节点/连线/泳道归属、撤销、恢复、真实导出回读分别验收 |
| 时间线文档化 | 复用既有事件/视图的边界、独立文档与知识事件的关系；事件编排、来源定位、保存/历史、预览和交付 |
| 视觉化总结与跨类型协作 | 人工组织及 AI 辅助的最小产物、可编辑结构、来源版本、差异审阅；新建/应用、转换损失与导出回读，不把静态截图当完整编辑能力 |

Markdown 与独立思维导图继续沿现有模块和 D39 等任务增量完善。新增类型同步类型化 handler、版本化 AI/MCP 工具及权限/冲突/取消/幂等/恢复/界面一致性验证；具体系统限制按 AGENTS 登记例外。架构边界见[多元文档扩展面](ARCHITECTURE_PLAN.md#33-多元文档与图示扩展面目标)，这些方向不扩大 R1-A 的既定范围。

其他长期方向（同步/CRDT、网页剪藏、复习系统、macOS、导图节点图片/边界概要等）保留在 PRODUCT，尚无冻结范围/验收条件，不编造可执行承诺。需要启动时先新增规格与任务，不塞进上述修复。

## 7. 验证命令与证据操作手册

以下命令从项目根目录运行。它们是实施时的入口；本次编写计划未执行桌面/模型/安装或重跑工程测试。D00 核验脚本身份边界后才能运行桌面命令。已有依赖可直接用；首次按 README 执行 `npm ci`，MCP 验证依赖单独 `npm ci --prefix tooling/mcp --ignore-scripts`。

### CORE / FULL / NATIVE / CONTRACT

```powershell
npm run typecheck
npm run lint
npm run build

# 检查项以 scripts/run-checks.ps1 和 DEVELOPMENT 的“启动与检查”为准。
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/run-checks.ps1 -Full

# 定向原生复现后，仍须默认并发全库验收。
cargo test --manifest-path src-tauri/Cargo.toml --lib

node scripts/check-writing-actions.mjs
python scripts/mcp-capabilities.py --check
npm test -- src/application/v1ContractGolden.test.ts src/application/service.test.ts src/application/mcpReliability.test.ts
```

CORE 还包含受影响的行为测试；FULL 不代替专项或人工。新原生端口须同步 TS/Rust schema/类型与正反例，不把手抄类型视为一致性证明。

### SAVE / LIFECYCLE / MATERIALS / KNOWLEDGE / MINDMAP / PERSISTENCE

下面是**现有回归基线**，新增行为的测试在对应任务实现时补充，不能只跑旧文件就认定新功能通过。

```powershell
# SAVE 与 LIFECYCLE
npm test -- src/state/workspace.test.ts src/editor/sourceHistory.test.ts src/lifecycle/closeWorkspace.test.ts src/application/operationRecovery.test.ts src/repositories/sqliteNoteRepository.integration.test.ts

# MATERIALS 与 KNOWLEDGE
npm test -- src/services/library.test.ts src/repositories/aiRepository.test.ts src/repositories/explorerRepository.test.ts src/ai/pipeline.test.ts src/ai/providerAdapter.test.ts

# MINDMAP
npm test -- src/mindmap/workspace.test.ts src/mindmap/Workbench.test.tsx src/application/mindmapCommands.test.ts src/mindmap/export.test.ts
```

PERSISTENCE：逐任务新增迁移夹具、CAS 竞争/回执丢失测试及必要 Rust 故障测试，使用内存/临时合成库和本轮专用文件目录；记录每个窗口的 pre-state、执行、post-state、原 operationId 和回执。不得修改旧迁移或用真实库作 fixture。

### DESKTOP / MCP

先核空闲端口；每轮唯一 Attempt，不复用原始证据目录。此例展示现有 MCP 主驱动；专项组合见 [clients](mcp/clients.md)与[回归手册](verification/regression.md)。

```powershell
$planAttempt = 'dev-mcp-' + (Get-Date -Format 'yyyyMMdd-HHmmss') + '-' + [guid]::NewGuid().ToString('N').Substring(0,8)
& .\scripts\run-mindmap-validation.ps1 -Attempt $planAttempt -CdpPort 19861 -SoakMinutes 0 -Driver scripts/mcp-desktop.mjs -Phases @('features','crash-ready','crash-recover','reopen','lifecycle')
if ($LASTEXITCODE -ne 0) { throw 'Desktop validation failed; preserve this attempt.' }
python scripts/check-mcp-database.py "docs/audit/$planAttempt"
```

脚本报错/身份不符立即保留现场；不能复制一条按名称结束全部进程的清理命令。崩溃阶段只允许核实的合成实例，其他阶段正常关闭。真实模型、两宿主重连/确认及跨用户测试按实际配置单列，不冒充上述驱动已经覆盖。

### PERFORMANCE / MANUAL / TRANSPORT / SANDBOX_RESEARCH / DOC

| 检查组 | 执行方法与合格证据 |
|---|---|
| PERFORMANCE | 按 regression 的 Markdown/导图驱动，在同候选同夹具完成前后对比；自然长稳明确 30 分钟，GC/快照单列；不与构建并跑。原阈值见 CONTRACTS/专项，不改预算 |
| MANUAL | 人工验收 M01–M07；新 UI 补真实 IME、键盘、主题、小屏与焦点。每项有操作者与时间，缺隔离环境保持待验 |
| TRANSPORT | R1-A 的 T/G-mini 表逐项记录真实 endpoint、版本、origin、脱敏状态、结果/usage/取消；无配置不发请求 |
| SANDBOX_RESEARCH | R3 独立负例集和资源计量，仅在独立研究范围成立后运行；不能用普通 node 子进程宣称已沙箱 |
| DOC | 任务 ID/依赖/gate 唯一有效、依赖无环、任务卡全覆盖、引用存在、迁移/测试路径区分已有与拟新增；git diff --check |

证据最小记录：taskId、候选源码/工作树身份、运行时间、环境版本、命令/退出码、预期/实际、结论、文件路径；桌面再加 EXE SHA/PID/StartTime/appId/存储。普通诊断不记录正文/key/完整模型 IO；合成夹具和受保护恢复输入按各自用途保留。

## 8. 能力清单、规格与迁移的执行约束

### 按动作完成，按工作包管理

D31–D34 开始时从 `scripts/mcp-capabilities.py` 的生成源选择有限动作集合，记录每项 handler、输入/输出 schema、权限、确认、session/revision、取消/幂等/恢复、UI 同步与宿主证据。清单仍由原脚本生成，不另建互相冲突的“全覆盖”表。

每片先完成查询，再做明确写入/确认和任务控制；同一业务同时切 UI/AI/MCP，共用领域入口。`planned:...v1` 的尚未实现占位不是新 API 可以继续扩 v1 的理由。新增动作必须独立版本；已冻结接口保留。

### 迁移实施单必须包含

1. 使用的下一个可用序号、注册位置、旧库最低/最高兼容版本；只增不改已应用迁移。
2. 新增/保留表、索引、约束、触发器和唯一写入口；容量/权限/CAS 的原子边界。
3. 旧内容/来源/资源/历史/回执/恢复输入逐项映射；不确定归属保留与提示。
4. 同 ID 同参/异参、并发取消、丢响应、重启、磁盘满及迁移中断的验收。
5. 新功能关停时如何继续读数据、核原任务、独立导出；前向修复方案，不能仅写“git revert”。

R1 表遵循现有持久化规格；素材/证据按 D24；知识包按 D29；R2 KV 只由 D41 引入。多个工作包触及迁移时串行分配编号和评审，不预先把一长串编号写死。

## 9. 评审映射与本次交付范围

| 架构问题 / 工作包 | 实施任务 |
|---|---|
| F01 启动 / W0 | D00–D03 |
| F02/F03 保存与关闭 / W1 | D04、D09、D13、D21 |
| F04/F05 素材 / W1、W7 | D05–D07、D24–D25 |
| F06/F08 模块与依赖 / W3、W6 | D13、D21–D23 |
| F07 静态协议接缝 / W3 | D14、D31–D35 |
| F09/F10 审核与证据 / W7 | D24–D26 |
| F11 查询 / W8 | D27–D28 |
| F12 Provider / W4–W5 | D12、D15–D20 |
| F13 知识可携带性 / W8 | D29–D30 |
| 原发布/系统门槛 / W2 | D08–D11 |
| 后续产品/扩展 / W9–W10 | D37–D42 |

本次仅创建可执行计划和任务台账，补充文档入口。任务状态没有因文档完成而变为实现完成；上一轮 245 项定向测试属于架构评审基线，本次不冒称重新运行。执行从 D00 开始，随后先解决启动与可靠性，再进入后续阶段。
