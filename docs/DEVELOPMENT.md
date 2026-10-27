# 开发与定位

通常只需读 README 与 STATUS，再按任务打开下表模块。不要全量读取源码、旧报告或生成目录。

| 任务 | 入口 |
|---|---|
| 工作台/状态/关闭 | src/App.tsx、src/state/workspace.ts、src/lifecycle/closeWorkspace.ts；阶段观察 scripts/markdown-close-watch.mjs |
| 文件菜单/文档管理/可靠副本 | src/workbench/、src/domain/documentFiles.ts、src/services/legacyMarkdown.ts；迁移0016，桌面 scripts/workbench-desktop.mjs；见 verification/workbench-file-workflow.md |
| 正文协议/准备 | src/domain/noteContent.ts、src/services/prepareNote.ts |
| 会话/保存/仓储 | src/editor/documentSession.ts、saveCoordinator.ts、src/repositories/sqliteNoteRepository.ts |
| Markdown 输入/撤销 | src/editor/MarkdownSourceEditor.tsx、nativeMarkdownInput.ts、sourceHistory.ts、sourceChanges.ts、markdownCommands.ts |
| Markdown 即时编辑 | src/editor/markdownLive.ts、markdownPlainRuns.ts、MarkdownSourceEditor.tsx；行为见 verification/markdown-live-editing.md，关闭与性能续测见 verification/markdown-live-followup.md |
| 预览/滚动/Worker | src/editor/MarkdownPreview.tsx、markdownDerived.ts、markdownScroll.ts；src/services/markdownPreviewClient.ts、markdownPreview.worker.ts、markdownTransport.ts、markdownPipeline.ts、markdownPreviewCache.ts；完整解析事件工具 micromarkEditMap.ts、micromarkChunked.ts、micromarkDataEvents.ts 及 tooling/markdownVisitor.ts（主包与 Worker 同时应用，生产 Worker 与原解析器对照） |
| Markdown 内存/解析归因 | scripts/markdown-attribution-probe.mjs、markdown-selection-probe.mjs、markdown-pipeline-profile.mjs、profile-markdown-costs.mjs、summarize-markdown-heap.py；自然取样与含 GC 的快照诊断分开，快照可达数据大小不是独占 retained size |
| Markdown 链接/双 isolate 续测 | tooling/lezerLinks.ts（依赖源码漂移直接失败）、scripts/profile-lezer-links.mjs（原解析器结构/位置/编辑对照）、markdown-isolate-probe.mjs、summarize-markdown-allocation.mjs、verify-markdown-telemetry.mjs；见 verification/markdown-live-input-parser-continuation.md |
| Markdown 长段及引用生命周期 | src/services/markdownEventBuffer.ts、tooling/markdownVisitor.ts；scripts/check-markdown-inline-equivalence.mjs 对照完整未修改 pipeline；trace-markdown-ownership.mjs 追踪快照强引用路径；见 verification/markdown-live-long-tail.md |
| 旧富文本 | src/editor/EditorHost.tsx、RichTextEditor.tsx |
| 独立思维导图 | src/mindmap/（domain.ts、workspace.ts、Canvas/Outline/Inspector/TopicNode、layout 及 Worker、repository.ts）、src-tauri/src/mindmap.rs、mindmap_io.rs；迁移 0017；桌面验证 scripts/run-mindmap-validation.ps1 + mindmap-desktop.mjs、check-mindmap-database.py、check-mindmap-worker.mjs |
| 导图关系交互与走线 | src/mindmap/relationships.ts、RelationEdge.tsx、RelationshipEditor.tsx、RelationsPanel.tsx、workspace.ts、Canvas.tsx、export.ts；规则见 verification/mindmap.md |
| 导图样式继承/主题/格式刷 | src/mindmap/styles.ts、domain.ts、Inspector.tsx、measure.ts、export.ts；验证见 verification/mindmap.md |
| 导图导出范围/预览/PDF | src/mindmap/exportPlan.ts、export.ts、ExportPreview.tsx、Workbench.tsx；src-tauri/src/mindmap_io.rs；真实生成回读 scripts/check-mindmap-export.mjs；规则见 verification/mindmap.md |
| 导图桌面性能/可访问性 | scripts/mindmap-fixtures.mjs、mindmap-desktop-suite.mjs、summarize-mindmap-desktop.mjs；Canvas/Outline/Workbench、relationViewport.ts、workspace.ts；口径与待验见 verification/mindmap-desktop-performance-accessibility.md |
| 导图剪贴板 | src/mindmap/clipboard.ts、outlineText.ts、desktopClipboard.ts、Workbench.tsx；src-tauri/src/mindmap_clipboard.rs；规则与边界见 verification/mindmap.md |
| 导入/资源/导出 | src/services/markdownImport.ts、documentResources.ts、documentExport.ts；src-tauri/src/document_files.rs、resource_files.rs、document_export.rs |
| 恢复/历史/备份 | src/services/draftRecovery.ts、noteHistory.ts、documentBackup.ts；对应 domain、面板、Rust 模块及测试 |
| 多视图 | src/views/、src/repositories/explorerRepository.ts、src/state/viewWorkspace.ts |
| AI | src/ai/、src/AnalysisReviewPanel.tsx、src/repositories/aiRepository.ts |
| 原生注册/数据库 | src-tauri/src/lib.rs、src-tauri/migrations/ |
| 构建/CSP | vite.config.ts、tooling/、src-tauri/tauri.conf.json |

## 启动与检查

需要 Node.js 22、Rust 1.90+、Windows C++ 工具与 WebView2。`npm ci` 同时安装 tooling/lint 的锁定依赖；根 TypeScript 7 与 ESLint 兼容工具链独立。

```powershell
npm ci
npm run tauri -- dev
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/run-checks.ps1 -Full
```

仅 `npm run dev` 会显示桌面提示，不建立浏览器分叉数据库。统一检查默认运行 typecheck、lint、test、test:integration、build、Worker 六项；`-Full` 再运行 Rust lib 测试和 Tauri Release（不打包），结果按新时间目录写入 docs/audit/checks-*。原始命令保留在 runner 内，可单独运行相关检查。

## 桌面与原生回归

运行前读 CONTRACTS 的测试边界。每次使用新的 Attempt/Phase，脚本拒绝覆盖证据；串行执行，性能测试期间不要运行构建或其他重任务。

独立导图七类合成图矩阵使用下列命令；`suite` 含 12 次自然开关图取样，最后收集强制 GC 诊断，该进程不再做交互验收。`profile`/`trace-suite` 是单独诊断轮，`export-only` 在新进程补验原生文件发布，均不能代替完整矩阵。需要复测旧隔离二进制时显式 `-ReuseFrom <已有 Attempt>`，runner 校验 appId、存储及 EXE 哈希，驱动只重置该隔离库的合成夹具。新隔离构建关闭后才恢复默认构建；复用二进制不改默认构建，不启动现用应用。

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/run-mindmap-validation.ps1 -Attempt mindmap-desktop-unique -CdpPort 19846 -SoakMinutes 0 -Driver scripts/mindmap-desktop-suite.mjs -Phases suite
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/run-mindmap-validation.ps1 -Attempt mindmap-export-unique -ReuseFrom mindmap-desktop-unique -CdpPort 19846 -SoakMinutes 0 -Driver scripts/mindmap-desktop-suite.mjs -Phases export-only
node scripts/summarize-mindmap-desktop.mjs docs/audit/<before> docs/audit/<after> docs/audit/<comparison>
```

比较器拒绝不同夹具哈希；自然 JS 堆、各 PID 私有内存/工作集、总私有内存与 GC 后诊断分别报告。窗口尺寸/设备比例 emulation、CDP insertText/指针/按键均不能代替真实 DPI、IME、人工键盘及读屏验收。正式 30 分钟长稳继续使用原驱动的 `soak` 阶段，不能用 12 次循环替代。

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
