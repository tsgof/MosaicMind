# 桌面与原生回归

按需查阅；开发入口见 [DEVELOPMENT](../DEVELOPMENT.md)，运行前读 [CONTRACTS](../CONTRACTS.md)。

阶段 1 补验驱动为 `scripts/mcp-gates.mjs`，复用同一隔离 runner 与应用命令；`scripts/check-mcp-gates.py` 在退出后只读核对物理库。`renderer-crash` 使用 Inspector 崩溃事件 + Page.crash/Page.reload，不能用 Debugger.pause 充当崩溃。`resources` 须显式指定时长，性能与构建串行；`close-before/during/after` 只发正常 WM_CLOSE，身份不符、20 秒预算超限或保护阻止关闭都失败，绝不强退。`budget` 填满指定合成库的 4096 活动任务预算，必须最后执行；先经正式接口维护合格终态，再注入未决合成夹具，不删除或重置身份。结果及未验边界见 MCP verification。

运行前读 CONTRACTS 的测试边界。每次使用新的 Attempt/Phase，脚本拒绝覆盖证据；串行执行，性能测试期间不要运行构建或其他重任务。

独立导图七类合成图矩阵使用下列命令；`suite` 含 12 次自然开关图取样，最后收集强制 GC 诊断，该进程不再做交互验收。`profile`/`trace-suite` 是单独诊断轮，`export-only` 在新进程补验原生文件发布，均不能代替完整矩阵。需要复测旧隔离二进制时显式 `-ReuseFrom <已有 Attempt>`，runner 校验 appId、存储及 EXE 哈希，驱动只重置该隔离库的合成夹具。新隔离构建关闭后才恢复默认构建；复用二进制不改默认构建，不启动现用应用。

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/run-mindmap-validation.ps1 -Attempt mindmap-desktop-unique -CdpPort 19846 -SoakMinutes 0 -Driver scripts/mindmap-desktop-suite.mjs -Phases suite
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/run-mindmap-validation.ps1 -Attempt mindmap-export-unique -ReuseFrom mindmap-desktop-unique -CdpPort 19846 -SoakMinutes 0 -Driver scripts/mindmap-desktop-suite.mjs -Phases export-only
node scripts/summarize-mindmap-desktop.mjs docs/audit/<before> docs/audit/<after> docs/audit/<comparison>
```

比较器拒绝不同夹具哈希；自然 JS 堆、各 PID 私有内存/工作集、总私有内存与 GC 后诊断分别报告。窗口尺寸/设备比例 emulation、CDP insertText/指针/按键均不能代替真实 DPI、IME、人工键盘及读屏验收。原驱动 `soak` 保留；同一七类夹具的新续测用 suite 驱动的 `natural-soak`，不能用 12 次循环替代 30 分钟。

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/run-mindmap-validation.ps1 -Attempt mindmap-natural-unique -ReuseFrom <最终suite轮次> -CdpPort 19846 -SoakMinutes 30 -Driver scripts/mindmap-desktop-suite.mjs -Phases natural-soak
node scripts/summarize-mindmap-memory.mjs docs/audit/mindmap-natural-unique
```

`natural-soak` 每轮开 4800 节点图、确认合成文字、保存、撤销重做再关图；自然采集各 PID 私有内存/工作集、JS、DOM、Worker/URL，无强制 GC。末尾保留未确认文字，经正常 HWND 关闭后只读核对保存结果。关闭观察器记录阶段，30 秒外部等待不放宽 20 秒产品预算。`heap-diagnostic` 用独立进程预热历史、12 次开关，再做终点 snapshot；不能代替自然取样。`summarize-markdown-heap.py` 和 `trace-markdown-ownership.mjs` 也识别导图会话/历史/测量缓存；可达大小和最短路径不是独占 retained size。最新结果见[性能续测](mindmap-performance.md#mindmap-desktop-performance-continuation)。

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/run-markdown-t14-desktop.ps1 -Attempt 1 -SkipPerformance
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/run-markdown-t14-native.ps1 -Attempt native-desktop-1
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/run-markdown-t14-reader.ps1 -Attempt external-reader-1
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/run-markdown-t14-performance.ps1 -Phase candidate-performance-1 -CdpPort 19818 -SoakMinutes 0
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/run-markdown-t14-performance.ps1 -Phase candidate-soak-1 -CdpPort 19823 -SoakMinutes 1 -QuickSetup
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/run-markdown-t14-performance.ps1 -Phase candidate-attribution-1 -CdpPort 19824 -QuickSetup -Attribution
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/run-markdown-t14-performance.ps1 -Phase candidate-selection-1 -CdpPort 19825 -QuickSetup -Selection
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/run-markdown-t14-performance.ps1 -Phase candidate-telemetry-1 -CdpPort 19826 -TelemetryCheck -SoakMinutes 1
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/run-markdown-t14-performance.ps1 -Phase candidate-isolates-1 -CdpPort 19827 -QuickSetup -Isolate
node --experimental-strip-types scripts/markdown-pipeline-profile.mjs docs/audit/candidate-pipeline-1 --extended
```

`-Attribution` 在独立新库中按固定文档/模式/历史状态先做自然取样，再做含 GC 的快照、完整消费者及失败重试诊断，并执行受控关闭保护故障；不修改产品超时。`-Selection` 计时从 renderer dispatch 到第二 rAF，不是 beforeinput 或真实键盘延迟。T11 最后一阶段使用原有隔离原生事务 hold，与普通 HWND 关闭交叠，保持原 20 秒关闭期限。性能、内存采样、长稳和构建串行执行；正式长稳使用 `-SoakMinutes 30 -QuickSetup`，不能用上述 1 分钟示例代替。

`-TelemetryCheck` 只用于普通/即时/短稳/关闭分段自检，不能代替完整 24 组性能。`-Isolate` 先完成关闭故障及选区诊断，再固定文档、选区、滚动、历史状态，分别记录主 renderer/Worker 的自然堆与容量，最后单列 allocation 和 GC/heap snapshot；不把 GC 后数值当作自然结果。普通、soak、live、diagnostics 分段保存；驱动观测与关闭前只读观测使用不同文件名，验证用 `node scripts/verify-markdown-telemetry.mjs <本轮证据目录>`。子进程采样竞态保留不可用行，不能算作 0 或完整进程总量。

`-Isolate` 的自然阶段结束后，另存 0/1/3/6 对插入/删除后的主线程快照；正文、选区和滚动恢复相同，正常历史继续增长。快照会 GC，这些结果只属于诊断。即时/选区探针结束必须释放测试全局 EditorView 引用；数组事件与分段游标在同一 renderer 任务采集，避免两次 CDP 调用间漏掉 Worker 回应。引用路径与可达大小不能当作独占 retained size。

原生资源选择和外部阅读器需要先由 desktop 生成 editing-release-1 中的资源夹具与 standalone-exports 文档包。人工窗口和补验步骤见 verification/manual-acceptance.md；旧夹具已归档，先重跑对应生成脚本。恢复/历史/备份专项为 run-markdown-t10-recovery、t11-history、t12-regression、t12-ui.ps1。T5–T9 smoke 是当前回归依赖，不应按编号过旧删除。

迁移专项 run-markdown-t8/t10/t11/t12-upgrade.ps1 现在必须显式传入 `-SourceEvidenceFile <process-evidence.json绝对路径>`，分别要求已正常关闭的真实隔离 v11/v12/v13/v14 合成库及身份记录，目标版本按当前 migrations 最大版本检查。记录可从归档选择提取，但记录指向的旧合成库/资源也必须仍然存在；新机器需用对应历史版本在隔离环境生成，不能用当前版本建库再改迁移号。这些脚本的快照/迁移/逐行比较逻辑保留，不替代 NSIS 安装升级验收。本次只做语法/依赖验证，未重新执行这些桌面专项。

NSIS 构建用 run-markdown-t14-package.ps1，新 CandidateTag/ResultName/LogName 不得重用。脚本先归档现存程序和安装包，再构建；构建不代表安装、升级或卸载通过。

图内搜索专项：`powershell -NoProfile -ExecutionPolicy Bypass -File scripts/run-mindmap-validation.ps1 -Attempt <全新名称> -Driver scripts/mindmap-desktop-suite.mjs -Phases search -SoakMinutes 0`。默认创建独立 appId；身份与存储核验先于夹具写入，关闭也重新核对 PID/EXE/StartTime。七类图的输入至结果、结果至匹配布局延迟与长任务分别登记；不要与工程构建并跑后把单次数据称为稳定 p95，慢样本保留。规则、AI 工具及人工待验见 verification/mindmap-search.md。

独立导图历史：`src/mindmap/versionHistory.ts`、`VersionHistoryPanel.tsx`、`versionHistoryTools.ts`、`repository.ts` 与 `src-tauri/src/mindmap.rs`。专项桌面用新 Attempt，`-Driver scripts/mindmap-desktop-suite.mjs -Phases @('history','history-crash-ready','history-crash-recover','history-reopen')`；只有 crash-ready 阶段在身份复核后故意结束合成进程，其余正常关闭。数据/状态规则见 [mindmap-history](mindmap-history.md)。

MCP 专项使用 `npm ci --prefix tooling/mcp --ignore-scripts` 安装锁定验证 SDK，然后按 [接入与复现](../mcp/clients.md) 运行独立 appId 桌面驱动；产品不依赖 Node。当前统一检查项及 Full 范围以[开发指南](../DEVELOPMENT.md#启动与检查)和 `scripts/run-checks.ps1` 为准，历史报告按当轮项数解释。阶段 1 尚未全部验收，不代表全部宿主或全部功能可操作。持久操作实现/容量与无损终态维护见 application/operationRepository.ts、迁移 0018–0020 与 mcp/architecture.md 的可靠性细则；只追加迁移，现行版本见 [STATUS](../STATUS.md)。桌面专项的 features、crash-ready、crash-recover、reopen、lifecycle 必须按顺序，构建串行；真实宿主独立验证环境及证据边界见 MCP 报告。

Markdown + 独立导图 MCP 闭环回归：`src/application/mindmapCommands.test.ts`（同库持久 ledger、严格契约、原任务恢复/取消/授权与批量撤销）；`scripts/mcp-documents.mjs`（SDK 外部进程、真实 Codex discovery、原生源文件）；`scripts/check-mcp-documents.py`（隔离正常退出后物理回读）。隔离运行：

```powershell
& scripts/run-mindmap-validation.ps1 -Attempt ('mcp-documents-' + (Get-Date -Format yyyyMMdd-HHmmss)) -CdpPort 19872 -SoakMinutes 0 -Driver scripts/mcp-documents.mjs -Phases @('documents-create','documents-reopen')
```

PowerShell 直接调用脚本时传 `-Phases @('documents-create','documents-reopen')`；`-File` 的数组参数解析取决于宿主，推荐直接调用。全部原始输出在 docs/audit；模型会话不计入 app-server discovery/工具直调验收。

2026-10-29 可靠性回归复用 mcp-documents 两阶段驱动，增加 SDK 缺省 arguments、完整帧预算/最大转义主题/130 主题分页、摘要/指定主题、列表版本、容量维护、UI 一致性与主体信息；check-mcp-documents 在正常退出后核对永久层计数和完整原回执。针对故障的应用测试为 mcpReliability、operationRecovery、mindmapCommands，Rust 为 external_connections 和 mindmap::read_page/list_page。若默认 TEMP 拒绝夹具创建，可仅对本轮检查子进程将 TEMP/TMP 指向新建的 docs/audit 独立目录；不修改测试断言或系统永久设置。
