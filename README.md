# MosaicMind

MosaicMind 是一个**本地优先的文档与图示工作台**。在同一项目中编写 Markdown、组织资料、制作独立思维导图或白板，并把来源、知识关系和时间线串起来。产品目标与已实现边界见 [PRODUCT](docs/PRODUCT.md)；版本、验证结果和发布阻断见 [STATUS](docs/STATUS.md)。

## 本地开发（Windows）

```powershell
npm ci
npm run tauri -- dev
```

需要直接运行的 Release EXE 时，双击 [build-exe.bat](build-exe.bat)，或在 PowerShell 运行 `./build-exe.bat`。产物为 `src-tauri/target/release/mosaicmind.exe`，不生成安装包、不自动启动。

环境要求、模块入口及工程检查见 [DEVELOPMENT](docs/DEVELOPMENT.md)。开发先看 [AGENTS.md](AGENTS.md) 和 [当前状态](docs/STATUS.md)，再按[文档目录](docs/README.md)查阅。修改编辑、保存、数据或 AI/MCP 时先检查 [CONTRACTS](docs/CONTRACTS.md)。
