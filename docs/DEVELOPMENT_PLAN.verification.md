# MosaicMind 可执行开发计划：verification

[返回总览](DEVELOPMENT_PLAN.md)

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

本计划与台账持续维护已完成、进行中、取消及待实施任务。文档整理不改变任务状态、依赖、阶段门槛或验收结果；历史评审不作为当前候选的测试结果。
