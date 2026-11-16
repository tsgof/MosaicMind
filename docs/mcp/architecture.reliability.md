# AI/MCP：0019–0022 实施增量与可靠性细则

[返回架构总览](architecture.md)；当前验证结论见 [验证入口](verification.md)。

本页承接原 `architecture.md` 中的实施增量与可靠性细则，拆分原因仅为单文件体积；决策、门槛与安全边界仍以架构总览为准。

## 0019 业务闭环增量（不等于阶段 2–5 完成）

0019 阶段保持 v1 笔记字段语义，增加可选 typed object `{kind:'note'|'mindmap',id}`；导图结果 noteId 始终 null，领域回执使用 mapReceipt。该阶段加入 notes_state、7 个 mindmaps 工具和 documents_export_source，当时共 21 工具；0020 再增容量/维护工具，现有 v1 整体冻结，后续能力不得继续扩此枚举。input/output 均由同一严格 Zod 契约生成。旧 notes_read 可继续使用，新客户端可指定 expectedRevision/sessionId/localVersion 固定范围快照。

Grant.mindmaps 明确分开对象白名单与动作；未设置不授权导图，草稿读取独立。操作记录 typed object 用于当前归属/结果复核和分页过滤，不把 mapId 填进 noteId。追加迁移 0019，仅约束 typed object 身份不可变；0018 与更早迁移不改。查询、取消、重试和可信任务面板使用同一原操作身份。取消排队任务须原对象 edit，已提交不回滚。

导图创建沿用 MindmapWorkspace 的新非激活创建入口，固定 intent 在执行前写入原 ledger/checkpoint；保存共用 makeIntent、原生事务、原回执。批量命令复用 domain.applyCommand，预检后单次 workspace.command，不提供盲目 undo。布局复用工作区现有几何逻辑。原固定保存重启续办要求重新授权、同会话/版本/正文/原意图，冲突不提升 revision。新增外部保存授权 guard 在 checkpoint await 后再次核验，后续自动保存不能绕过撤销。

主题树限制沿用 5000 节点/128 深度/8 MiB，严格父子关系、唯一 ID/排序、文本限制与会话准入预算；客户端提供主题 ID，保存后原样核验，无隐藏映射。范围读取固定持久 revision；草稿还固定 session/localVersion。默认每页最多 128 主题，按完整 text + structuredContent 帧的 UTF-8 字节动态裁页以保护最大 Unicode/转义备注；高级关系和背景图片明确不由该 API 返回，完整源导出保留全部内容。

源文件导出是显式 export 动作和逐任务可信 UI 确认；固定已保存快照持久于恢复输入，模型不能指定路径/覆盖批准。复用现有 nativeExportFiles 或 mindmap_stage_export/finish_export，目标由原生选择，沿用目录句柄、文件身份、暂存、原子不覆盖发布。导图发布补充目标身份与完整字节回读及 SHA-256；已存在目标不覆盖。排队/待确认可取消，已进入原生选择/发布不假回滚。发布前重启丢失原生目标权限时保留 unknown，不静默重选新路径。

尚未接入：导图高级样式、自由主题、关系操作、剪贴板、外部 undo、历史恢复、图片/PDF 等高级导出；Markdown 结构导图双向同步仍不存在。能力矩阵只标本轮具体动作 partial，不标全功能完成，不解除 T14。

范围读取不切开 CRLF/UTF-16 代理对：非法起点明确拒绝，页尾可缩短，nextOffset 给出真实后续范围；limit 太小不能进展时要求增大。笔记旧读取结果字段保持不变，新增状态由 notes_state 查询。操作分页在 SQL 限页前按笔记/导图各自动作过滤，不能让仅导图授权通过笔记任务游标窥探 ID。原固定创建与保存都可在检查点重启后明确续办；撤销禁止新提交，可信 UI 仍可核实已经发生的原提交回执。

## 2026-10-29 可靠性增量

追加 0020，不改既有迁移；新增 operations_capacity/operations_maintain，两项能力计入动作矩阵但仍为 partial。输出的状态判别联合要求 committed 有实际对应 receipt/mapReceipt/已发布 file，运行时核对 operation/object/revision；查询、草稿修改、提交类别分别约束 data。commandRegistry 汇合严格输入/输出、权限动作、描述和 annotations，UI 应用服务与 MCP 使用同一校验。内部构造对象保持兼容 v1，边界提供 ValidatedApplicationResult 判别类型；不使用 any 或任意 JSON 结果逃逸。

发送不再静默 try_send 丢回执；原生队列/写入各 5 秒，完整序列化 NDJSON 超限替换为关联协议错误，无法发送则关闭并脱敏诊断。取消通知绕过请求槽且不等待输出队列；控制帧输出队列已满时直接关闭，防止读循环无限等待。断连中止传输 worker，释放 pending，不取消已经进入提交的领域事务。服务/schema 异常转未知或失败，RPC 兜底 -32603 并保留 ID。领域原回执查询独立于传输成功。

原生 savedPage 在同一读事务提取 header 与按原始数组序排列的候选范围，限制条数及累计字节；最终由完整 MCP 序列化再次裁页。仅轻量 metadata 用于归属/revision 再检查，未缓存绕过撤权/移动/删除。summary 只传 header/计数；指定主题/子树与草稿仍复用完整加载路径，是明确性能边界。列表在同一事务读取导图库 epoch；旧 offset 客户端续页需升级传版本，其他读取参数与 v1 信封兼容。

连接身份查询持有同一 Windows 进程句柄读取 EXE/StartTime，发现已退出则标不可获取；仅观测本地 bridge，不推断宿主/厂商，未实现签名校验与稳定 endpoint。主体名称与时间只作显示，不授予权限；旧主体须可信 UI 显式选择重新授权，旧批准不恢复。验证与待验见 [报告](verification.md)。

## 可靠性与兼容细则

固定协议 2025-06-18；不新增传输或业务写入层。RPC 异常脱敏并保留 request ID；领域提交与传输成功分开。输出按完整 NDJSON 帧计字节，发送队列/写入均有期限，失败关闭连接；取消通知不等待普通响应队列。

### 持久身份

追加 0020，不改既有迁移。4096 从终身身份数变成未归档任务上限，256/8 MiB 恢复输入预算不变。queued/running/awaiting_user/unknown 和任何持有 recovery 的记录不得归档。settled 且 recovery=null 才可进入永久身份层；主体、请求哈希、对象和关联 ID 不变，永久记录禁止删除、重新激活或修改。完整终态结果/原回执以 gzip + base64 存入 result_pack，metadata 保留身份和 result.state/noteId 摘要供授权及分页；get/list 透明还原并校验结果身份。解压有 128 KiB 硬界；缺压缩 API、结果超界或压缩后不省字节时保留完整原 metadata，只归档。每批最多 50 条，每行以旧 metadata、archived=0、recovery=null 作 CAS 原子更新；中断后处理剩余记录。准入自动维护同主体/项目最多 50 条，UI/MCP 可显式调用相同接口；不需敏感确认，因为不删除身份、内容或原回执。

永久层使用 SQLite 主键，主体/项目/游标和活动归档索引；容量计数由同事务触发器维护，查询不全表扫描。metadataBytes 计入 metadata UTF-8 和 result_pack 实际 base64 存储字节，recoveryBytes 单独计数；都不等于含页/索引/WAL的物理大小，压缩不会自动缩小数据库文件。无终身条数硬限，永久身份持续增长；磁盘满须释放应用外的磁盘空间，再查询/重试原 operationId，禁止删 ledger、VACUUM 或重用 ID。后续归档格式迁移须继续保留原身份/回执。旧库不自动丢任务，第一次新准入渐进归档合格终态。

### 读取与兼容

保留 v1 信封与原工具名称，扩展 summary/topicIds/subtreeId，提高条数上限至 128，但用 UTF-8 完整响应预算动态裁页；最大合法单主题可推进。revision/session/localVersion 前置条件不变；授权披露前重新检查。普通 saved 页走原生有界范围，summary 只传 header/计数；指定主题/子树及草稿仍完整加载，SQLite 仍解析 snapshot_json。列表续页必须传首页的 mapListVersion 作为 listVersion；变化返回 version_conflict，旧 offset>0 缺版本明确拒绝。工具输出继续运行时校验；精确 schema 的声明必须与真实返回一致。稳定本地实例定位暂不新增：endpoint 与授权独立；失效配置提供明确重新连接步骤。
