# 开发与定位

通常只需读 README 与 STATUS，再按任务打开下表模块。不要全量读取源码、旧报告或生成目录。

| 任务 | 入口 |
|---|---|
| 统一应用接口/MCP 实验链路 | src/application/、src-tauri/src/external_connections.rs；架构/矩阵/宿主边界见 docs/mcp/；scripts/mcp-capabilities.py --check、mcp-desktop.mjs |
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
| 恢复/历史/备份 | src/services/draftRecovery.ts、noteHistory.ts、documentBackup.ts；对应 domain、面板、Rust 模块及测试；导图 v3 扩展 document_backup_mindmap.rs，AI/MCP 适配器 documentBackupTools.ts；约束见 verification/mindmap-backup-v3.md |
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

仅 `npm run dev` 会显示桌面提示，不建立浏览器分叉数据库。统一检查默认运行能力矩阵、typecheck、lint、test、test:integration、build 及两个生产 Worker，共八项；`-Full` 再运行 Rust lib 测试和 Tauri Release（不打包），共十项，结果按新时间目录写入 docs/audit/checks-*。原始命令保留在 runner 内，可单独运行相关检查。


## 按任务读取与维护

- 功能规则/证据：[验收索引](verification/README.md)；桌面脚本、故障注入、迁移专项和性能口径：[回归手册](verification/regression.md)。无需每次全读。
- MCP 接入：[clients](mcp/clients.md)；协议/授权/生命周期：[architecture](mcp/architecture.md)；最新验证：[verification](mcp/verification.md)。能力矩阵先用 `python scripts/mcp-capabilities.py --check`，按动作筛选 CSV，不整份读入上下文。
- 保存、数据或权限改动再读 CONTRACTS；产品规划查 PRODUCT。源码/测试决定事实，报告数字只对应其指定轮次。
- 一项事实只在一个主文档维护：STATUS 当前结论、DEVELOPMENT 定位、CONTRACTS 不变量、PRODUCT 方向、专项报告行为与证据。其他位置链接引用；不再追加重复阶段报告或长实施 prompt。
- 所有已有迁移 0001–0020 保留，后续追加并注册。原始日志、截图、合成库、源码快照写入忽略的 docs/audit；只提交必要复现材料和精简结果。历史恢复入口见验收索引，不扫描归档。
