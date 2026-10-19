# 开发与定位

通常只需读 README 与 STATUS，再按任务打开下表模块。不要全量读取源码、旧报告或生成目录。

| 任务 | 入口 |
|---|---|
| 工作台/状态/关闭 | src/App.tsx、src/state/workspace.ts、src/lifecycle/closeWorkspace.ts |
| 正文协议/准备 | src/domain/noteContent.ts、src/services/prepareNote.ts |
| 会话/保存/仓储 | src/editor/documentSession.ts、saveCoordinator.ts、src/repositories/sqliteNoteRepository.ts |
| Markdown 输入/撤销 | src/editor/MarkdownSourceEditor.tsx、nativeMarkdownInput.ts、sourceHistory.ts、sourceChanges.ts、markdownCommands.ts |
| 预览/滚动/Worker | src/editor/MarkdownPreview.tsx、markdownDerived.ts、markdownScroll.ts；src/services/markdownPreviewClient.ts、markdownPreview.worker.ts、markdownPipeline.ts |
| 旧富文本 | src/editor/EditorHost.tsx、RichTextEditor.tsx |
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

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/run-markdown-t14-desktop.ps1 -Attempt 1 -SkipPerformance
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/run-markdown-t14-native.ps1 -Attempt native-desktop-1
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/run-markdown-t14-reader.ps1 -Attempt external-reader-1
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/run-markdown-t14-performance.ps1 -Phase candidate-performance-1 -CdpPort 19818 -SoakMinutes 0
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/run-markdown-t14-performance.ps1 -Phase candidate-soak-1 -CdpPort 19823 -SoakMinutes 1 -QuickSetup
```

原生资源选择和外部阅读器需要先由 desktop 生成 editing-release-1 中的资源夹具与 standalone-exports 文档包。人工窗口和补验步骤见 verification/manual-acceptance.md；旧夹具已归档，先重跑对应生成脚本。恢复/历史/备份专项为 run-markdown-t10-recovery、t11-history、t12-regression、t12-ui.ps1。T5–T9 smoke 是当前回归依赖，不应按编号过旧删除。

迁移专项 run-markdown-t8/t10/t11/t12-upgrade.ps1 现在必须显式传入 `-SourceEvidenceFile <process-evidence.json绝对路径>`，分别要求已正常关闭的真实隔离 v11/v12/v13/v14 合成库及身份记录，目标版本按当前 migrations 最大版本检查。记录可从归档选择提取，但记录指向的旧合成库/资源也必须仍然存在；新机器需用对应历史版本在隔离环境生成，不能用当前版本建库再改迁移号。这些脚本的快照/迁移/逐行比较逻辑保留，不替代 NSIS 安装升级验收。本次只做语法/依赖验证，未重新执行这些桌面专项。

NSIS 构建用 run-markdown-t14-package.ps1，新 CandidateTag/ResultName/LogName 不得重用。脚本先归档现存程序和安装包，再构建；构建不代表安装、升级或卸载通过。
