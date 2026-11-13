# MosaicMind 可执行开发计划：r0

[返回总览](DEVELOPMENT_PLAN.md)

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
### D02 历史隔离 SQL 启动失败调查（已取消）

2026-11-05 用户决定不再调查该历史失败，取消本专项及其后续依赖。历史根因未确认，取消不表示已修复或通过验收；既有记录见 [D02 验证](verification/d02-startup.md)。其他任务和发布验收要求继续适用。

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

**验收**：除用户取消的 D02 历史调查外，原 R0 阻断与新增 P0 风险均关闭才标 verified；D02 的取消不代表历史根因已确认。候选构建不等于发布，发布仍需单独用户指令。**回退**：保留不可发布状态。D11 未过，仅继续 R0 修复、必要设计和受控 T。
