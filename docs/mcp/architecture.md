# 全功能 AI 可操作架构：基线与分阶段实施

日期：2026-10-28。阶段 0 基线；阶段 1 实施中。**不表示全功能 AI 可操作，也不解除 T14 发布阻断。**

当前事实来自 README、STATUS、CONTRACTS、DEVELOPMENT、PRODUCT 及矩阵标明的当前源码。工作开始时工作区已有笔记/导图/备份和审计脚本未提交改动；保留原内容，不修改迁移、不提交、不发布。不扫描历史归档。此次没有第二数据库或新的写入进程。

## 能力基线

[capabilities.csv](capabilities.csv) 按动作展开；维护源为 `scripts/mcp-capabilities.py`，`--check` 验证生成一致性、ID 唯一性和入口存在性。统计分母是动作，不能以模块内一个工具代替整个模块。`partial` 是实现中，`adapter_only` 是原有局部适配器，`missing` 是尚未接入；当前基线 339 个动作，10 项部分接入（2.95%），严格完成 0 项（0%）；已验证子集仍有生命周期等门槛未过，因此不计为严格完成。此表为代码入口调查，不等于逐项桌面/宿主验收；每项未定义统一 schema 均明确标记，禁止当作可调用能力。

已存在：Markdown/旧 TipTap、回收站、工作台组织、资源/导入导出、保存/草稿恢复/历史、v3 备份、独立导图、AI 提取审核和知识多视图。搜索/导图历史/备份的局部 Tools 可复用其领域服务，但授权回调、模型 token 和 `handle()` 不能独立建立可信身份、生命周期或宿主兼容性。

此次新增：`src/application/` 的严格 Zod 契约、服务授权与队列、会话编辑端口、MCP 生命周期、连接管理；原生 Windows pipe 和相同安装 EXE 的 `--mcp-stdio` 模式。当前仅笔记链路及可信确认的旧 TipTap 转换副本接入。UI 编辑器和 MCP 共用 CodeMirror transaction/sourceHistory；新建共用 workspace.createSavedDocument，保存共用现有协调器和 Repository 原子事务。UI 的其余工作台命令、内部 AI、局部 Tools 仍未全部收敛，不虚报覆盖。

不存在的产品功能：Markdown 结构导图、同步、原生跨平台服务、远程 MCP。矩阵不为它们创建完成项。系统拖动/点击改用稳定 ID、层级移动、范围补丁和定位语义；不提供模拟鼠标/任意 JS/SQL/Shell/原生 invoke 通配接口。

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
| 关闭中 | 禁新业务操作；沿用既有 flush、unknown/recoveryHold 保护 |
| bridge 断开 | 撤销该连接授权，不退出应用；已提交事务不会回滚 |
| 服务停止 | 先撤销所有授权，再关闭 native pipe；在途提交可能已经完成 |

长期无人值守启动需独立的实例绑定、持久授权与升级协商；当前不支持，不提供绕过关闭保护的工具。

## 契约 ADR-02

`src/application/contracts.ts` 是本轮 TS 类型与运行时 schema 唯一来源；Zod inference + `toJSONSchema` 输出 MCP schema，不在浏览器运行 Ajv compile、不改 CSP。未知字段严格拒绝。Rust 只传 JSON 帧，不定义第二套笔记业务 schema；跨 TS/Rust 边界由真实 SDK→EXE→renderer 测试验证。未来新增 native 业务契约需生成类型和双端正反例，不能手抄同名类型当一致性证明。

标识彼此独立：MCP id 关联 JSON-RPC；native requestId 关联事件回复；clientId 来自 pipe；correlationId 关联应用结果；operationId 绑定业务意图和幂等；sessionId/localVersion 是草稿身份；expectedRevision 是持久并发条件；taskId 将沿用各域真实长任务 ID，本阶段不伪造。

结果的 `queried`、`draft_applied`、`committed`、`awaiting_user`、`conflict`、`unknown`、`failed` 含义不同。`notes_patch` 成功只是已应用草稿，可能随后被既有自动保存提交；`notes_save` 只有核对 Repository 的原固定请求回执才返回 committed。当前输出 receipt 为原回执身份/版本摘要，不包含正文、原始 SQL 或完整工具输入。即使查到原回执，协调器未消除的错误/草稿也不能被工具清除。

错误包含 code、可理解信息、retryable、合法 next。未授权优先返回固定拒绝，不查对象、不透出项目/正文/路径/会话存在性。输入不含 actor、权限、confirmed=true 或任意 JSON 逃逸动作。能力发现只描述已注册工具；annotations 只作提示。范围正文最多 16384 UTF-16 单元，列表最多 50、工具集合固定 8 项，无 tools/list 下一页；未知 cursor 拒绝。任务/资源/prompts/订阅/HTTP 均未声明。

当前协议固定支持 `2025-06-18`，不能称支持最新规范。实施前读取 [官方 transports](https://modelcontextprotocol.io/specification/2025-06-18/basic/transports) 与官方 SDK README；验证 SDK 锁定 `@modelcontextprotocol/sdk@1.32.2`（独立 `tooling/mcp/`，仅开发工具）。该 SDK README 明示 v1 为维护线，不能把它描述为最新 v2。NDJSON 一行一消息，stdout 只用于协议，日志 stderr；帧 1 MiB，最多 8 连接，各连接队列 16、操作元数据/固定请求 256 条/8 MiB；同工作区进程共享最多 4096 个 operationId 指纹，拒绝跨连接异参复用，不自动淘汰未核实记录。连接内查询串行；大任务另立应用级任务协议。

## 编辑与持久化 ADR-03

范围坐标为 **content.source 原始字符串的 UTF-16 偏移，半开区间，整批基于修改前同一快照**。不按字节、码点、视觉列或 LF 归一化坐标解释。必须递增、不重叠，禁止切开 CRLF/surrogate pair；组合字符按 UTF-16 处理、不做 NFC/NFD；客户端应按完整 grapheme 生成用户可见修改。插入换行须匹配当前文档 EOL，否则拒绝。CRLF→CodeMirror LF 偏移只在编辑器适配端映射，原文不经过整篇 AST stringify。

每个 patch 绑定 session/localVersion/expectedRevision，验证原文 expected 字符串，过期拒绝、不重新定位。有活动文档经注册编辑端口，一次 transaction，一个 isolateHistory 边界；保存回执不替换 EditorState。无活动编辑器暂不支持关闭笔记写入，返回明确 open_document 路径；旧 TipTap 保留原格式、暂不在此工具暴露正文或转换。阶段 2 补原格式范围命令与只读 schema。

session.composing 和 WebView/CodeMirror compositionStarted 双重保护。IME 忙碌可重试同 operationId；真实 IME 不能由合成事件代替验收。读取 saved 和 draft 明确区分，draft_read 独立授权；可编辑权限不自动给予未保存内容读取。

保存沿用不可变 SaveIntent、原 operationId/request/revision、原回执；已有 pending 不允许用外部新 operationId 替换。未知提交先核对原请求，不能采纳其他写入者 revision。checkpoint/recoveryHold/关闭协议保持原样。当前外部 operation 表是连接内存，原生笔记回执与草稿 journal 继续持久；**没有声称重启后外部调用结果查询完整可恢复**。阶段 1 尚须补持久外部操作关联和精确取消/超时状态；有损副本的原操作确认继续已实现，尚不覆盖历史恢复等其他领域。

撤销当前只通过现有编辑器执行；外部 patch 有独立 undo 边界与来源提示，但还没有外部 scope-bound undo 工具。不得由外部盲调 undo 把其他客户端的后续输入一并撤销。

## 权限与威胁模型 ADR-04

当前授权：连接、明确 projectId、动作集合；服务还支持稳定对象白名单（UI 尚未提供收窄控件）。窗口提供只读/可编辑与独立草稿勾选，授权随断连/退出失效，不持久、不默认自动化。用户随时撤销。已有 AI 上传确认和人工审核不能由这些授权绕过。文件、外链、剪贴板、凭据、云端出站均不包含在笔记授权中。

| 威胁 | 边界/对策 | 尚未完成 |
|---|---|---|
| 同机器别的用户/远程连接 | owner/SYSTEM DACL、拒远程、本次实例 endpoint | 跨用户负例及 reparse/安装环境验证 |
| 客户端伪造厂商/授权/确认 | native clientId/PID、可信 UI 授权；无模型确认参数 | 可核验 EXE 展示、确认快照和期限持久化 |
| 越项目/越对象/草稿泄漏 | schema 与 scope 检查；拒绝不读库；草稿独立授权 | 撤销/并发完整矩阵，UI 对象收窄 |
| 笔记 prompt injection | 正文仅数据，无 execute/隐藏上传入口 | 后续 AI 域继续继承人工审核 |
| 并发/丢回执重复创建 | 固定操作身份、Repository 原子回执；不更新 revision 重放 | 跨连接/重启外部操作 tombstone |
| 大消息/频繁请求拖垮编辑器 | 帧/连接/队列/输出/记录预算 | 全局速率限制、频繁查询与长稳实测 |
| 敏感内容审计副本 | UI 只留最多 100 条内存元数据，不记录正文/密钥/完整输入输出 | 持久脱敏审计/保留策略与诊断导出 |
| 文件越界/TOCTOU | 当前不接入文件路径工具，沿用已有 native 资源授权 | 预授权目录、UNC/junction/reparse/open-handle 校验 |

确认设计：服务端持久保存原 operationId、目标、snapshot hash、影响范围、请求摘要、期限及授权代次；只有可信 UI 批准后重新核对，再继续原任务。模型 token、自然语言同意和 confirmed=true 无效。撤销后禁止新副作用，已经跨提交点的任务只查询原结果。当前 notes_markdown_copy 已实现此确认的连接内子集：5 分钟期限、固定原文/会话/本地版本/授权对象身份、只允许可信 UI 继续原 operationId、拒绝及失效处理。副本持久意图沿用原服务；尚无通用持久确认任务。面板授权不充当历史恢复、永久删除或上传的具体确认。

## 阶段和验收门槛

| 阶段 | 实施内容 | 通过门槛/当前状态 |
|---|---|---|
| 0 | 能力矩阵、决策、威胁、进程、契约、迁移计划 | 基线已建立；仍需持续用具体动作回归核对矩阵 |
| 1 | 统一基础、连接、笔记贯穿、幂等回执、确认继续 | 外部进程 SDK 实测；双客户端/UI 冲突；可信确认续办；丢回执/重启恢复；目前实施中，未通过 |
| 2 | 笔记/旧 TipTap/设置/文件/工作台全动作 | UI 和内部 AI 收敛、范围文件授权、历史恢复可信确认、编辑保真、0 缺口动作核验 |
| 3 | 独立导图全动作 | 复用 domain.applyCommand/workspace、search/history/backup；关系/样式/布局/系统剪贴板/六格式真实回读 |
| 4 | 素材/AI/知识多视图 | 上传确认、结果 schema、人工审核不可自批、证据追踪、任务取消/原任务重试 |
| 5 | 商业加固 | 安装 EXE 接入、授权生命周期、诊断、升级、三类宿主、性能/安全长稳；既有 T14 阻断独立解除 |

迁移只在需要持久任务/授权时追加 0018+ 并注册，保留所有既有迁移；本轮无迁移。每阶段必须先闭环验证再扩域，不能先把所有 invoke 原样注册。长任务将统一观察接口（阶段/已处理量/取消请求/真实结果/原 retry），保留不同域事实；协议级 tasks 不作为可移植前提。

工程最终使用项目 Full runner；性能不与构建并跑。真实 IME、读屏、物理 DPI、断电、干净安装/升级仍为人工待验。原始日志/客户端记录/截图放忽略的 docs/audit；矩阵和精简结果才保留在日常文档。
