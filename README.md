# MosaicMind

面向 Windows 的本地优先知识工作台：Markdown/旧富文本笔记、素材与资源、可审核且带证据的 AI 分析，以及导图、图谱、时间线和画布。技术栈为 Tauri 2、React、TypeScript、CodeMirror/TipTap、SQLite。

**当前版本 0.1.1；正式桌面验收尚有发布阻断，暂不可发布。**

- [当前能力、验证与待办](docs/STATUS.md)：开发前先读。
- [开发入口与检查命令](docs/DEVELOPMENT.md)：按任务定位模块与回归脚本。
- [工作台、文件功能与快捷键](docs/verification/workbench-file-workflow.md)：实际行为、截图、验证及发布边界。
- [Markdown 即时编辑](docs/verification/markdown-live-editing.md)：已实现行为、输入通道边界与性能复测。
- [中文兼容输入即时排版修复](docs/verification/markdown-native-live-fix.md)：原生输入窗口、原文保真与本轮验证。
- [独立导图：当前行为与验证](docs/verification/mindmap.md)，[评估与下一步 prompts](docs/mindmap-next-steps.md)。
- [数据、编辑、安全与性能约束](docs/CONTRACTS.md)：改相关链路前读。
- [AI 可操作架构与 MCP 实验链路](docs/mcp/architecture.md)：能力矩阵、阶段缺口和宿主验证边界；当前尚非全功能接入。
- [产品方向](docs/PRODUCT.md)：区分现有功能和待开发方向。
- [验收摘要、人工步骤及历史恢复](docs/verification/README.md)。

需要 Node.js 22、Rust 1.90+、Windows C++ 构建工具及 WebView2：

```powershell
npm ci
npm run tauri -- dev
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/run-checks.ps1 -Full
```

数据访问经 Repository 与原生事务；云端 Provider 由用户显式配置并确认上传范围。API Key 使用 Windows 凭据库。开发约定见 [AGENTS.md](AGENTS.md)。原始验收产物不进入日常检索或提交。
