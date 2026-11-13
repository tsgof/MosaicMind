# MosaicMind

MosaicMind 定位为**本地优先、多元化的文档处理瑞士军刀**：围绕同一项目组织文字、结构、流程、时间与视觉表达，覆盖文档编写、资料整理、图示设计和成果交付。

目标能力包括 **LaTeX 文档、Markdown（MD）文档、架构图、流程图、思维导图、时间线、泳道图和视觉化总结**；能力范围与现有/待开发边界统一见 [PRODUCT](docs/PRODUCT.md#多元文档能力范围)。现有基础包括 Markdown/旧富文本、独立导图、知识时间线与画布，以及可审核且带证据的 AI 分析。

技术栈为 Tauri 2、React、TypeScript、Cherry/CodeMirror、TipTap、SQLite；当前版本 **0.1.1，暂不可发布**。

开发原则：**积极借鉴 GitHub 上开源、商业可用的项目，不重复造轮子，而是借鉴、升级与组合已有轮子**。选型优先复用成熟实现与其许可条款兼容的代码，在既有能力上做适配、增强与组合，仅在没有合适轮子时自研，并说明理由。

开发先读 [当前状态](docs/STATUS.md)，再按[文档目录](docs/README.md)查阅：

| 需要了解 | 文档 |
|---|---|
| 模块定位、启动与检查 | [DEVELOPMENT](docs/DEVELOPMENT.md) |
| 数据、编辑、保存、恢复与安全协议 | [CONTRACTS](docs/CONTRACTS.md) |
| 产品边界、交互原则与后续方向 | [PRODUCT](docs/PRODUCT.md) |
| 架构方案、开发任务、AI/MCP 与扩展规格 | [设计与实施目录](docs/README.md#设计与实施)（区分现状、计划与 RFC） |
| 功能规则、专项验证及人工待验 | [验收索引](docs/verification/README.md) |

环境要求与完整检查说明见 [开发指南](docs/DEVELOPMENT.md#启动与检查)：

```powershell
npm ci
npm run tauri -- dev
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/run-checks.ps1 -Full
```

开发约定见 [AGENTS.md](AGENTS.md)。以当前代码和可运行测试为事实来源；原始证据与旧稿按需恢复，不进入日常检索。

图示白板已接入固定版本 Drawnix，提供独立文档、宿主保存/资源与 AI/MCP 入口；实现边界、验证和待验项见 [白板专项](docs/verification/whiteboards.md)。旧独立导图和 Markdown 不自动转换。
