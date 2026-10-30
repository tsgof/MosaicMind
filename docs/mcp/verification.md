# AI/MCP：实施与验证边界

## 2026-10-29 可靠性增量

本轮四阶段改进已落代码，工程验证与桌面验收分开记录；固定支持 MCP 2025-06-18，不声明未实现的 resources/prompts/tasks。能力矩阵为 345 动作、38 项部分接入（11.01%）、严格完成 0；共 23 工具。旧 TipTap 直接编辑、高级导图、历史恢复、素材与 AI 任务仍未完整接入，原 T14 发布阻断保留。

- 传输：响应队列和 writer 各有 5 秒期限；完整序列化 NDJSON 帧限 1 MiB，超限尽可能返回关联错误，发送失败明确断连并记录固定脱敏原因。取消通知绕过普通请求槽；断连/停止/重载释放协议会话，提交与发送结果分离。省略 arguments 按空对象处理，显式 null 不放宽；异常和非法输出有合法关联 RPC 错误。
- 生命周期：追加并注册 0020；4096 仅限未归档任务，恢复输入仍限 256/8 MiB。当前主体/项目每批最多 50 个合格终态，完整结果/原回执无损 gzip 归档，不省字节则保留原样；不可变永久身份不删除、不重用。UI 和 MCP 共用容量/维护接口，计数含实际 result_pack 字节；中断按剩余记录续办，旧 v19 任务升级后保持原请求及回执。
- 读取/契约：saved 导图页原生有界取数，默认最多 128 主题并按完整 text + structuredContent 的 UTF-8 帧裁页；摘要、指定主题和子树可选。披露前轻量 metadata/草稿版本复核。列表续页须携带首页 mapListVersion 作为 listVersion，变化拒绝混页；缺版本的旧 offset>0 明确拒绝。工具注册表共用输入、输出、动作和 annotations，state 判别及 committed 原回执语义运行时校验。
- 连接：同一进程句柄核验 bridge EXE/启动时间，退出或不可获取明确标注；签名未核验，不据此推断宿主厂商。恢复主体显示可信 UI 名称、建立及最近授权时间，旧时间未知。稳定 endpoint 定位未实施，失效配置提示重新启用、复制配置并重新授权。

工程证据：早期两轮 Full 全过保留于 `docs/audit/checks-20261029-123554-0965ba69/`、`checks-20261029-125134-fc78e94f/`；后续 `checks-20261029-125538-343b9973/` 的 build 在生成第三方声明文件时收到文件打开 UNKNOWN，其他九项通过。`checks-20261029-130517-dc01607c/` 的新增测试 SQL 结果索引缺少空值处理，类型/build 失败；容量夹具逐条经服务建立超过默认 5 秒，前端 962 通过、1 超时。已修复类型并批量建立合成身份，仍逐条执行真实 SQL 约束，不延长超时或放宽断言。两轮失败均保留，不计通过。最后还修复已归档原命令重发误写 ledger 的路径，并断言重发/原重试返回原回执、不重复调用领域创建。新增压缩、物理重开、字节计数与中断续办断言后另跑最终 Full，不合并不同版本的检查数。

**最终工程轮：** `docs/audit/checks-20261029-130926-0667381b/`，Full 十项全部 exit 0：能力矩阵、typecheck、lint、前端 72 文件/963 项、集成 128 项（前端子集）、build、Markdown Worker、导图 Worker、Rust 102 项及 Release no-bundle。额外两份 MCP 驱动通过 node --check，三份 Python 脚本通过 ast.parse；git diff --check 无空白错误。原生测试仅对子进程指定新的 docs/audit TEMP/TMP，未修改永久环境或测试断言。原始日志保留于忽略目录，不替代桌面/模型验收。

**本轮真实桌面专项未通过：** `docs/audit/mcp-reliability-20261029-1/`、`-2/`、`-3/` 使用独立 appId/EXE/合成存储，均在 renderer 就绪前失败；已捕获 SQL 插件建立配置目录 PermissionDenied（code 5）及 SQLite unable to open database file（code 14）。未执行本轮 SDK 业务闭环、UI 截图或最终物理库核验；扩展驱动仅完成静态/语法检查。三次应用均自然退出，未强退、未改系统 ACL、未使用现用库。旧轮桌面通过证据只证明当时版本，不能替代本轮验收。

**真实模型会话待验：** 没有独立授权配置，不读取现用登录、密钥或配置。SDK、单元测试及 discovery 均不能替代。当前协议官方 lifecycle/tools/cancellation 页面本轮已 HTTP 200 获取并留在 `docs/audit/mcp-protocol-*`，固定版本未升级。

剩余边界：SQLite 仍解析完整 snapshot_json；指定主题/子树及草稿仍走完整加载；永久身份持续增长，压缩不自动缩小数据库文件，不自动 VACUUM，磁盘满须释放应用外空间后查/重试原 operationId。真实 Windows 磁盘满、完整宿主/桌面故障组合、签名和稳定定位尚未完成验收。

## 2026-10-28 历史基线（以下数字与限制不代表当前实现）

2026-10-28。阶段 1 的持久操作、跨连接恢复、取消和笔记宿主子集已实施；**阶段 1 尚未通过全部门槛，不能宣传全功能接入。** 阶段 2–5 未完成，原 T14 发布阻断保留。

### 追加门槛：本轮事实

用户已明确确认没有专用隔离模型配置。完整 Codex/指定 DeepSeek Harness 模型会话保留待验；没有读取现用登录/密钥，也不使用 mock 模型补验。`docs/audit/mcp-gates-docs-20261028/` 保存本次 CLI help、重新生成的 experimental app-server schema、官方 MCP 页面 403、固定 commit 的 Harness README、安装版本与公共 registry 标签；不以 registry 最新 client 2.4.0 代替实际安装并测试的 2.2.0。

已修复新 renderer 与旧原生传输脱节：主页面开始加载时停止旧 pipe、撤销授权、释放待回复通道；领域提交、原任务、回执和草稿不受清理。新 renderer 默认关闭，重新启用生成新 endpoint。任务列表异常保留旧页及游标，成功重试清除错误；停止结果未核实时提供重试停止按钮。

`docs/audit/mcp-gates-crash-20261028-2/`：真实 Page.crash + Inspector.targetCrashed、Page.reload、新 endpoint/重新授权、原任务回执、精确正文及再次应用重启，15 + 6 项通过，两次正常关闭后只读物理库核验通过。另覆盖客户端暂停读取 stdout、提交已在物理库可见但原客户端未消费回执、断连重新授权后核对原请求，无重复 revision。只对已经观察到完成的真实保存作持久性断言，不把它当作每次输入的断电承诺。

首次 `mcp-gates-crash-20261028-1/` 漏订阅 Inspector 事件，驱动未确认实际已发生的崩溃，正常关闭也未完成，保留失败。随后连接同一调试目标收到 targetCrashed，Page.reload 恢复；重新核对应用 PID/EXE/StartTime/appId/存储后正常关闭，没有强退应用。它不是通过轮，也不解释原 T14 的关闭超时根因。

### 当时实现

- 343 个具体动作，14 项部分接入（4.08%），严格完成 0 项。12 工具：notes_list/read/open/create/patch/save/markdown_copy，scope_get，operations_get/list/retry/cancel。矩阵维护源为 scripts/mcp-capabilities.py；工具数、检查数不等于完整能力数。
- 迁移 0018 在原库持久准入固定操作；复用原笔记事务、回执、私有草稿 journal 和副本意图。没有第二数据库、bridge 写库或平行业务层。固定身份/原请求跨连接及重启保持，同 ID 异参拒绝，领域回执先于恢复重放，不确定补丁不重放。
- 可信 UI 显式选择稳定主体，每次授权新代次，支持项目/对象/动作收窄与独立草稿权限；断连和服务停止撤销许可。原结果及新目标披露前重查对象当前归属，分页先过滤可见对象再取页。
- 真实有损副本确认持久绑定原操作、目标、转换及原富文本摘要、范围、5 分钟期限与代次；仅可信 UI 继续原任务。重连/重启后旧批准不继承，格式变化、到期或撤销使批准失效。确认还核对原对象 ID，不能绑定到同标题/同正文的另一文档。
- 固定保存快照跨异步 ledger/journal 等待复核，原生提交前检查授权；撤销后自动 flush 不能代替重新授权。持久身份上限 4096，恢复输入 256 条/8 MiB UTF-8，SQL 原子准入，不通过淘汰原身份腾空间。终态清理恢复输入，unknown 保留，确认到期观察时清理；无自动身份压缩或扩容入口。
- 原生 pipe 持续收帧并异步回复；严格处理 notifications/cancelled。读取/排队可取消，系统提交后只报告真实结果或 unknown，不假回滚。状态查询不等待业务写入队列；取消、确认与撤销竞态有回归。应用 task 查询不依赖协议可选 tasks。

### 本轮桌面证据

最终通过轮：忽略目录 `docs/audit/mcp-durable-20261028-13/`；`-10/-12` 为最后目标身份/取消权限加固前的同口径通过轮。独立 appId、独立 Release EXE/存储、合成数据；写入和终止前核对 PID、EXE、StartTime、应用身份和实际数据库路径。各阶段结果如下，不能与旧轮次混加成最终结果：

| 阶段 | 检查通过 | 证据 |
|---|---:|---|
| features | 66 | SDK + 独立 minimal、两个真实宿主的业务、权限、冲突、确认续办及取消 |
| crash-ready | 13 | 待确认任务正常重启后保留；可信批准已落盘、领域提交前暂停 |
| crash-recover | 12 | 强制结束独立进程后需重新授权/批准，继续同一 operationId |
| reopen | 11 | 再次重启保持原回执及已恢复副本 |
| lifecycle | 12 | renderer 暂停、原生并发/超时、超大帧、失效 endpoint 与重复启停 |

共 114 项、0 失败；每阶段退出后的只读物理库核验均通过。8 份合成笔记；主笔记 revision 3、两个宿主笔记 revision 2、精确 CRLF/Unicode/组合字符/尾空格/未知围栏；旧富文本原字节与 revision 1 保留，4 份 Markdown 副本实际存在；终态 recovery 已清理，integrity_check=ok。

崩溃暂停通过仅对已核实合成数据库的特定 operationId 设置有限耗时触发器，在副本意图插入前阻塞；原应用 ledger 已 running，确认目标尚不存在。runner 重新核对身份后结束该独立实例。恢复阶段移除测试触发器，以新的可信授权/确认继续原任务；这证明指定崩溃窗口，不能替代真实断电或所有指令边界。

lifecycle 使用 CDP Debugger 暂停真实 renderer，不替换业务 handler；第 17 个原生请求立即被并发上限拒绝，前 16 个在 30 秒后均返回 Application response unknown。恢复 renderer 后新 ping 成功；超大帧只使 bridge 退出；停止后的 endpoint 连接失败，重新启用产生新 endpoint 且不恢复旧授权。EOF、重启与普通关闭均真实执行，不提供 forceQuit。renderer 暂停不等于真实 renderer 崩溃验收。

截图 pending-confirmation.png 用于核对实际待确认面板；CDP/测试 SQL 只控制合成夹具和观察 UI，不是正式应用/MCP 接口。未模拟鼠标或 SQL 业务通路作为产品能力。

### 真实宿主与版本

| 客户端 | 已测范围 | 明确未验 |
|---|---|---|
| 官方 SDK 1.32.2 + 独立 minimal | 外部 EXE→overlapped pipe→renderer→原 Repository；创建/局部编辑/原保存、双客户端冲突、取消通知、重新授权、重启及原回执 | 全域动作、长期多连接性能、安全与人工输入矩阵 |
| Codex CLI 0.165.0-alpha.1.2 | 子进程独立 CODEX_HOME，实际 app-server mcpServer/tool/call；创建/打开/patch/save/read、范围/任务列表、原结果重试、提交后取消不回滚、过期补丁冲突、待确认取消/重试与 UI 续办；各笔记真实重开核对 | 完整模型会话、宿主自动重连、未提交保存/丢回执/崩溃的完整宿主组合矩阵 |
| 指定 DeepSeek Harness | commit f3803c96974ad4a94195fb97e5c637e9c2a3afe3；发布 @deepseek-ai/dsh-mcp-client@0.2.2-alpha.2、官方 client 2.2.0、Node 24.14.0；真实 Cordis ToolRuntime + NativeToolExecutor 执行同上子集，探测/正式进程与旧 initialize 回退真实通过 | 完整 @deepseek-ai/dsh CLI/模型会话、自动重连及全宿主故障组合矩阵 |

未加载真实模型、用户配置、正文或密钥；不把无模型运行时调用称为完整 LLM 会话。Harness 将 MCP isError 结果包装为 tool error.message，验证客户端按原始 JSON 提取应用结果，保留原 host 输出，不改产品错误为成功。任一必需宿主未验或失败，驱动保存摘要后以失败退出，不把缺环境当全轮通过。生产端仍为受限手写协议，SDK 仅作验证，不是 SDK Server。协议固定 2025-06-18；本轮核对官方取消规范与 SDK v1 README，没有升级或宣称支持最新。

Codex 官方 MCP 页面及 .md 重试仍为 403；实际命令与字段由本机 CLI help 和 app-server 生成 schema 核对，不据记忆猜配置。Harness README、package/source、隔离安装锁文件和原始响应存于 `docs/audit/mcp-continuation-docs-20261028/`。Codex 的 resources/list/templates -32601 日志保留，产品只声明 tools。接入和复现见 [clients.md](clients.md)。

### 工程与故障回归

专项应用/迁移数据库测试 35 项通过：SQL.js 执行全部真实迁移后 export/reopen；身份/字节/条数预算、原保存提交后 ledger 丢回执、journal 原请求恢复、不可重放 patch、任务可见性及游标、对象移出项目、确认到期/撤销/格式变化/目标身份、批准与取消竞态、关闭保护、异步快照与授权变化；只读重新授权不能取消待确认任务。真实 CodeMirror、Markdown 保真、选区/撤销及 IME 忙碌保护沿用全工程回归；合成 composition 不替代真实输入法。

本轮首次 Full `checks-20261028-163406-cf773182/` 的前端 932、集成、两类 Worker 和构建通过，Rust 91 通过/1 失败：备份回归的全部业务断言完成后，SQLx pool 关闭后的临时目录清理遇 Windows OS 32 sharing violation。仅该测试清理沿用同文件已有的最多 40 次/50 ms、只限 OS 32/33 的重试，未放宽业务断言；专项复验通过（cargo-cleanup-recheck.log）。第一次修正后 Full `checks-20261028-163731-64f8e87f/` 的 10 项全部通过（前端 932、Rust 92）；最终取消权限收口后 Full `docs/audit/checks-20261028-164433-28b6caf4/` 的 **10 项全部通过**：前端 68 文件/933 测试，集成 128，Rust 92；类型、lint、能力矩阵、构建、两类生产 Worker 与 Release no-bundle 全部通过。桌面 `-13` 后只有测试驱动的必需宿主缺验失败出口和文档整理，不把旧轮次当新产品代码验证。中间通过的 `checks-20261028-153454-0893a934/` 早于最终授权/队列修复，不能代替最终证据。

保留本轮失败：`mcp-durable-20261028-1` 恢复主体选择器误选全局项目；`-2` 面板重挂后测试未勾可编辑；`-3` 宿主基础业务通过；`-4` 试图替换受保护 Tauri invoke 的测试 hook 无效，已移除；`-5/-7` 较早完整矩阵通过；`-6` 新测试类型错误阻止构建，修正字面量类型后通过；`-8` 业务检查通过后驱动保留句柄，记录身份后仅终止 Node 测试进程，runner 正常关闭合成应用；`-9` Harness 的真实 conflict 被测试解析器误当非结构错误，随后面板选择失败，原错误与正常清理均保留；`-11` 的 66 项业务通过后退出诊断捕获到 4 个 PipeWrap（通常仅 stdout/stderr 两个），正常关闭了合成应用，未算全轮通过。已修正宿主 UTF-8 流式解码、错误包装解析、失败后面板恢复及驱动退出诊断，并在宿主确认退出后销毁测试客户端拥有的 stdio 流（不结束其他进程），`-12` 无超时且五阶段完整退出。测试曾遗漏 projectId:null、稳定 grant 引用，修正夹具后通过，没有放宽产品契约。

上一轮 `mcp-phase1-20261028-1` 的同步 Windows File/try_clone 双向阻塞与 `-3/-4` 的 30 项通过证据继续保留，不重写为本轮数据。生产端保持 Tokio overlapped 实现。

### 剩余门槛和下一步

1. 完整 Codex/指定 Harness CLI 模型会话及自动重连、丢回执、未提交固定保存重试、原任务跨宿主重启组合仍待验。当前只装配了不加载模型/凭据的隔离宿主；未提供专用模型测试配置，不能挪用现用登录或真实密钥补做。
2. 真实 renderer 崩溃/关闭在途窗口、跨 Windows 用户 ACL/远程负例及恶意同用户环境未完成；现有暂停/超时、单测 closing 与 owner 正例只能证明各自边界。
3. 频繁查询、大文档/多连接长期运行、内存归因及确认/授权面板人工键盘/读屏可用性仍待测。预算与短矩阵通过不等于长期性能通过。4096 身份耗尽后的安全维护协议也未实现，暂按真实预算拒绝。
4. UI 其余工作台命令、内部 AI、旧 TipTap 编辑、文件/历史、导图、素材与 AI 域尚未全部迁入统一应用接口。阶段 2 的具体起点是补齐笔记/工作台动作与原格式契约、外部撤销边界、范围文件授权和历史恢复可信确认，须先处理上述阶段 1 门槛，不能先扩工具数量。

真实 IME、候选窗、系统拖放/剪贴板、读屏、物理 DPI、断电、安装升级仍按 STATUS/T14 独立待验；无可用隔离账户/VM 的安装项不在现用账户试验。原关闭超时根因和原生内存增长尚未归因，**仍暂不可发布**。

## Markdown + 独立导图业务闭环（2026-10-28）

本轮仅完成独立 Markdown/导图的核心业务工具，不扩展全 343 动作；21 个严格契约工具，矩阵 36 动作 partial、严格完成仍 0。**原 T14 发布阻断保留。**

- 应用层新增 `mindmapCommands.test.ts`：14 个组合用例，真实迁移后的 SQL ledger，合成导图领域端口；覆盖完整中文多层创建/范围核验、创建不切活动草稿、同操作原参幂等/异参拒绝、批次全预检/单撤销、并发冲突不重基线、原领域回执与重启原固定保存恢复、导图独立对象/动作/草稿权限、授权收窄、仅导图授权取消排队、检查点后撤销保存 guard、路径注入拒绝和可信导出续办。原生导图发布增加真实文件身份/内容篡改回读负例。
- 隔离真实桌面：`docs/audit/mcp-documents-20261028-183159/`，独立 appId/EXE/存储；每次写入和正常关闭前核对 PID、EXE、StartTime、appId、真实 SQLite 路径。SDK 外部进程经过 EXE bridge→named pipe→renderer→现有事务，共创建阶段 24、重开阶段 11 项通过；正常退出后两次物理库只读核验均通过。
- 实际创建《项目实施计划》CRLF/Unicode Markdown 和五个分支、每支两个子主题的 16 主题导图；结构编辑后 17 主题、right 布局，原 operationId 保存到 revision 2，UI 打开定位。核对全部分页、原领域 requestHash/receipt 与持久操作记录，重开仍存在。
- 两份源导出须可信面板批准，复用原生选择边界（此自动测试仅独立 appId 使用合成选择夹具，**不等同真人操作原生对话框验收**）；真实发布 `.md` / `.mosaicmap`，从磁盘完整回读、哈希/字节数与固定保存快照一致。现有不覆盖/目录钉定边界保留；不增加任意路径工具。
- 实际 `codex-cli 0.165.0-alpha.1.2` 独立无凭据配置经 `mcp add` 创建配置，app-server 返回全部新增工具 schema；证据 `documents-codex-discovery.json`。该过程**没有模型 turn，不证明模型理解和完成任务**，不将工具直调折算为模型会话。
- 首轮 `mcp-documents-20261028-183000`：24 项业务检查通过，物理校验器将 Windows 扩展路径与普通路径误判为不同；已改用实际文件身份等价校验。该轮 finally 恢复默认构建时还出现一次 notices 文件写入 UNKNOWN，原日志保留；不删除失败或补算重开通过。首轮物理核验修复后补查通过，正式结论使用完整重跑目录。

仍待验：用户提供合适的独立模型配置后的真实 Codex 完整模型会话；真人授权/原生文件对话框体验、真实 IME/读屏/物理 DPI；跨用户/远程与安装升级/断电等原门槛。UI/第二客户端并发、取消、授权及原保存恢复本轮有应用测试；新增导图的全部跨进程故障组合并未穷举。文件发布前重启丢失原生目标授权时保留 unknown，不自动重选目标；不能把领域保存恢复通过扩张为全部文件故障均已恢复。

复现命令见 DEVELOPMENT 和 clients。真实模型验收应由用户在专用 Codex 配置中提供可用模型认证，复制当前实例配置、可信授权，再提交 clients 内的双文档提示词；核对实际模型 turn、工具轨迹、软件 UI、原回执和重开持久性。不得读取现用密钥、用 mock 或 app-server 直调代替。

最终桌面复验使用 `docs/audit/mcp-documents-final-20261028-185003/`：创建阶段 26、正常重开阶段 13 项，合计 **39 项通过**，两次退出后物理核验通过，默认 Release 恢复成功。补充实际面板 TOML 由 Python tomllib 解析并逐值比较 Windows command/args、真实 MCP emoji 范围读取、软件中导图定位截图；Codex discovery 仍只记宿主发现，不记模型会话。应用层最终还覆盖仅导图许可下的 SQL 任务分页/游标隔离、未提交新建导图重启原任务续办，以及撤销后已提交丢回执的可信 UI 核实（零额外写入）。

最终 Full runner：`docs/audit/checks-20261028-185322-d4030f1e/`，**10/10 检查通过**：能力矩阵、类型、lint、前端 949、集成 128、生产构建、Markdown/导图 Worker、Rust 96、Release no-bundle。`git diff --check` 无空白错误。本轮保留全部未提交工作；未提交、未发布，也未改现用 Codex 配置。
