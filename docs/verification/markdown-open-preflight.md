# Windows 打开 Markdown 与导入预检（2026-11-18）

原位编辑是[另外的显式入口](external-markdown-save.md)，本页只记录预检导入副本的行为与验收。

## 用户流程

- NSIS 仅把 MosaicMind 注册为 `.md` 的「打开方式」候选；不设置 `.md` 默认值，不触碰 Windows `UserChoice`。用户选择该候选后，冷启动与同一 appId 已运行时都显示待处理提示，不打开对话框、不读正文、不创建或切换文档。
- 「读取并预检」固定当前项目和文件夹，经既有原生导入授权检查普通文件、符号链接/重解析点、1 MiB 限额和严格 UTF-8；BOM、LF/CRLF、尾空白保留，裸 CR 或混合换行拒绝。只显示文件名、编码、换行、字节数和限量纯文本，不渲染 HTML、不读取相邻资源。
- 「确认导入为工作区副本」才写 SQLite。同一固定正文快照、operationId 和目标沿原导入事务及回执；预检后磁盘改动不改变已审阅的快照。导入不自动导航，显式「打开文档」沿既有草稿保存/冲突保护。取消、忽略或失败不建立文档。
- 成功结果及重启后的「文档详情 → 工作区来源」标记为工作区副本。0023 只追加来源标记并与原导入收据原子提交；不持久化外部路径，不绑定或回写磁盘文件。现有备份规格不承诺携带这个仅本机来源标记。

## 入口与边界

- 借用官方 `tauri-plugin-single-instance` **2.5.5**（Apache-2.0 或 MIT；上游 `tauri-apps/plugins-workspace`），同 appId 转发激活；不把转发 IPC 当授权。冷启动与转发都只认单个带盘符的绝对 `.md` 路径，拒绝相对路径、UNC/设备写法、ADS 和 URI。未认可请求最多八项、五分钟过期；只向主窗口暴露一次性请求 ID 与文件名，拒绝用裸路径认领。`--mcp-stdio` 仍独立于 UI 和转发。
- 安装器只写自身 ProgID 和 `OpenWithProgids`，卸载时检查原命令所有权后清理；不做磁盘原位编辑、外部同步或默认程序接管。正常安装和 OS 默认未用于测试。
- AI/MCP 不接受路径或代替用户认领打开请求；不改冻结 v1。人工替代入口、验收人和复查条件见[覆盖矩阵](../mcp/capabilities.csv) `note.markdown_open_ui.preflight`。复用现有导入任务与工作台命令，不新增公共写入路径或插件能力。

## 复现

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/run-markdown-open-desktop.ps1
& scripts/run-checks.ps1
```

桌面脚本生成独立 appId、编译 NSIS **但不安装**，以同一注册命令参数冷启动，并以第二进程验证转发。先核实 PID/EXE/StartTime、原生 appId 及合成 SQLite 路径。Explorer 候选和卸载需在独立 Windows 测试账户或 VM 中实测，不能由命令行启动等同证明。复用上述构建生成的独立 NSIS 包：记录 `.md` 类默认值和 `UserChoice`，安装后用 Explorer 右键「打开方式」选择测试应用，分别在冷启动、应用运行中打开合成文件；正常退出后卸载，复查 Explorer 菜单、ProgID、原文件及合成数据库哈希。

## 实测

- 桌面：`docs/audit/markdown-open-desktop-20261118221809/`，独立 Release / NSIS 编译成功；冷启动及热转发 13 项、正常重启 5 项，控制台错误 0。预检前零文档、裸路径不能认领、BOM/CRLF、760 px 深色布局、外部变更后仍保存预检快照、原文件未覆盖、热启动保留活动编辑、非法 UTF-8 拒绝及忽略、重启副本标记均通过；两次正常关闭，无强结束。截图：`cold-unread.png`、`cold-preflight.png`、`cold-preflight-dark-760.png`、`cold-copy-result.png`、`warm-invalid.png`、`restart-copy-marker.png`。
- 工程：`docs/audit/checks-20261118-221614-3bad0a4e/`，类型、lint、生产构建、契约、覆盖矩阵及两项 Worker；Vitest **1,316 项**，仓储集成 **132 项**（包含于总数）。定向覆盖固定项目与快照、释放原生授权、拒绝混合换行、取消、重复确认、取消与确认竞态、非法目标和来源标记原子提交。
- Rust：`docs/audit/markdown-open-rust-20261118221009/native.log`，独立 TEMP 串行 **113 项通过**，含路径格式拒绝、队列上限、过期、顺序和一次性 ID，以及既有导入文件策略回归。

### 2026-11-19 · Explorer 实机路径（隔离 Win11 VM）

- 使用上轮构建的独立 0.1.1 NSIS 包（appId `com.mosaicmind.releasesmoke.appearance20261118221809`）在 `MosaicMind-D02-Win11` 每用户安装。实际右键菜单列出候选；冷启动显示中文含空格文件名和待处理提示，空工作区在读取预检前未创建文档。预检识别 UTF-8 BOM / CRLF；确认后才显示一份工作区副本，可显式打开。热启动经 Explorer「仅此一次」回到同一 PID/EXE/StartTime，文档保持，忽略请求后提示消失。原 `.md` 的 SHA-256 不变。
- 正常关闭后，卸载移除测试 EXE、自身 ProgID 与 `OpenWithProgids` 值，Explorer 随即不再列出该候选；合成数据库 SHA-256 不变。安装前、安装后、热启动后和卸载后的 `.md` 类默认值及 `UserChoice` 读数一致（均未设）。但是第一次从候选打开后，该 VM 的 Explorer 选择器曾显示测试应用为「Default app」；不能据注册表读数承诺 Windows 不会在没有显式默认值时将它作为有效打开项。
- 原始证据：`docs/audit/markdown-open-explorer-20261119/evidence-MosaicMind-D02-Win11-mosaic-open-explorer-20261119-134452.zip`，17 张截图、工具记录及安装包、原 `.md`、合成库哈希。无代码变更，未重跑通用工程套件。

未验：已有显式默认应用时的保持、双击的实际处理器、0.1.0→0.1.1 升级、跨账户和正式安装，及真人 IME、读屏与物理 DPI。本机现用安装、库和文件关联未参与测试。
