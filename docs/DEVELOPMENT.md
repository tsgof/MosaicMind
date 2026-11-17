# 开发与定位

通常只需读 README 与 STATUS，再按[文档目录](README.md)及下表打开任务所需模块。不要全量读取源码、旧报告或生成目录。

| 任务 | 入口 |
|---|---|
| 全产品架构/模块重构规划 | [整体架构计划](ARCHITECTURE_PLAN.md)：当前代码证据、目标边界与分阶段切片；提案不代表已实现 |
| 按计划实施 | [开发计划](DEVELOPMENT_PLAN.md)的任务卡与检查组；[台账](development-tasks.json)维护依赖、状态、负责人和证据，按台账选择满足前置的未完成任务 |
| 统一应用接口/MCP 实验链路 | src/application/、src-tauri/src/external_connections.rs；架构/矩阵/宿主边界见 docs/mcp/；scripts/mcp-capabilities.py --check、mcp-desktop.mjs |
| 工作台/状态/关闭 | src/App.tsx、src/state/workspace.ts、src/lifecycle/closeWorkspace.ts；阶段观察 scripts/markdown-close-watch.mjs |
| 文件菜单/文档管理/可靠副本 | src/workbench/、src/domain/documentFiles.ts、src/services/legacyMarkdown.ts；迁移0016，桌面 scripts/workbench-desktop.mjs；见 verification/workbench-file-workflow.md |
| 正文协议/准备 | src/domain/noteContent.ts、src/services/prepareNote.ts |
| 会话/保存/仓储 | src/editor/documentSession.ts、saveCoordinator.ts、src/repositories/sqliteNoteRepository.ts |
| Markdown / Cherry 宿主 | src/editor/cherry/CherryMarkdownHost.tsx、cherryAdapter.ts；固定来源 vendor/cherry-editor（Apache-2.0），scripts/check-cherry-editor.mjs 验证源码与共享运行时；原 MarkdownSourceEditor.tsx 仅兼容导出 |
| 文档左侧快速导航/书签 | cherry/QuickNavigation.tsx、useQuickNavigation.ts、application/navigationHandler.ts、navigationTool.ts、repositories/navigationRepository.ts；原生 navigation_bookmarks.rs、navigation_backup.rs，迁移0022；[验证入口与边界](verification/quick-navigation.md) |
| Markdown 输入/撤销 | nativeMarkdownInput.ts、sourceHistory.ts、sourceChanges.ts、markdownCommands.ts；Cherry 列表续写与宿主命令共用同一历史 |
| 正文快照/回执/历史恢复 | src/domain/documentSnapshot.ts；documentSession.ts、saveCoordinator.ts、draftRecovery.ts 与 workspace.restoreHistory 共用；规则见 verification/cherry-document-subsystem.md |
| Markdown 即时编辑 | src/editor/markdownLive.ts、markdownPlainRuns.ts、cherry/CherryMarkdownHost.tsx；行为见[即时编辑](verification/markdown-live-editing.md)，关闭与性能见[合并记录](verification/markdown-performance.md#markdown-live-followup) |
| 预览/滚动/Worker | src/editor/MarkdownPreview.tsx、markdownDerived.ts、markdownScroll.ts；src/services/markdownPreviewClient.ts、markdownPreview.worker.ts、markdownTransport.ts、markdownPipeline.ts、markdownPreviewCache.ts；完整解析事件工具 micromarkEditMap.ts、micromarkChunked.ts、micromarkDataEvents.ts 及 tooling/markdownVisitor.ts（主包与 Worker 同时应用，生产 Worker 与原解析器对照） |
| Markdown 内存/解析归因 | scripts/markdown-attribution-probe.mjs、markdown-selection-probe.mjs、markdown-pipeline-profile.mjs、profile-markdown-costs.mjs、summarize-markdown-heap.py；自然取样与含 GC 的快照诊断分开，快照可达数据大小不是独占 retained size |
| Markdown 链接/双 isolate 续测 | tooling/lezerLinks.ts（依赖源码漂移直接失败）、scripts/profile-lezer-links.mjs（原解析器结构/位置/编辑对照）、markdown-isolate-probe.mjs、summarize-markdown-allocation.mjs、verify-markdown-telemetry.mjs；见[输入/解析记录](verification/markdown-performance.md#markdown-live-input-parser-continuation) |
| Markdown 长段及引用生命周期 | src/services/markdownEventBuffer.ts、tooling/markdownVisitor.ts；scripts/check-markdown-inline-equivalence.mjs 对照完整未修改 pipeline；trace-markdown-ownership.mjs 追踪快照强引用路径；见[长段记录](verification/markdown-performance.md#markdown-live-long-tail) |
| 旧富文本 | src/editor/EditorHost.tsx、RichTextEditor.tsx |
| Drawnix 图示白板 | src/whiteboard/；src-tauri/src/whiteboard*.rs；0021 迁移；独立 whiteboards_v1；[边界与隔离验证](verification/whiteboards.md) |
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

Markdown 工具栏/分栏浏览器检查：`node scripts/check-cherry-workbench.mjs`，需可解析的 Playwright；可设置 `MOSAICMIND_BROWSER_NODE_MODULES` 指向其 `node_modules`。脚本仅使用独立 Edge profile、内存仓储和合成文档，核实浏览器身份后清理进程；截图/原始日志写入忽略的 `docs/audit/`，不替代正式桌面/IME 验收。

可视表格聚焦入口：`node scripts/check-cherry-workbench.mjs --tables-only`；独立 Release/真实 SDK 用 `node scripts/check-markdown-tables-desktop.mjs <隔离身份manifest.json>`，必须先建立独立 appId/合成存储。原文局部补丁、未应用修改保护、工具和边界见[表格验收](verification/markdown-visual-tables.md)。

Word／网页富内容粘贴：`node scripts/check-cherry-workbench.mjs --rich-paste-only`，负例附加 `--rich-paste-negative-control` 后应失败。转换与原文计划为 `src/editor/richPasteConversion.ts` / `richPaste.ts`，UI/MCP 共用计划；范围、许可证及人工待验见[粘贴验收](verification/markdown-rich-paste.md)。

Cherry 自动目录：`node scripts/check-cherry-workbench.mjs --toc-only`；附加 `--toc-negative-control` 禁用真实渲染后必须失败。目录/标题查询与插入共用原文和安全预览，标记、MCP、源码/导出边界及待验见[自动目录验收](verification/markdown-auto-toc.md)。

右侧悬浮目录（用户截图入口）：`node scripts/check-cherry-workbench.mjs --outline-only`，无需 `[toc]`；附加 `--outline-negative-control` 压缩真实面板后必须失败。默认展开/右侧几何、折叠、双输入四模式、选区/真实滚动高亮与定位在此验证，不能用正文目录专项替代。

图片调整：`node scripts/check-cherry-workbench.mjs --images-only`；附加`--image-negative-control`移除真实尺寸样式后必须失败。原生资源选图/Release/SDK使用`node scripts/check-markdown-images-desktop.mjs <隔离身份manifest.json>`，同身份正常关闭重启后附加`restart`；身份限制同上。范围/原文语法/降级见[图片调整验收](verification/markdown-image-adjustment.md)。

文字/背景的原生回归入口：`node scripts/check-appearance-desktop.mjs <隔离运行身份清单> after`，重启检查用 `restart`。清单包含 out/appId/pid/executable/startedAt/port；只接受独立 `com.mosaicmind.releasesmoke.appearance` 身份，写入前核实进程及存储。需已运行的隔离 Release 和可用 Playwright；真实系统选图脚本只接受本轮合成图片，不能用于现用应用或真实库。验收细节见 [文字/图片背景修复](verification/cherry-document-subsystem.md#文字图片背景修复2026-11-11)。

自适应柔光玻璃：`node scripts/check-adaptive-glass.mjs`，负例附加 `--negative-control --quick` 必须退出 1；真实原图坐标/像素、异常与性能范围见[玻璃专项](verification/adaptive-glass.md)。隔离桌面与真实 SDK 用 `powershell -File scripts/run-glass-desktop.ps1`，每次新 appId/存储，结束正常关闭。

统一阅读增强共用上述入口：浏览器 `node scripts/check-cherry-workbench.mjs`（`--reading-plate-only` 聚焦底板/柔光/增强）；桌面 `node scripts/check-appearance-desktop.mjs <隔离身份清单> enhancement-final`，同身份正常关闭重启用 `enhancement-restart`。`check-reading-enhancement.mjs` 覆盖互斥、真实图片细节/字形内部像素、零强度与关闭对照、两条输入和四显示模式、滚动、主题/高对比及实例/选区/撤销；每次 final 原始像素保存在独立时间目录。

桌面先用同一身份 `after-final` 跑默认色/真实 Windows 背景选图，再用 `check-reading-enhancement-resources.mjs <清单>` 验证明确确认的正文插图像素，`check-reading-enhancement-mcp.mjs <清单>` 验证真实 SDK/stdio/named pipe 与 UI 同步。正常关闭使用 `close-appearance-desktop.mjs <清单>`；它会先核 PID/EXE/StartTime/appId/存储和合成正文落盘，不强制结束进程。旧 `plate/halo` 阶段仅作历史复现，不作为当前互斥规则的验收入口。当前迁移和误差口径见[阅读增强验收](verification/markdown-reading-enhancement.md)。

正常重启像素对照：运行 `node scripts/check-reading-enhancement-restart.mjs <清单> blur-before`，经上述关闭入口正常退出后启动同一 EXE，更新清单中的 PID/StartTime，再运行 `blur-after`；关闭模式按 `off-before` / `off-after` 同样执行。对照原文、全部模式参数、真实正文区域像素和不透明字形核心；不通过重新设置模式来冒充重启恢复。

## 提交前文件大小检查

复用 Git 原生 hook 和索引/blob 查询，用已有 Node.js 执行薄检查，无新增依赖。每个新克隆需启用一次：

```powershell
git config --local core.hooksPath .githooks
node scripts/check-file-size.mjs
```

macOS/Linux 还需确保 `.githooks/pre-commit` 可执行（`chmod +x .githooks/pre-commit`）；钩子目录的属性固定脚本为 LF。手动命令与提交前钩子共用 [check-file-size.mjs](../scripts/check-file-size.mjs)，检查新增、修改、复制和改名文件的**暂存版本**。普通文本超过 20,000 字节（约 5,000 token）即拒绝提交，并列出路径、大小及拆分提示；已有超限手写文件不自动豁免，本次整理只盘点、不批量拆分。

跳过 Git 判定的二进制、符号链接/子模块、lockfile、`vendor/`、依赖/构建/生成目录、第三方许可证聚合文件、由能力脚本逐字节校验的 `docs/mcp/capabilities.csv`、Vitest 自动生成的 `__snapshots__/*.test.ts(x).snap`，以及脚本中逐项列明的冻结验收结果 JSON；手写文档、源码和测试继续检查。删除文件不参与；未暂存修改不改变检查结果。豁免只在脚本维护，新增时须能证明是第三方或生成产物。

钩子变更后运行 `node --test scripts/verify-file-size-hook.mjs`：用 `docs/audit/file-size-hook-*` 下独立 Git 仓库验证真实提交，覆盖边界、拆分、暂存/工作区差异、旧大文件、改名、删除和豁免，不改本项目索引或提交记录。

## 按任务读取与维护

- 功能规则/证据：[验收索引](verification/README.md)；桌面脚本、故障注入、迁移专项和性能口径：[回归手册](verification/regression.md)。无需每次全读。
- MCP 接入：[clients](mcp/clients.md)；协议/授权/生命周期：[architecture](mcp/architecture.md)；最新验证：[verification](mcp/verification.md)。能力矩阵先用 `python scripts/mcp-capabilities.py --check`，按动作筛选 CSV，不整份读入上下文。
- 保存、数据或权限改动再读 [CONTRACTS](CONTRACTS.md)，产品规划查 [PRODUCT](PRODUCT.md)。文档分工、合并及证据维护统一按[目录维护规则](README.md#维护规则)，不在本页重复定义。

## Drawnix 白板开发入口

宿主模块 `src/whiteboard/`，窄原生模块 `src-tauri/src/whiteboard*.rs`，迁移 `0021_whiteboards.sql`。组件固定在 `vendor/drawnix`；`scripts/adapt-drawnix.mjs` 校验 npm SHA512 后重放最小适配，禁止安装 latest 或混用 develop。依赖许可由 `scripts/editor-license-notices.mjs` 生成。验证：`npx vitest run src/whiteboard/whiteboard.test.ts`、`node scripts/check-whiteboard-browser.mjs`（另跑 `--negative-control` 必须失败）、隔离桌面 `scripts/check-whiteboard-desktop.mjs`。桌面脚本先读 docs/audit 下独立配置并验证进程身份；不使用默认应用/真实库。详见 [白板专项](verification/whiteboards.md)。
