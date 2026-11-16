# AI 提案与扩展数据：实施前持久化设计

日期：2026-10-29。状态：逻辑设计，未创建表/命令/迁移。R1 只实现提案/预算部分，R2 有存储需求才实现 KV/owner；R3 的主体历史访问另行实现。现有 0001–0020 不改，实施时追加并注册。正文、历史、资源和原回执继续走 [CONTRACTS](../CONTRACTS.md)。

> 2026-11-16 状态更新：操作层已落地迁移 0018–0020（application_operations、typed object、生命周期）；提案/插件/KV 尚未建表。迁移基线现为 0022，后续追加 0023+；本文其余逻辑设计仍有效。

## 关系与归属

```mermaid
erDiagram
  workspaces ||--o{ projects : contains
  workspaces ||--o{ extension_scopes : contains
  projects o|--o{ extension_scopes : project_scope
  workspaces ||--o{ plugin_installations : installs
  workspaces ||--o{ plugin_data_owners : owns
  plugin_data_owners ||--|| plugin_owner_bindings : write_owner
  plugin_installations o|--o| plugin_owner_bindings : current_installation
  plugin_data_owners ||--o{ plugin_namespaces : contains
  extension_scopes ||--o{ plugin_namespaces : scopes
  plugin_namespaces ||--o{ plugin_data : contains
  plugin_installations ||--o{ plugin_owner_transfers : audit
  workspaces ||--o{ ai_proposals : contains
  ai_proposals ||--o| application_operations_v2 : fixed_operation
  ai_proposals ||--o| ai_apply_tombstones : permanent_identity
```

`workspaces/projects` 是现有实体；其余名称均为拟新增表，不表示现有实现。提案从 intent 到 claim 允许暂时没有操作行，因此不是两表强制同步插入的外键关系。逻辑 operation 引用须同时可核活动/永久身份层，不能只外键到会归档的活动行。

| 表与关键字段（省略通用时间戳） | 约束 |
|---|---|
| extension_scopes(workspace_id, scope_id, kind, project_id) | PK(workspace_id,scope_id)，workspace FK；kind=project 时 project_id 非空、scope_id=`project:<uuid>`；kind=workspace-settings 时 project_id=NULL、scope_id 固定 |
| plugin_installations(installation_id, workspace_id, plugin_id, source_identity, package_hash, status) | installation PK，UNIQUE(installation_id,workspace_id)供复合 FK；宿主发放，连续升级保持，卸载保留，重装新身份。plugin_id 不是所有权证明 |
| plugin_data_owners(data_owner_id, workspace_id) | owner 永不由 manifest 指定；UNIQUE(data_owner_id,workspace_id)，不复用已删 ID |
| plugin_owner_bindings(data_owner_id, workspace_id, installation_id NULL, binding_revision, approval_id) | owner PK；同 workspace 复合 FK；installation_id 非空时 UNIQUE，只绑定一份当前可写 owner。卸载设 NULL；旧绑定/转移写审计 |
| plugin_owner_transfers(transfer_id, request_hash, workspace_id, old_owner_id, from_installation_id, to_installation_id, mode, approval_id, before_revision, after_revision) | 固定 requestId/回执幂等；copy 分配新 owner，takeover 只转绑定，不改旧数据/领域回执主体 |
| plugin_namespaces(data_owner_id, workspace_id, scope_id, schema_version, revision, row_count, logical_bytes) | PK(owner,workspace,scope)；复合 FK 到 owner/scope |
| plugin_data(data_owner_id, workspace_id, scope_id, key, schema_version, revision, value_json, value_bytes) | PK(namespace,key)，复合 FK namespace；value/schema 与 namespace 一致，宿主算 UTF-8 字节 |
| ai_proposals(proposal_id, owner_principal_id, workspace_id, scope_id, task_id, attempt_id, create_request_id, proposal_hash, payload, expires_at, pinned, revision, phase, apply_intent NULL) | 来源/对象/会话/批准/包绑定在严格 payload；固定创建 request/hash；apply 前可到期，apply 后 intent 不可更换 |
| application_operations_v2 / 其永久身份层 | 新版本固定命令/指纹/恢复契约；不扩旧枚举。与原任务容量共用，旧查询先按版本过滤 |
| ai_apply_tombstones | 已消费 proposal/apply request/operation 永久唯一映射；字段/容量见下，不存正文或可重放 patch |

**scope 是宿主归属记录，不是插件传来的自由字符串。** 追加迁移为 projects 建 `(id,workspace_id)` 唯一索引，extension_scopes 的 `(project_id,workspace_id)` 复合 FK 引用它，并用 CHECK 验证 kind/编码一致；不改旧迁移。namespace 再通过复合 FK 绑定同 workspace 的 owner 与 scope，不能只查“项目存在”。软删除项目/工作区在 handler/原生事务中拒绝新写入；保留未决任务，不级联删除恢复数据。

`workspace-settings` 只表示**这一工作区内**的用户设置，禁止正文引用，不能称全局用户设置。跨工作区的主题等全局设置使用既有宿主设置机制，不伪造一个默认 workspace、不把旧 projectId=NULL 内容自动归入某工作区。R1 首期仅支持明确 workspace/project；无项目目标在 UI/MCP 返回相应新契约的 unsupported，直到专门定义其归属。

接管步骤固定旧 binding_revision、目标 installation/source/schema/范围与可信批准；在同一原生事务撤销旧写绑定、校验新安装未绑定有数据的另一 owner、建立新绑定并写 transfer 回执。若新安装已有数据，先要求用户独立选择保留/复制方案，不能自动合并或覆盖。copy 读取批准的固定旧 namespace revision，写入新 owner 并保留来源，旧 owner 不变；临时与目标数据都计配额。卸载/重装不重置工作区总占用。

R2 包不是任务 principal，数据接管不附带宿主/外部任务查看权。R3 若开放历史核查，另建显式 `plugin_history_access(installation_id, original_principal_id, workspace_id, scope_id, approval_id)` 只读映射；查询仍取当前调用者权限交集，不恢复 live Grant，不修改原账本 principal。凭同名 plugin_id 不得访问旧数据/任务。

## apply 状态机

```mermaid
stateDiagram-v2
  [*] --> pending
  pending --> rejected: CAS
  pending --> expired: CAS
  pending --> superseded: 新提案
  pending --> intent_recorded: 固定映射 CAS
  intent_recorded --> awaiting_capacity: 已确认 claim 未发生且容量满
  awaiting_capacity --> intent_recorded: 明确继续与新批准 原 ID
  intent_recorded --> ledger_claimed: 原身份 guarded claim
  intent_recorded --> cancelled_before_claim: 原子核无 claim
  awaiting_capacity --> cancelled_before_claim: 原子核无 claim
  intent_recorded --> unknown: claim 响应不明
  unknown --> ledger_claimed: 核实原 claim
  unknown --> intent_recorded: 仅核实未发生的 claim 可重试
  ledger_claimed --> executing: 新授权与原文 guard
  executing --> settled: 核原结果
  executing --> unknown: 结果未明
  unknown --> settled: 核原回执
  cancelled_before_claim --> [*]
  rejected --> [*]
  expired --> [*]
  superseded --> [*]
  settled --> [*]
```

phase 严格枚举就是图中状态：pending/rejected/expired/superseded/intent_recorded/**awaiting_capacity**/ledger_claimed/executing/settled/unknown/**cancelled_before_claim**。另有阻塞原因（awaiting_user、permission_revoked、target_not_active 等），不冒充执行结果。unknown 必须保存 uncertaintyStage=claim 或 execution；图中返回 intent_recorded 只适用于 claim，不能以“暂时查不到回执”推断 patch 未应用。

- `awaiting_capacity` 是未 claim 的可恢复阻塞态，保留完整 plan、映射和配额；释放容量不自动执行，用户明确继续并重新核授权/版本，使用原 ID。
- `cancelled_before_claim` 是永久终态墓碑，不能因容量释放恢复。用户反悔只能复制为新 proposal/request/operation，旧映射保留。
- claim 已发生的取消走原任务状态，proposal 仍由原结果派生 settled/unknown；取消不删除身份，不撤销已提交内容。撤权不释放固定映射。

apply_intent 严格保存 applyRequestId、applyArgsHash、operationId、intentSchemaVersion、固定 plan/planHash、owner/来源绑定。operationId UNIQUE，`(owner_principal_id,apply_request_id)` UNIQUE，未消费时 NULL；每个 proposal 仅一次 pending→intent CAS。reject/expire/apply 竞争同一行，失败者读获胜映射并做结果披露权限检查。

创建提案的幂等窗口与 apply 永久身份不同：createRequestId 由宿主发放并绑定可验证的期限，窗口内原行保留、同参返回原提案/异参拒绝；过期请求一律拒绝，不能因候选已清理重新创建。同一 applyRequestId 即使正文压缩后仍查永久映射，异参拒绝；不向其他主体披露获胜操作。

**claim/取消竞态不能只靠 renderer 内锁。** 新 v2 claim 必须采用 `INSERT … SELECT FROM ai_proposals WHERE phase='intent_recorded' AND 原映射完全相同`，容量与永久身份检查在该语句的宿主约束/触发器内。pre-claim 取消用单条 CAS，并以 NOT EXISTS 同 operation 的活动/永久账本记录为条件；进入 awaiting_capacity 的 CAS 同样要求无 claim，不能覆盖并发 claim 的结果。SQLite 串行化写入：取消先成功则晚到 claim 无法插入；claim 先成功则取消不能报告 cancelled_before_claim。取消响应丢失查原行，不凭内存标志宣布取消。该守卫只用于新 v2 claim，不改 v1 指纹/回执。

intent CAS 后丢响应先读原行；claim 后 phase 更新丢失先查原 operation。执行只能在重新核授权/活动会话/原文后走原领域 handler；重启不自动写入。领域结果和账本更新也有窗口，先核原领域回执；未知 patch 保持 unknown，不重放。这里保证固定身份/恢复核验，不承诺跨窗口 exactly-once 执行。

## 哪个操作走哪条 SQL / 原生命令

以下命令名是待实施契约名，不是现有 API。**SqlClient 仅 execute/select；多次调用不等于事务，SQLite 不支持以可写 CTE 替代任意多表事务。** renderer 继续负责授权、路由与业务编排。

| 操作 | 唯一写入口/原子边界 | 失败与回执 |
|---|---|---|
| 提案创建、拒绝、到期 | Repository 单条参数化 INSERT/UPDATE CAS；宿主通用触发器在同语句检查计数/配额/不可变字段 | 读原行核 request/hash，不重新生成 ID；固定/未决不可自动过期清理 |
| apply 固定 intent | `UPDATE … SET phase='intent_recorded', intent=?, revision=revision+1 WHERE id=? AND phase='pending' AND hash=? AND expires_at>?`；唯一约束与配额预留同语句 | rowsAffected/响应不明读原映射；不与 claim 假称原子 |
| v2 claim、pre-claim 取消 | 上述 guarded INSERT、NOT EXISTS CAS；同库宿主触发器共用活动/恢复预算 | 满则 awaiting_capacity；不明查原 ID；无条件通配 claim 不可用 |
| patch/create/save | 原 renderer handler → 编辑会话/协调器 → 现有领域 Repository/原生事务/回执 | 固定 snapshot/expectedRevision；不新增 Rust 业务路由 |
| 预算预留/结算 | 有界预算行单语句 revision CAS，reservation 内唯一 attemptId；同 Provider 一次在途 | 丢响应读原预留；未知 usage 保留，不能清零重扣 |
| KV 写/删/批量替换/格式升级 | 拟新增窄 `extension_namespace_commit`：SQLx begin → 核 binding/scope/revision/格式/行字节/全局配额 → 写 KV/计数/固定事务回执 → commit | requestId/hash 幂等，冲突/磁盘满全回滚；输入仅 owner/scope/expected revisions/有界数据，禁 SQL/任意 commandId |
| copy/takeover/uninstall binding | 拟新增窄 `extension_owner_transfer`：同 SQLx 事务核批准/双方 binding revision/来源/配额，写绑定/数据/转移回执 | 先核原 transfer 回执；不改领域/历史主体，不执行插件迁移脚本 |
| 终态提案压缩为墓碑 | 拟新增窄 `ai_proposal_compact`：同 SQLx 事务核终态且无 pending/unknown/recovery/固定正文依赖 → 插入唯一映射 → 删除允许清理的候选正文/更新计数 | 崩溃整批回滚；不是删映射，不触碰领域账本 |

窄原生命令通过 TS/Rust 生成契约、有界参数及版本化回执，不接受任意 BEGIN/COMMIT/SQL。KV 转换先在宿主/将来的隔离计算端形成固定旧快照与有界新数据，再由事务重核 namespace revision；写锁内不等模型/插件。首版不做分片在线迁移/大型 blob，超限拒绝；以后 blob 必须另有受管引用/全局配额协议。

## 配额、墓碑与容量体验

候选/固定 intent 初始硬预算：每 workspace 128 份/32 MiB，按 payload+plan+来源等实际 UTF-8 字节计，生成临时产物也算。intent 未 claim、pending/unknown/recovery 及用户固定内容均受保护；空间满可导出或清理**可清理的已决内容**，不删未决。v2 操作和 v1 共用现有活动/恢复额度，不另开无限账本。

墓碑的最小字段是 formatVersion、workspaceId、ownerPrincipalId、proposalId、applyRequestId、operationId、proposalHash、applyArgsHash、planHash、originBindingHash（task/attempt/包或官方动作/版本等固定来源）、terminalState、terminalOutcomeHash、consumedAt/settledAt。ID 固定 UUID，摘要固定 SHA-256；无正文、恢复 patch、自由错误信息。每行规范序列化后以 UTF-8 实计，设计上限 **2 KiB/条**，实施前用最长合法值验证。已有 claim 的完整终态结果由原操作永久身份层保留，不能只用摘要替代回执查询；cancelled_before_claim 没有账本行，由墓碑的终态和固定映射核验，不能声称存在领域回执。

原“10,000 条/8 MiB 硬限”撤销：不能假定 800 字节够用，也不能让第 10,001 次正常写作永久停用。两者改为**容量提醒阈值**，不是终生准入上限；显示实际字节、数量、增长与 DB/WAL 磁盘占用。永久映射仍随使用增长，不能承诺有限磁盘支持无限幂等。准入时为该 intent 的墓碑预留最多 2 KiB，压缩时不需再争逻辑配额；原生磁盘满仍须保留原行并阻止新消费，不假报告成功。

正常容量治理优先无损压缩已决正文与清理未固定未消费候选；达到工作区软提醒可继续，磁盘不足/候选硬限则显示具体原因、待核原任务、独立导出/合法清理/重试入口。导出本身不释放永久身份，也不能以删除 unknown 换空间。若未来需要永久身份硬限/离线归档，必须先定义仍可查询拒绝重复的无损契约及 UX，不能静默加停止上限。

R2 KV 起点：每 owner/project 16 MiB、10,000 行、单值 256 KiB；workspace-settings 1 MiB；每 workspace 含卸载保留数据总量 128 MiB，copy/转换临时数据另计。逻辑字节不是物理磁盘上限；必须实测页/WAL/索引/临时空间对核心保存/关闭的影响，失败就暂停写入型扩展并评估独立库，不提高预算掩盖。

v3 备份排除扩展 KV、设置、聊天/提案及预算；安装/启用、备份/恢复界面明示。独立导出携带 owner/scope/schema/hash/来源，导入默认新 owner/明确目标项目、校验配额/引用，不信任外来 UUID，不带 key/live Grant。卸载默认保留；删除仅批准空间和无引用产物，不能删操作核验身份。

## 写迁移前门槛

严格 TS 运行时 schema/SQL 约束/双端契约、最长墓碑计量、跨 workspace/project FK、接管双写 CAS、版本查询分流、claim/取消/容量竞态、每个持久窗口崩溃/丢回执/磁盘满均须有实现验证方案。R1 不因本页含 KV 而提前实施 R2 表；本页不能作为已验证的事务证明。
