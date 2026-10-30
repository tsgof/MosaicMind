# 独立导图版本历史（2026-10-28）

## 实现与数据依据

迁移 0017 的 `mindmap_versions(map_id, revision, snapshot_json, created_at)` 保存完整文档；`mindmap_operations` 永久绑定 operationId/requestHash/原始回执。未修改迁移。过去只有保存内部快照，本次才增加独立导图历史 UI，不能把旧快照机制称为此前已有完整历史界面。

`MindmapRepository.versions/version` → `mindmap_versions/mindmap_version` 在原生 SQLx 读事务中读取同一数据库快照；不从前端直查表。列表返回当前 head 和保留版本，读取须带列表 head；不存在、删除、过期 head 和已淘汰版本明确失败。列表包含标题、revision、时间；预览为安全 SVG 图片、历史折叠状态及分页完整主题/备注/关系文字，复用原样式/背景/关系渲染。旧 schemaVersion=1 可选样式字段不被静默补写到数据库。

恢复请求为 `kind=history`，额外绑定 `sourceRevision`，同时固定原文档/会话、本地版本、expectedRevision、完整快照、operationId 和 requestHash。BEGIN IMMEDIATE 中先查原回执，再校验 head、未删除状态、项目、来源版本和完整 JSON 值，之后复用原文档/规范化索引/历史/回执的单事务提交。恢复生成 expectedRevision+1，不回滚数据库 revision，不批量清空历史。

保留策略：普通保存继续滚动保留最近 20 版；本次明确恢复的事务不淘汰已有历史，故恢复后可暂时超过 20 版。后续普通保存仍按原 20 版策略淘汰；这里不承诺永久归档。回执查找先于来源版本校验，所以来源后来被淘汰也不会阻断原已成功恢复任务的幂等重试。无新增 GC/VACUUM。

## 会话行为

| 状态/动作 | 浏览与预览 | 恢复 |
|---|---|---|
| 脏草稿/未确认主题输入 | 可读已提交历史；不结束输入，不换正文、选区、视口、撤销/重做 | 禁止；先保存，再刷新列表/重新预览 |
| 正在保存（包括回执后的检查点收尾） | 可读；回执可能让原预览失效 | 禁止 |
| unknown/conflict/recoveryHold/error | 可读；不更换保存基线 | 禁止；先核实原操作或恢复安全副本 |
| 干净已保存 | 可读 | 「恢复此版本…」后再明确确认；令牌绑定固定预览 |
| IME composition | 不新开历史；已有历史不采纳半个候选 | 禁止 |
| 后续编辑、保存、切图/切回 | 切图关闭浏览；异步旧响应被忽略。编辑/保存后的旧预览可看但不可恢复 | 原确认失效，不能借新 revision 继续 |
| 关闭浏览/Escape | 释放图形 URL，焦点返回原控件；不改草稿 | 尚未开始提交的异步确认失效；已持久化的保存任务继续 |
| 关闭导图/窗口 | 沿用 flush 与检查点；窗口关闭开始即取消旧浏览响应 | unknown/conflict/recoveryHold 未解决时仍阻止关闭；不绕过 20 秒产品预算 |

恢复确认后，固定历史内容作为新草稿和单个撤销单元进入原会话，原正文在撤销栈，原基线和 revision 在原回执被验证前保持。原有本地撤销条数/字节预算沿用。提交前完整 pending 请求先写检查点；丢回执在保存状态中「核实并重试原请求」，不创建新恢复。崩溃启动先查原回执；已提交则确认原结果，未提交则 recoveryHold，用户明确恢复后续办原请求。来源失效/其他写入者冲突保留恢复草稿与原基线，可恢复安全副本；不采纳另一写入者 revision。

UI 使用原生模态对话框、Tab 焦点约束/Escape、命名列表/只读预览和 live status；深浅主题与小窗口滚动。图形保持历史折叠，文字页每页各 50 个主题/关系，备注保持换行。读事务/图形生成支持取消或重试，不伪造百分比；恢复提交不提供假取消按钮。

## AI/MCP 覆盖

`versionHistoryTools.ts` 提供标准 `tools/list` / `tools/call` 方法适配器 `mindmap_version_history`，Zod 参数/结果 schema，版本 1。open/preview/status/request_restore/confirm/retry/cancel/close 与 UI 共用 `workspace.versions` 和原保存协调器。返回预览令牌、会话、来源/head、本地版本、operationId、保存状态、新 revision 与结构化错误。恢复前需要导图范围授权；模型提交 token 不等于人工确认，宿主必须通过独立 humanConfirmed 回调核验用户确认，默认拒绝。retry 仅续办 pending 的原历史请求；cancel 仅取消读取，不撤销已提交写入。

该方法适配器尚未注册到正式外部 MCP 工具链。仓库已有 named-pipe/stdio 传输和独立导图核心工具，范围见 [MCP 架构](../mcp/architecture.md)；历史恢复的宿主授权、人工确认回传和实际跨进程一致性仍待接入/验收，不能将局部适配器视为正式工具已开放。

## 验证与限制

专项单元覆盖：只读预览保持未确认文字/选区/撤销，六种非干净状态阻止恢复，过期/切图迟到响应，显式确认、新 revision/撤销/重开，丢回执精确重试，提交前和提交后检查点恢复，其他写入者冲突与关闭阻断，AI schema/权限/人工确认及 UI 一致性。原生真实内存 SQLite 事务测试覆盖旧字段、嵌入背景、关系/路由、样式/折叠、20 版淘汰、伪造快照、过期 head、恢复后的来源保留、另一写入者推进后的原回执重试。

实际结果：

| 检查 | 结果 | 证据目录（均已忽略） |
|---|---|---|
| 完整工程 typecheck/lint/test/integration/build/Markdown Worker/导图 Worker/Rust/Release no-bundle | 9/9 通过；当轮前端 896、Rust 90，集成 128（计入前端总数） | `docs/audit/checks-20261028-135403-57892b26/` |
| 最终仅类型收紧（history 必须带 sourceRevision，其他 kind 禁带）与取消读取回归补验 | typecheck/lint/897 前端测试/build 全通过；运行时实现不变 | `docs/audit/mindmap-history-final-frontend/` |
| 独立 appId 生产桌面四阶段 | 27/27 自动检查通过，四阶段只读物理库 integrity/FK/规范化行一致性核对通过，无 renderer 异常 | `docs/audit/mindmap-history-20261028-c/` |

桌面覆盖 25 个真实原生提交后的滚动 20 版淘汰、完整主题/备注/背景/关系/样式恢复为 r26 且原历史仍在、1440×900 / 800×600 深浅主题截图及目视检查、焦点返回、真实提交成功后丢失回执（r27 原回执重试不增加 revision）、另一原生命令写入后冲突（r28 不被覆盖）及安全副本。提交前 IPC 失败留下固定历史请求检查点；核对 PID/EXE/StartTime/appId/存储后强制结束该合成进程，重启 recoveryHold，用户确认后原 operationId 续办为 r29；再次完整进程重开，逐值比较来源 r9 完整快照一致。正常关闭约 93–122 ms，保留原 20 秒预算；故意崩溃阶段不算正常关闭。

隔离身份为 `com.mosaicmind.releasesmoke.mindmap20261022.run20261028135223`，合成库无笔记、9 个导图（含冲突安全副本）。测试创建均经原生命令提交，前端正式接口无直读写数据库；物理核对仅在身份校验和进程关闭后只读进行。未使用现用安装或真实库。

保留失败轮次：`mindmap-history-20261028-a` 的驱动直接 click 却断言应返回入口焦点，修正为先聚焦入口后再触发；`-b` 尝试改不可写的 Tauri invoke 属性，故障注入未生效，unknown 等待超时，未计为通过。最终 `-c` 使用既有 IPC fetch 路径，显式断言真实响应已被丢弃；未放宽产品超时或绕过冲突/关闭保护。原始日志、进程身份、截图与数据库核对只存忽略目录 `docs/audit/`。

人工待验：真实微软/百度 IME 候选窗、实体键盘完整路径与实际读屏、物理 DPI、OS 断电/磁盘满/ACL。CDP 输入与进程强制终止不等于真实 IME 或断电通过；本任务不解除现有发布阻断。
