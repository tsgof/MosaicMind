# MosaicMind 可执行开发计划：r1a

[返回总览](DEVELOPMENT_PLAN.md)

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
