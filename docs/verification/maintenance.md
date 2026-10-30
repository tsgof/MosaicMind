# 整理与历史恢复

仅在需要旧证据时查阅，不作为当前实现或验收依据。原有清理记录如下。

## 2026-10-30 文档事实复核（17:21 轮）

在已有未提交整理成果上增量修订，不将先前六篇性能报告的合并计为本轮工作。核对当前启动/关闭、素材导入、凭据/Provider、CSP、正式 MCP 注册及检查 runner，修正局部搜索/历史/备份适配器报告中“仓库没有外部传输”的过时描述，明确它们尚未正式注册；更新当前迁移上限，区分 0019 当时的 21 工具与冻结后的 v1。检查数量统一引用 DEVELOPMENT，历史工程项数保持原轮次。

中文兼容输入报告并入即时编辑参考，保留实现、日期、工程/桌面数字、失败轮次及人工步骤；未给出最终结果的收尾项目明确保留未验，不再指向不存在的后续记录。删除导图功能文档末尾重复的备份/历史说明，收口 DSH 设计与维护规则，调整 MCP 历史基线的标题层级，修正人工手册的旧 IME 入口及归档定位。日常 Markdown 本轮 31→30 份。

| 原报告 | 现行位置 |
|---|---|
| markdown-native-live-fix.md | [即时编辑：中文兼容输入修复](markdown-live-editing.md#markdown-native-live-fix) |

STATUS 新增改进优先级，关联原 D00–D42 任务卡；不另建任务或改变台账状态。区分系统凭据库存储与待实施的 G-mini 认证边界，修正“CSP self”的过度概括。发布阻断与原失败证据保留。

整理前 49 份日常文档/结构化材料、SHA-256 清单、Git 状态及差异保存在忽略的 `docs/audit/docs-review-20261030-172121/`；同目录 `check_docs.py` / `validation.json` 记录本地链接/锚点、43 张任务卡及依赖/gate 校验、合并正文核对和保护检查。恢复时从 `before/` 按 manifest 提取到独立目录，不覆盖当前工作树；本机材料换机须另行复制。

本轮文档校验、Git 空白检查、写作包设计契约（两例/15 个负例）与 MCP 能力矩阵检查通过。整理前 459 份源码/脚本/配置及已有未提交测试逐字节未变，冻结 JSON/CSV 与任务台账未变。仅修订文档，未重跑 Full、桌面、模型或人工验收，未提交或发布。

## 2026-10-30 文档收口与主题合并

新增[项目文档目录](../README.md)，统一日常开发、架构/实施、AI/MCP、专项规格与验收入口。架构方案的任务细节收口到现有开发计划/台账，PRODUCT 的 Markdown 结构导图需求合并为单节；计划和 RFC 保持待实施属性，任务状态与发布结论不变。

六篇性能报告合并为两篇；原文仅降低标题层级和更新报告链接，保留各轮日期、候选、表格、失败、证据路径与结果 JSON。历史 JSON 中的旧报告路径不改写，按下表定位；现行文档及两个摘要生成脚本已更新路径。

| 原报告（本目录下） | 合并位置 |
|---|---|
| markdown-live-followup.md | [Markdown：关闭与大文档](markdown-performance.md#markdown-live-followup) |
| markdown-live-memory-performance.md | [Markdown：内存归因](markdown-performance.md#markdown-live-memory-performance) |
| markdown-live-input-parser-continuation.md | [Markdown：输入与解析](markdown-performance.md#markdown-live-input-parser-continuation) |
| markdown-live-long-tail.md | [Markdown：长段与持有路径](markdown-performance.md#markdown-live-long-tail) |
| mindmap-desktop-performance-accessibility.md | [导图：前阶段基线](mindmap-performance.md#mindmap-desktop-performance-accessibility) |
| mindmap-desktop-performance-continuation.md | [导图：最终续测](mindmap-performance.md#mindmap-desktop-performance-continuation) |

日常 Markdown 34→31 份（含根 README 与 AGENTS）。整理前原件、SHA-256 清单、Git 状态/差异和校验结果存于忽略的 `docs/audit/docs-consolidation-20261030-161639/`；六份正文已与原件逐段核验。恢复时按 manifest 提取到独立目录，不覆盖当前工作树。

验证：当前 Markdown 本地链接/锚点、合并正文完整性、工作树保护与 Git 空白检查通过；两处生成脚本语法、写作包设计契约（两例/15 个负例）及 MCP 覆盖检查通过。产品源码、测试、迁移、AGENTS 和整理前其他未提交工作保持原样；冻结结果 JSON 无内容差异。本轮仅整理文档及报告路径，未重跑 Full、桌面、模型或人工验收，未提交或发布。

## 2026-10-19 文件整理

清理前审计目录 8,218 文件、769.41 MiB；脚本 112 个。保留源码、测试、15 个迁移、锁文件、构建配置、图标原件、第三方许可证和回归依赖。移除整套阶段源码快照/截图/日志/夹具、旧阶段任务提示、重复检查与一次性报告生成器、两份无产品引用的自行车演示和图片 API 冒烟图。有效需求合并为 STATUS、DEVELOPMENT、CONTRACTS、PRODUCT；根 AGENTS 给出最短阅读路径。脚本移除 53 个，保留 59 个，再新增统一 run-checks.ps1，共 60 个。

本次用户明确授权整理、删除和 Git 提交；清理前已有未提交的 T10–T14 功能工作均保留并随本次提交交付。241 个产品/配置文件与归档比较，运行实现及 15 个迁移原样保留；唯一源码差异为 document_backup_tests.rs 的测试目录清理：完整并行 Rust 测试两次遇到 Windows 文件共享错误，单项通过，故仅对清理阶段的错误 32/33 最多重试约 2 秒，断言与持续失败行为不变。首轮失败、重试及编译修正均记入 checks.json。

打包入口改为自行归档构建前产物；desktop 入口可建立新的日志父目录。四个迁移专项改为显式提供旧隔离库的 SourceEvidenceFile，不再暗中依赖旧审计路径；仍须提供真实旧合成库，详见 DEVELOPMENT。

清理前完整恢复包（在仓库之外，不进 Git）：

`C:\Users\LCX\Desktop\MosaicMind-cleanup-20261019\workspace-before-cleanup.zip`

ZIP 174,543,084 字节，SHA-256：

`fc9a60e24b55fee9a80ef0534aa5a76503f2bb6f9b2b6c8aa501584d740faac0`

同目录 manifest.json 记录 8,588 个归档文件的原路径、字节数与 SHA；head/status/working-tree.patch/staged.patch 保存清理前 Git 状态。ZIP 已校验 CRC 与完整路径集合。归档排除 .git、node_modules、target、dist 和环境密钥；未读取或复制真实应用私有数据。Git 历史未改写。

恢复时先核对 ZIP SHA，解压到新的仓库外目录，再对照 manifest 选择文件；不要覆盖当前源码或应用数据。旧二进制仍保留在原本忽略的 src-tauri/target/markdown-t14-artifacts；这些大文件不进入日常上下文。归档目录属于本机恢复材料，其他机器需单独复制。

后续原始证据写 docs/audit（已忽略）；只更新当前状态和必要结果，避免继续叠加阶段报告。已有 Git 历史仍含旧审计文件，普通检索不再包含它们。

## 2026-10-20 归档与清理

- 本轮 5,964 文件、10,487,181,477 字节的 docs/audit 证据先逐文件 SHA-256 记录于仓库外 `C:\Users\LCX\Desktop\MosaicMind-cleanup-20261020\audit-manifest-20261020.json`，再 robocopy 镜像到同目录 `audit-mirror-20261020\`（保留时间戳）；对镜像全量复核 5,964/5,964 一致后才删除仓库内原件。报告引用的证据路径按需从镜像提取。
- 未沿用 ZIP：bsdtar 3.8.9 打包含 emoji/特殊字符的夹具名（如 resource-source-files 的 `中文 🧩 [图] &()#.png`）稳定崩溃（0xC0000005），改用镜像＋manifest。同目录另存清理前 status/working-tree.patch/head 快照与 ime-regression-evidence\。
- src-tauri/target 只保留 release（桌面脚本唯一的 mosaicmind.exe/NSIS 来源）；删除 debug 与孤立 ime-fixed、ime-regression。磁盘净释放约 52 GB。

## 2026-10-27 导图成果整理

- 七份重复功能报告合并为 mindmap.md，保留专门性能报告和精简 JSON；README/STATUS/DEVELOPMENT/CONTRACTS 同步入口，设计文档标明与当前功能的区别。产品源码和测试保留，不把已有成果改写成阶段快照。
- 原报告及 34 组日志/截图/合成库/诊断共 3,169 文件、426,018,923 字节，合并到忽略的 `docs/audit/mindmap-consolidated-20261027/evidence.zip`（164,897,015 字节），SHA-256 `dc86282f8c42fb64e61ea6d031f8f9d683f7de2553b85380853edc8d9bb6a4fb`。同目录 manifest.json 记录原路径、逐文件 SHA、最终证据和中间目录；ZIP CRC、路径集合和全部内容 SHA 已校验。
- 21 个中间/失败/诊断目录与最终证据均已归档并建立索引，原目录继续保留（自动审批拒绝递归删除，返回 blocked by policy）；基线 before-4、最终 after-6、独立原生导出、最终比较、features-5、17 页 PDF 和关键工程/功能证据仍保留原路径。如原件缺失，可从 ZIP 按 manifest 提取到隔离目录，禁止重新计为通过；此恢复材料不进 Git，换机需单独复制。
- 已构建 Windows x64 0.1.1 EXE 和 NSIS 安装包，构建记录 `docs/audit/markdown-t14-20261019/mindmap-20261027-121619-b737d3-result.json`；二进制保留在忽略的 src-tauri/target/markdown-t14-artifacts，不进 Git，未安装/签名/发布。
- 整理后重新串行运行 `scripts/run-checks.ps1 -Full`：9 项全部通过，前端 62 文件/857 项（含集成）、Rust 84 项、两个生产 Worker 和原生 Release；日志 `docs/audit/checks-20261027-122620-e6198f16/`。另检查新脚本语法、8 份当前文档链接及 Git 空白，无异常。本轮未重跑性能或人工桌面验收。

## 2026-10-29 文档合并

当前状态只维护最新结论，开发入口与长回归手册分开；独立导图设计、交互评审、竞品界面参考与旧后续 prompts 的有效方向合入 PRODUCT，MCP 可靠性设计及续作门槛合入 architecture。旧稿不再作为未来任务基线；功能/测试源码与原证据保留，发布阻断不变。

整理前 README 及全部日常 Markdown 原件、逐文件 SHA-256/字节清单、Git HEAD/status/diff 位于忽略的 `docs/audit/docs-consolidation-20261029-131801/`。备份已逐字节核验；未提交新源码保留在工作树并随成果提交，不把可执行测试副本写进审计目录。恢复时按 manifest 选择提取到隔离目录，不覆盖当前实现；本机审计材料换机须另行复制。历次跟踪文档也可从 Git 历史读取。

本轮验证：

- Full：`docs/audit/checks-20261029-131544-1ffa01a0/`，九项通过；前端 72 文件/963 项、集成 128（已含于前端）、类型/lint/能力矩阵/构建/两个 Worker/原生 Release。Rust 41/102，61 项在系统 TEMP 创建夹具时拒绝访问。
- 仅本轮子进程 TEMP/TMP 改为新的审计临时目录后，`docs/audit/native-recheck-20261029-131829/` 为 101/102；失败 `document_backup::tests::independent_restore_preserves_revision_gaps_hashes_and_followup_save` 在清理目录时报 Windows 错误 32。继续串行补验 `docs/audit/native-serial-20261029-131929/` 为 100/102，另有 `document_export::tests::directory_publication_handles_utf16_name_lengths` 发布权限错误 80070005。产品实现和断言不变，失败不隐藏，也不将单项/旧轮次计为本轮全过。
- 日常 Markdown 30→26 份，总字节数约减少 20%；README/STATUS/DEVELOPMENT 三份入口约减少 57%（字节口径，不等同于精确 token 数）。30 份整理前原文的 SHA/字节逐份复核，79 个本地 Markdown 链接有效；已有产品跟踪差异逐字节不变，0001–0019 迁移未改；改动的 JS/Python/PowerShell 脚本语法通过，Git 空白检查通过。统计/校验脚本及 JSON 仅存本轮审计目录。
- 未启动现用应用、未操作真实库、未安装/发布；本次没有新增产品行为，不重跑桌面、模型或人工验收。原发布阻断保留。
