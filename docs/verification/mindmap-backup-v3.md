# 独立导图备份与恢复（2026-10-27）

## 范围与格式约束

核实的旧行为：v2 原生 `documentBackup` 使用 SQLite 一致读事务，包含笔记、回收站、整理信息、当前保留笔记历史与授权资源；UI 曾明确排除独立导图。没有将旧包升级为“含导图”，v1/v2 仍按原范围读取，旧持久意图、缓存包和原始回执继续有效。

新建包为 `MMBK0003` / manifest.version=3，沿用 v2 无压缩容器：8 字节 magic、8 字节大端清单长度、64 字节小写十六进制清单 SHA-256、UTF-8 JSON 清单、按 asset_records 顺序拼接的原始资源。清单仍采用 format=mosaicmind-documents / hashVersion=1；顶层字段仍为 format/version/hashVersion/createdAt/legacy/tables/targets。头部和清单版本必须匹配，不接受重复 JSON 字段、未来版本、未知字段、尾随字节或未声明资源；SHA-256 只证明完整性，不是来源认证或加密。

v3 在 v2 表集合上增加：

| 表 | 字段 | 规则 |
|---|---|---|
| mindmap_documents | id,project_id,title,root_topic_id,revision,snapshot_json,created_at,updated_at,deleted_at | 包括回收站；行身份/标题/中心根/项目必须与正文一致 |
| mindmap_versions | map_id,revision,snapshot_json,created_at | 包含快照时数据库实际存在的全部版本；复合键唯一，版本不得超过当前版本，必须有与当前正文一致的当前历史基线 |

正文使用现有独立导图 schemaVersion=1，保留主题树/自由主题、备注、关系/走线、折叠、锁定、坐标、主题/分支样式/局部覆盖以及内嵌 PNG/JPEG 背景。正文是权威，当前主题/关系索引在恢复事务内重建，不备份易失的派生索引。

“保留历史”不表示无限历史：当前原生导图保存保留最近 20 个已提交版本，备份不再额外裁剪数据库已有版本，也不伪造已清理的版本。笔记沿用现有保留策略。未提交笔记或导图草稿（含正在输入、失败、冲突、recoveryHold）、检查点、会话撤销栈、导图视图/最近记录、已清理历史、原操作回执/待执行请求、AI/图谱/画布、设置、凭据和外部文件均排除。UI 在操作前和预检时说明；备份不会隐式保存、清除或替换草稿，成功文案为“已提交范围备份成功”，不宣称完整工作区镜像。

预算沿用旧包：清单 64 MiB、总包 512 MiB（含 80 字节头）、资源 4096 份/单份 32 MiB；笔记/导图各 10000 份，两类历史各 50000 条，总序列化记录 100000 条。导图每快照 8 MiB、5000 主题、10000 关系、深度 128；正文文字/样式/端点使用现有严格校验。背景实际解码字节最多 4 MiB、最长边 8192、最多 1600 万像素，验证签名、base64、类型与完整解码；历史内重复背景各占清单字节，不去重、不漏算。超预算显式失败，不扩大预算或裁剪数据。

预检显示笔记、导图、两类保留历史、受管资源、含历史的嵌入背景份数、逻辑字节、外部链接遗漏、固定映射、预算和旧包缺少导图的提示。逻辑字节不含 80 字节头；最终发布仍核对实际总包字节。映射后的正文也在确认前校验，ID 变长导致超预算不能留到提交后才发现。

## 恢复协议

读取选择文件的固定句柄，验证完整包；前端继续逐条用当前 codec/生产 AST 精确校验笔记引用。确认前不写目标正文。确认固定包哈希、目标 appId、operationId、请求哈希及映射，沿用 `backups-v2` 私有目录，保持旧意图兼容。文件不覆盖发布，完整意图先落盘；同一意图永久绑定原任务。

项目、导图、笔记、资源等 ID 沿用 operationId+表+源 ID 的确定性映射。导图主题和关系 ID 由目标导图 ID+种类+源局部 ID 确定，跨保留版本稳定；预检列出复合源键 mapId:localId 的映射，历史版本号保留。普通新建的 expectedRevision=0 语义对应于恢复目标必须不存在：数据库唯一键与同一 BEGIN IMMEDIATE 事务保证冲突整批失败，不覆盖已有内容。不会通过采纳另一个写入者 revision 重试。

原生同一事务插入笔记/导图正文、历史、授权、导图主题/关系索引与原始恢复回执。已有编辑会话不替换，完成后全局刷新项目、笔记与导图列表（无需打开备份面板）。同 operationId/request 重试返回原回执；不把导图旧操作回执复制成新环境可执行请求。没有新增数据库存储结构，因此不需要迁移；0001–0017 均未修改。

持久意图存在但无回执时仅继续原恢复；回执读失败或与映射/实际对象不符时为 unknown。前端、AI 适配器与原生新任务入口均阻止另开操作；unknown 阻止关闭，准备期可取消，进入事务提交边界后不能承诺取消。失败保留原草稿与数据，任务暂存保守保留供核对/原任务重试。

## AI 能力与系统边界

`src/services/documentBackupTools.ts` 提供 MCP tools/list、tools/call 适配器，使用与 UI 同一 DocumentBackupStore 和 Repository/原生命令，不模拟点击或写数据库。宿主可调用 createDocumentBackupTools(service, authorize).handle(method, params)。参数/结果为严格 Zod + JSON Schema，工具版本 1，稳定 operationId、结构化错误与真实状态；只读/创建/恢复权限来自宿主，不接受工具参数自授。

| 操作 | 覆盖 |
|---|---|
| 发现、查询状态、预检清单/遗漏/预算、持久结果 | tools/list、status、inspect |
| 创建、选择恢复包、确认恢复 | start(create/restore)、confirm；确认需宿主记录用户对原 operationId 的明确授权 |
| 取消、原任务重试、继续持久任务、释放已结束任务 | cancel、retry、resume、release；unknown/未完成已确认任务禁止释放 |
| UI 一致性 | 同一任务 store，全局恢复完成订阅刷新列表，现有草稿不替换 |
| 原生文件选择 | 返回运行状态，仍需用户完成系统选择；选择取消可查询 |

该备份适配器尚未注册到正式外部 MCP 工具链。仓库已有 named-pipe/stdio 传输和部分正式工具，范围见 [MCP 架构](../mcp/architecture.md)；备份的宿主授权、系统选择与确认续办仍需接入及跨进程验收，不能将适配器测试写成外部备份服务通过。这是集成边界，不属于数据恢复能力的人工替代。

## 验证结果

最终工程：typecheck、lint、全部前端 64 文件/870 测试、集成 128（包含于全量）、build、生产 Markdown Worker、导图 Worker、Rust 89 测试与 Release no-bundle 均通过。Full 原轮中一项既有 Ctrl+K 焦点断言没有等待产品 requestAnimationFrame；保留相同焦点要求并等待实际焦点后，全量 870 项重新通过，没有放宽产品行为或删测试。Full 原始 results.json 保留失败记录，补跑见 test-final.log；合并核验见 final-verification.json。原始证据目录：`docs/audit/checks-20261027-184048-82fd7fdb/`。

全新隔离 source/target appId + 合成 SQLite 的最终完整轮次：`docs/audit/mindmap-backup-v3-desktop-20261027-5/`。六阶段共 74 项检查通过，包含 3 次核实身份后强制中断、3 次正常退出；每次退出后只读检查 integrity_check、foreign_key_check、恢复映射、正文/历史/资源字节均通过。默认 Release 构建已恢复，没有启动默认应用或访问真实库。

| 验证 | 结果 |
|---|---|
| 混合 Markdown/旧富文本、笔记回收站、整理层级、资源与导图 | 同一 v3 快照，当前正文 + 笔记历史 + 导图三版历史全部核对 |
| 中文长文本、组合字符/emoji、多个关系、折叠、样式和背景 | 原生回读、投影计数、实际导图 UI 重开、真实 .mosaicmap 发布并回读一致 |
| 快照后的外部笔记/导图保存、历史维护 | 不改变已固定包；真实 CodeMirror 实例与选区保持 |
| 资源写入中/事务提交前/提交后回执未返回 | 各自独立重启核对，无部分导图/笔记批次；整批仅一张原回执 |
| 回执不可读、重复原任务重试 | UI 禁止另开操作；恢复可读后返回相同映射与原始回执，无重复副本 |
| v1/v2 | 按原范围预检；导图/导图历史为 0；取消后原数据不变；原生另有 v1/v2 真容器读写回归 |
| 损坏背景、截断、未声明尾随字节、清单预算 | 原生预检拒绝，目标所有数据表保持不变 |
| 恢复后笔记历史恢复/继续编辑/携带资源导出 | 实际 UI 操作、资源图片解码、原生输出文件字节通过 |
| 导图回收站、历史清理边界 | Rust 合成库连续保存到 26 版后移入回收站，备份/恢复实际保留 7–26 共 20 版，不伪造更早历史 |
| AI 命令 | 权限拒绝无信息泄漏、严格 schema、明确确认、取消、固定 ID 重试、unknown 禁止另开/释放；与 UI 同一任务 store |
| 后台恢复完成 | 未打开备份面板也刷新列表；现有后台 recoveryHold 导图会话、未提交文字和历史引用保持，无提交调用 |

补充真实原生关闭请求：`docs/audit/mindmap-backup-v3-desktop-20261027-6/` 复用已核实 EXE 哈希的同一隔离合成库，7 项通过。回执不可读时，真实 Tauri close 请求在 backups 阶段阻止销毁，同一 PID 仍存活；直接原生新任务入口也拒绝；回执重新可读后精确返回原始 result_json、笔记/导图正文不变，再正常退出并只读核对。不是只测试按钮禁用或伪造关闭结果。

早期 1–4 轮保留，不冒充首次全部成功：旧驱动项目对话框/文件菜单选择器已适配当前工作台；一份合成 v1 夹具错误放入 tagged TipTap 而被产品正确拒绝，现已还原 v1 原始 document；续测 runner 读 UTF-8 expected.json 曾未显式指定编码，现已修复。最终第 5 轮在全新 source/target 库完整通过，第 6 轮专测关闭保护。

复现：

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/run-checks.ps1 -Full
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/run-markdown-t12-ui.ps1 -EvidenceDirectory docs/audit/<新的目录名> -CdpPort 19867
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/run-markdown-t12-ui.ps1 -EvidenceDirectory docs/audit/<新的补验目录名> -ResumeFrom docs/audit/<已完成的隔离目录> -ResumePhases unknown-close -CdpPort 19867
```

剩余人工/系统边界：本次文件选择和故障点由隔离测试夹具提供，不等于人工原生选择对话框、真实磁盘满/ACL 或真实断电验收；进程中断不能代替断电。真实 IME 候选窗、读屏、物理 DPI、安装/升级/卸载及原有长期内存/关闭超时发布阻断继续保留。外部 MCP transport/授权宿主仍需接入上述适配器。原始日志、截图和合成数据库仅在 docs/audit/；未提交或发布。
