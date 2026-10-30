# 开发与定位

通常只需读 README 与 STATUS，再按[文档目录](README.md)及下表打开任务所需模块。不要全量读取源码、旧报告或生成目录。

| 任务 | 入口 |
|---|---|
| 全产品架构/模块重构规划 | [整体架构计划](ARCHITECTURE_PLAN.md)：当前代码证据、目标边界与分阶段切片；提案不代表已实现 |
| 按计划实施 | [开发计划](DEVELOPMENT_PLAN.md)的任务卡与检查组；[台账](development-tasks.json)维护依赖、状态、负责人和证据，从 D00 开始 |
| 统一应用接口/MCP 实验链路 | src/application/、src-tauri/src/external_connections.rs；架构/矩阵/宿主边界见 docs/mcp/；scripts/mcp-capabilities.py --check、mcp-desktop.mjs |
| 工作台/状态/关闭 | src/App.tsx、src/state/workspace.ts、src/lifecycle/closeWorkspace.ts；阶段观察 scripts/markdown-close-watch.mjs |
| 文件菜单/文档管理/可靠副本 | src/workbench/、src/domain/documentFiles.ts、src/services/legacyMarkdown.ts；迁移0016，桌面 scripts/workbench-desktop.mjs；见 verification/workbench-file-workflow.md |
| 正文协议/准备 | src/domain/noteContent.ts、src/services/prepareNote.ts |
| 会话/保存/仓储 | src/editor/documentSession.ts、saveCoordinator.ts、src/repositories/sqliteNoteRepository.ts |
| Markdown 输入/撤销 | src/editor/MarkdownSourceEditor.tsx、nativeMarkdownInput.ts、sourceHistory.ts、sourceChanges.ts、markdownCommands.ts |
| Markdown 即时编辑 | src/editor/markdownLive.ts、markdownPlainRuns.ts、MarkdownSourceEditor.tsx；行为见[即时编辑](verification/markdown-live-editing.md)，关闭与性能见[合并记录](verification/markdown-performance.md#markdown-live-followup) |
| 预览/滚动/Worker | src/editor/MarkdownPreview.tsx、markdownDerived.ts、markdownScroll.ts；src/services/markdownPreviewClient.ts、markdownPreview.worker.ts、markdownTransport.ts、markdownPipeline.ts、markdownPreviewCache.ts；完整解析事件工具 micromarkEditMap.ts、micromarkChunked.ts、micromarkDataEvents.ts 及 tooling/markdownVisitor.ts（主包与 Worker 同时应用，生产 Worker 与原解析器对照） |
| Markdown 内存/解析归因 | scripts/markdown-attribution-probe.mjs、markdown-selection-probe.mjs、markdown-pipeline-profile.mjs、profile-markdown-costs.mjs、summarize-markdown-heap.py；自然取样与含 GC 的快照诊断分开，快照可达数据大小不是独占 retained size |
| Markdown 链接/双 isolate 续测 | tooling/lezerLinks.ts（依赖源码漂移直接失败）、scripts/profile-lezer-links.mjs（原解析器结构/位置/编辑对照）、markdown-isolate-probe.mjs、summarize-markdown-allocation.mjs、verify-markdown-telemetry.mjs；见[输入/解析记录](verification/markdown-performance.md#markdown-live-input-parser-continuation) |
| Markdown 长段及引用生命周期 | src/services/markdownEventBuffer.ts、tooling/markdownVisitor.ts；scripts/check-markdown-inline-equivalence.mjs 对照完整未修改 pipeline；trace-markdown-ownership.mjs 追踪快照强引用路径；见[长段记录](verification/markdown-performance.md#markdown-live-long-tail) |
| 旧富文本 | src/editor/EditorHost.tsx、RichTextEditor.tsx |
| 独立思维导图 | src/mindmap/（domain.ts、workspace.ts、Canvas/Outline/Inspector/TopicNode、layout 及 Worker、repository.ts）、src-tauri/src/mindmap.rs、mindmap_io.rs；迁移 0017；桌面验证 scripts/run-mindmap-validation.ps1 + mindmap-desktop.mjs、check-mindmap-database.py、check-mindmap-worker.mjs |
| 导图关系交互与走线 | src/mindmap/relationships.ts、RelationEdge.tsx、RelationshipEditor.tsx、RelationsPanel.tsx、workspace.ts、Canvas.tsx、export.ts；规则见 verification/mindmap.md |
| 导图样式继承/主题/格式刷 | src/mindmap/styles.ts、domain.ts、Inspector.tsx、measure.ts、export.ts；验证见 verification/mindmap.md |
| 导图导出范围/预览/PDF | src/mindmap/exportPlan.ts、export.ts、ExportPreview.tsx、Workbench.tsx；src-tauri/src/mindmap_io.rs；真实生成回读 scripts/check-mindmap-export.mjs；规则见 verification/mindmap.md |
| 导图桌面性能/可访问性 | scripts/mindmap-fixtures.mjs、mindmap-desktop-suite.mjs、summarize-mindmap-desktop.mjs；Canvas/Outline/Workbench、relationViewport.ts、workspace.ts；口径与待验见[性能与可访问性记录](verification/mindmap-performance.md#mindmap-desktop-performance-accessibility) |
| 导图剪贴板 | src/mindmap/clipboard.ts、outlineText.ts、desktopClipboard.ts、Workbench.tsx；src-tauri/src/mindmap_clipboard.rs；规则与边界见 verification/mindmap.md |
| 导入/资源/导出 | src/services/markdownImport.ts、documentResources.ts、documentExport.ts；src-tauri/src/document_files.rs、resource_files.rs、document_export.rs |
| 恢复/历史/备份 | src/services/draftRecovery.ts、noteHistory.ts、documentBackup.ts；对应 domain、面板、Rust 模块及测试；导图 v3 扩展 document_backup_mindmap.rs，AI/MCP 适配器 documentBackupTools.ts；约束见 verification/mindmap-backup-v3.md |
| 多视图 | src/views/、src/repositories/explorerRepository.ts、src/state/viewWorkspace.ts |
| AI | src/ai/、src/AnalysisReviewPanel.tsx、src/repositories/aiRepository.ts |
| 官方 AI/传输与扩展设计 | [ADR](AI_PLUGIN_ARCHITECTURE.md) → [R1-A](ai/R1A_SPEC.md)、[持久化](ai/PERSISTENCE_DESIGN.md)；R2/R3 独立 RFC，均不代表已实现 |
| 原生注册/数据库 | src-tauri/src/lib.rs、src-tauri/migrations/ |
| 构建/CSP | vite.config.ts、tooling/、src-tauri/tauri.conf.json |

## 启动与检查

需要 Node.js 22、Rust 1.90+、Windows C++ 工具与 WebView2。`npm ci` 同时安装 tooling/lint 的锁定依赖；根 TypeScript 7 与 ESLint 兼容工具链独立。

```powershell
npm ci
npm run tauri -- dev
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/run-checks.ps1 -Full
```

仅 `npm run dev` 会显示桌面提示，不建立浏览器分叉数据库。统一检查默认运行写作包设计契约、能力矩阵、typecheck、lint、test、test:integration、build 及两个生产 Worker，共九项；`-Full` 再运行 Rust lib 测试和 Tauri Release（不打包），共十一项，结果按新时间目录写入 docs/audit/checks-*。原始命令保留在 runner 内，可单独运行相关检查。设计契约可单跑 `node scripts/check-writing-actions.mjs`；v1 schema 黄金测试随前端测试执行，不能以更新基线容纳 v2 变化。

## 按任务读取与维护

- 功能规则/证据：[验收索引](verification/README.md)；桌面脚本、故障注入、迁移专项和性能口径：[回归手册](verification/regression.md)。无需每次全读。
- MCP 接入：[clients](mcp/clients.md)；协议/授权/生命周期：[architecture](mcp/architecture.md)；最新验证：[verification](mcp/verification.md)。能力矩阵先用 `python scripts/mcp-capabilities.py --check`，按动作筛选 CSV，不整份读入上下文。
- 保存、数据或权限改动再读 [CONTRACTS](CONTRACTS.md)，产品规划查 [PRODUCT](PRODUCT.md)。文档分工、合并及证据维护统一按[目录维护规则](README.md#维护规则)，不在本页重复定义。
