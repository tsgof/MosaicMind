# 全功能 AI 可操作架构：基线与分阶段实施

日期：2026-10-29。阶段 0 基线；阶段 1 实施中。**不表示全功能 AI 可操作，也不解除 T14 发布阻断。**

当前事实来自矩阵标明的当前源码与可运行测试；当前结论见 STATUS。迁移已追加并注册至 0022（0021 独立白板、0022 导航/文档书签），不改既有迁移，不扫描历史归档。没有第二数据库或新的业务写入进程。

## 能力基线

[capabilities.csv](capabilities.csv) 按动作展开；维护源为 `scripts/mcp-capabilities.py`，`--check` 验证生成一致性、ID 唯一性和入口存在性。统计分母是动作，不能以模块内一个工具代替整个模块。`partial` 是实现中，`adapter_only` 是原有局部适配器，`missing` 是尚未接入；动作与工具总数以本表为准，本文不复制静态数字；当前结论见 STATUS。子集通过不能代替全部生命周期、安全及宿主门槛。此表为代码入口调查，不等于逐项桌面/宿主验收；未定义统一 schema 的项禁止当作可调用能力。

已存在：Markdown/旧 TipTap、回收站、工作台组织、资源/导入导出、保存/草稿恢复/历史、v3 备份、独立导图、AI 提取审核和知识多视图。搜索/导图历史/备份的局部 Tools 可复用其领域服务，但授权回调、模型 token 和 `handle()` 不能独立建立可信身份、生命周期或宿主兼容性。

基础链路：`src/application/` 的严格 Zod 契约、服务授权与队列、会话编辑端口、MCP 生命周期、连接管理；原生 Windows pipe 和相同安装 EXE 的 `--mcp-stdio` 模式。当前接入笔记链路、独立导图核心与可信源文件导出；可信确认的旧 TipTap 转换副本继续保留。UI 编辑器和 MCP 共用 CodeMirror transaction/sourceHistory；新建共用 workspace.createSavedDocument，保存共用现有协调器和 Repository 原子事务。UI 的其余工作台命令、内部 AI、局部 Tools 仍未全部收敛，不虚报覆盖。

本阶段不提供同步、原生跨平台服务或远程 MCP；矩阵不为尚未实现的能力登记完成项。系统拖动/点击改用稳定 ID、层级移动、范围补丁和定位语义；不提供模拟鼠标/任意 JS/SQL/Shell/原生 invoke 通配接口。

## 进程决策 ADR-01

```mermaid
flowchart TD
  H[Codex / 具体 Harness / 标准客户端] -->|stdio NDJSON| B[安装 EXE --mcp-stdio]
  B -->|明确实例专属 named pipe| N[Tauri 原生 IPC 边界]
  N -->|主窗口事件 + 原请求回复| R[renderer MCP 会话]
  U[UI / 内部 AI 渐进迁移] --> A[类型化应用接口与会话协调]
  R --> A
  A --> E[现有编辑器 / 领域任务服务]
  E --> P[Repository / 原生事务 / 系统授权]
```

候选：独立 Node Server（需额外 runtime、签名/升级及 IPC，不选）；独立 Rust 服务直接写库（易形成第二领域实现，不选）；原生应用内领域执行全部迁 Rust（重写编辑会话，不选）；安装 EXE 字节 bridge + 原应用 renderer 执行（选）。不新增安装运行时；同一 EXE 同签名/同升级版本。官方 SDK 只用于验证客户端，生产端是受限手写协议适配器，不能声称 SDK Server 认证。此选择减少 renderer 业务迁移，但协议维护和 renderer 可用性成为明确成本；阶段 5 须复核是否改用官方 Rust SDK。

MCP 默认关闭；用户在界面启用后得到本次实例 endpoint。宿主启动同一 EXE 的 bridge 模式时，在 Tauri/SQL 插件初始化前退出到 pipe 字节转发；多个 bridge 不会启动多个数据库写入者。无全局 npm、源码目录或开发服务器依赖。配置的 EXE 必须是正式安装路径；当前桌面验证使用独立 release 副本，不代表安装/升级验收。

Windows pipe 禁远程、保护 ACL 仅 owner/SYSTEM；native 获取 client PID，生成连接 ID，工具参数和 clientInfo 不能自报可信 actor。PID 仅说明本地进程，不证明模型/厂商。每个连接须在可信窗口授权。pipe 名是实例选择器，**不是凭据**；不通过可读配置或命令行秘密建立授权。跨 Windows 用户 ACL、同用户恶意进程冒充和 UI 可辨识性须独立安全验收，未验不能当通过。

| 状态 | 当前语义 |
|---|---|
| 应用未启动/已升级/endpoint 失效 | bridge 失败退出，stderr 诊断；不启动默认工作区 |
| 应用正在启动 | 尚无已启用 endpoint，客户端稍后重新连接 |
| 多工作区/实例 | 用户复制明确实例配置，授权明确 projectId；不枚举别的实例/库 |
| renderer 不可用/崩溃 | 当前所有业务工具不可用；30 秒只报告结果未核实，不能认为取消 |
| renderer 重载恢复 | 主页面开始加载时停止旧原生传输并撤销许可；默认关闭，新 endpoint、显式重新授权；保留领域事务、原操作与草稿 |
| 关闭中 | 禁新业务操作；沿用既有 flush、unknown/recoveryHold 保护 |
| bridge 断开 | 撤销该连接授权，不退出应用；已提交事务不会回滚 |
| 服务停止 | 先撤销所有授权，再关闭 native pipe；在途提交可能已经完成 |

长期无人值守启动需独立的实例绑定、持久授权与升级协商；当前不支持，不提供绕过关闭保护的工具。

## 契约 ADR-02

`src/application/contracts.ts` 是本轮 TS 类型与运行时 schema 唯一来源；Zod inference + `toJSONSchema` 输出 MCP schema，不在浏览器运行 Ajv compile、不改 CSP。未知字段严格拒绝。Rust 只传 JSON 帧，不定义第二套笔记业务 schema；跨 TS/Rust 边界由真实 SDK→EXE→renderer 测试验证。未来新增 native 业务契约需生成类型和双端正反例，不能手抄同名类型当一致性证明。

标识彼此独立：MCP id 关联 JSON-RPC；native requestId 关联事件回复；clientId 来自 pipe；correlationId 关联应用结果；operationId 绑定业务意图和幂等；sessionId/localVersion 是草稿身份；expectedRevision 是持久并发条件；taskId 将沿用各域真实长任务 ID，本阶段不伪造。

结果的 `queried`、`draft_applied`、`committed`、`awaiting_user`、`conflict`、`unknown`、`failed` 含义不同。`notes_patch` 成功只是已应用草稿，可能随后被既有自动保存提交；`notes_save` 只有核对 Repository 的原固定请求回执才返回 committed。当前输出 receipt 为原回执身份/版本摘要，不包含正文、原始 SQL 或完整工具输入。即使查到原回执，协调器未消除的错误/草稿也不能被工具清除。

错误包含 code、可理解信息、retryable、合法 next。未授权优先返回固定拒绝，不查对象、不透出项目/正文/路径/会话存在性。输入不含 actor、权限、confirmed=true 或任意 JSON 逃逸动作。能力发现只描述已注册工具；annotations 只作提示。范围正文最多 16384 UTF-16 单元，笔记/任务列表每页最多 50，固定 23 个工具，无 tools/list 下一页；未知笔记 cursor 拒绝。scope_get 只返回当前明确授权项目/对象/动作，不枚举其他项目。operations_get/list/retry/cancel 是应用协议；未声明协议级 tasks、资源、prompts、订阅或 HTTP。

当前协议固定支持 `2025-06-18`，不能称支持最新规范。已核对官方 transports、[取消规范](https://modelcontextprotocol.io/specification/2025-06-18/basic/utilities/cancellation) 与 SDK v1 README；验证 SDK 锁定 `@modelcontextprotocol/sdk@1.32.2`（独立 `tooling/mcp/`，仅开发工具），没有升级产品协议或宣称最新 v2。NDJSON 一行一消息，stdout 只用于协议，日志 stderr；帧/输出 1 MiB，最多 8 连接，每连接最多 16 个在途工具/原生请求、16 个待写响应、每秒 64 帧，部分帧 30 秒超时，未授权连接 120 秒到期（持续发包也不续期）。同工作区最多 16 个在途应用调用；查询不等待业务写入队列。真正的大任务仍须复用领域任务，不能伪造进度。

notifications/cancelled 校验 requestId/reason/_meta，忽略未知 ID，不取消 initialize。原生边界持续读帧并异步等待回复，取消通知不被在途请求挡住。读取返回 cancelled；排队写入可在提交前取消，已进入系统/原生提交的任务返回真实结果或 unknown，不承诺回滚。EOF 撤销连接授权；断连、30 秒回复超时和业务取消互不等价。状态查询返回真实 queued/running 阶段，不能将其误读为提交或百分比进度。

## 编辑与持久化 ADR-03

范围坐标为 **content.source 原始字符串的 UTF-16 偏移，半开区间，整批基于修改前同一快照**。不按字节、码点、视觉列或 LF 归一化坐标解释。必须递增、不重叠，禁止切开 CRLF/surrogate pair；组合字符按 UTF-16 处理、不做 NFC/NFD；客户端应按完整 grapheme 生成用户可见修改。插入换行须匹配当前文档 EOL，否则拒绝。CRLF→CodeMirror LF 偏移只在编辑器适配端映射，原文不经过整篇 AST stringify。

每个 patch 绑定 session/localVersion/expectedRevision，验证原文 expected 字符串，过期拒绝、不重新定位。有活动文档经注册编辑端口，一次 transaction，一个 isolateHistory 边界；保存回执不替换 EditorState。无活动编辑器暂不支持关闭笔记写入，返回明确 open_document 路径；旧 TipTap 保留原格式、暂不在此工具暴露正文或转换。阶段 2 补原格式范围命令与只读 schema。

session.composing 和 WebView/CodeMirror compositionStarted 双重保护。IME 忙碌可重试同 operationId；真实 IME 不能由合成事件代替验收。读取 saved 和 draft 明确区分，draft_read 独立授权；可编辑权限不自动给予未保存内容读取。

保存沿用不可变 SaveIntent、原 operationId/request/revision、原回执；已有 pending 不允许用外部新 operationId 替换。未知提交先核对原请求，不能采纳其他写入者 revision。固定快照在 ledger 等待后再次核对，journal 写入后、原生提交前再核对授权；checkpoint/recoveryHold/关闭协议保持原样。

迁移 0018 的 application_operations 在同一应用数据库持久准入身份，排队前落盘。metadata 仅包含主体/项目/对象/命令、请求摘要、关联 ID、阶段和脱敏结果；recovery 独立列仅为原任务恢复保存固定请求，可能含正文，**不是普通诊断日志**，不传给 bridge/宿主。创建复用原 Repository 事务；保存复用协调器与私有草稿 journal 的 retryExternal；转换复用原副本持久意图。领域提交与 ledger 更新不是一个跨服务事务，因此恢复先核对领域原请求/原回执，已提交返回原结果；未提交只允许原固定请求；不确定 patch 不重放。

0020 将活动任务与永久身份分层，UI/MCP 共用容量与维护命令；预算、无损归档、原回执、磁盘与故障策略统一见[可靠性与兼容细则](architecture.reliability.md#可靠性与兼容细则)。

撤销当前只通过现有编辑器执行；外部 patch 有独立 undo 边界与来源提示，但还没有外部 scope-bound undo 工具。不得由外部盲调 undo 把其他客户端的后续输入一并撤销。

## 权限与威胁模型 ADR-04

授权绑定连接、明确 projectId、对象白名单（最多 256）与动作集合；窗口提供只读/可编辑、独立草稿权限及对象/动作收窄。稳定 principalId 只能在可信 UI 显式选择，新连接不凭 PID、显示名、operationId 或 clientInfo 继承权限；每次授权新 generation。断连/退出授权失效；主体身份持久不等于永久许可。原结果及新建目标披露前重查授权与当前项目/删除状态；任务分页先过滤再取页，不泄漏隐藏对象的游标。已有 AI 上传/人工审核不能被绕过，文件、外链、剪贴板、凭据、云端出站均不包含在笔记授权中。

| 威胁 | 边界/对策 | 尚未完成 |
|---|---|---|
| 同机器别的用户/远程连接 | owner/SYSTEM DACL、拒远程、本次实例 endpoint | 跨用户负例及 reparse/安装环境验证 |
| 客户端伪造厂商/授权/确认 | native clientId/PID、可信 UI 选择主体；无模型确认参数；固定确认已持久 | 可核验 EXE 展示与人工可辨识性 |
| 越项目/越对象/草稿泄漏 | schema/scope、结果再检查、草稿独立授权、UI 对象收窄 | 更广宿主/并发矩阵 |
| 笔记 prompt injection | 正文仅数据，无 execute/隐藏上传入口 | 后续 AI 域继续继承人工审核 |
| 并发/丢回执重复创建 | 持久固定身份、原子领域回执；跨连接/重启先核原结果 | 全宿主丢回执/恢复矩阵 |
| 大消息/频繁请求拖垮编辑器 | 帧/连接/队列/输出/持久记录/速率预算 | 多连接、大文档和长期运行实测 |
| 敏感内容审计副本 | UI 只留最多 100 条内存元数据，不记录正文/密钥/完整输入输出 | 持久脱敏审计/保留策略与诊断导出 |
| 文件越界/TOCTOU | 当前不接入文件路径工具，沿用已有 native 资源授权 | 预授权目录、UNC/junction/reparse/open-handle 校验 |

notes_markdown_copy 持久绑定原 operationId、目标、固定转换快照及原富文本 hash、影响范围、5 分钟期限与授权代次。仅可信 UI 批准，执行前再次核对；格式变化即使转换后 Markdown 相同也使确认失效。撤销禁止新副作用，批准和取消同队列竞争，已提交只核原回执。待确认、已批准未提交重启后都需显式重新授权并重新批准，原期限不续期；已提交丢回执返回领域原结果。拒绝/取消可查询，不发替换 operationId。仅覆盖真实有损副本，尚无其他领域的通用确认系统；面板授权不充当历史恢复、永久删除或上传确认。

## 阶段和验收门槛

| 阶段 | 实施内容 | 通过门槛/当前状态 |
|---|---|---|
| 0 | 能力矩阵、决策、威胁、进程、契约、迁移计划 | 基线已建立；仍需持续用具体动作回归核对矩阵 |
| 1 | 统一基础、连接、笔记贯穿、幂等回执、确认继续 | 外部进程 SDK 实测；双客户端/UI 冲突；可信确认续办；丢回执/重启恢复；目前实施中，未通过 |
| 2 | 笔记/旧 TipTap/设置/文件/工作台全动作 | UI 和内部 AI 收敛、范围文件授权、历史恢复可信确认、编辑保真、0 缺口动作核验 |
| 3 | 独立导图全动作 | 复用 domain.applyCommand/workspace、search/history/backup；关系/样式/布局/系统剪贴板/六格式真实回读 |
| 4 | 素材/AI/知识多视图 | 上传确认、结果 schema、人工审核不可自批、证据追踪、任务取消/原任务重试 |
| 5 | 商业加固 | 安装 EXE 接入、授权生命周期、诊断、升级、三类宿主、性能/安全长稳；既有 T14 阻断独立解除 |

迁移已注册至 0022；0018 为持久身份基线，0019 为 typed object，0020 为生命周期维护，0021 为独立白板，0022 为导航/文档书签。后续只能追加 0023+，保留全部已应用迁移。每阶段先闭环再扩域，不能把 invoke 原样注册。当前工具子集与剩余门槛见[验证报告](verification.md)；后续长任务保留领域事实，协议级 tasks 不作为可移植前提。

工程最终使用项目 Full runner；性能不与构建并跑。真实 IME、读屏、物理 DPI、断电、干净安装/升级仍为人工待验。原始日志/客户端记录/截图放忽略的 docs/audit；矩阵和精简结果才保留在日常文档。

任务查询、取消与重试的权限不变量统一见 [CONTRACTS](../CONTRACTS.md#外部连接实验接口)。

## 实施增量与可靠性细则

0019 的 typed object 与导图业务闭环、0020 可靠性增量、持久身份和读取兼容细则见 [实施增量与可靠性细则](architecture.reliability.md)；本文只保留能力基线与阶段门槛。

## 下一步实施入口

阶段 1 的持久身份、恢复输入、可信确认、取消和容量维护已有实现，不按旧 prompt 重做。先核对 STATUS 和 verification 的当前失败/未验项，复用 clients 的隔离命令及[回归手册](../verification/regression.md)的门槛驱动；固定协议/SDK 版本见本文与 clients。

验证真实宿主模型闭环、双客户端/UI 冲突、丢回执原任务重试、取消/提交/撤权竞态、renderer 崩溃恢复、跨用户负例和长期资源预算。Codex discovery、SDK/minimal 直调及 Harness 插件运行时均不等于真实模型业务完成。DeepSeek Harness 指 deepseek-ai/deepseek-harness；实际配置/版本按 clients，不复用旧 prompt 中的陈旧基线。模型/云端验证仍须明确授权隔离配置与上传范围，不能改用户现用配置或使用真实正文/凭据试验。

完成后运行 Full 并更新矩阵生成源、当前状态及必要证据；未完成的门槛如实保留，不解除 T14 阻断。阶段 2–5 沿用上表，不能用提前扩工具代替阶段 1 验收。
