# MosaicMind

面向 Windows 的本地优先知识工作台：Markdown/旧富文本笔记、素材与资源、可审核且带证据的 AI 分析，以及导图、图谱、时间线和画布。Tauri 2、React、TypeScript、CodeMirror/TipTap、SQLite；当前版本 **0.1.1，暂不可发布**。

开发先读 [当前状态](docs/STATUS.md)，再按任务查阅：

| 需要了解 | 文档 |
|---|---|
| 模块定位、启动与检查 | [DEVELOPMENT](docs/DEVELOPMENT.md) |
| 数据、编辑、保存、恢复与安全协议 | [CONTRACTS](docs/CONTRACTS.md) |
| 产品边界、交互原则与后续方向 | [PRODUCT](docs/PRODUCT.md) |
| AI 可操作架构、覆盖与 MCP | [架构](docs/mcp/architecture.md)；[接入](docs/mcp/clients.md) |
| 功能规则、专项验证及人工待验 | [验收索引](docs/verification/README.md) |

需要 Node.js 22、Rust 1.90+、Windows C++ 工具与 WebView2：

```powershell
npm ci
npm run tauri -- dev
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/run-checks.ps1 -Full
```

开发约定见 [AGENTS.md](AGENTS.md)。以当前代码和可运行测试为事实来源；原始证据与旧稿按需恢复，不进入日常检索。
