# 验收与清理记录

日常开发先读 ../STATUS.md。本目录只保留影响下一步决策的精简证据，不作为每次任务的必读上下文。

## AI/MCP 实验链路

- [MCP 验证](../mcp/verification.md)：339 动作基线、8 个工具的笔记实验链路、SDK/minimal 双进程与可信确认的 30 项隔离桌面验证；阶段 1 尚未完整通过，不代表全功能或全部宿主兼容。

## 本轮工作台与文件工作流

- [workbench-file-workflow.md](workbench-file-workflow.md)：真实命令、文档管理、持久副本、有损格式转换、快捷键、截图及新增验证。G01 具体缺口已解决，原冻结矩阵保留；整体仍不可发布。

## 本轮独立思维导图

- [mindmap.md](mindmap.md)：合并七份阶段报告，统一当前能力、键盘/拖放、剪贴板、样式、关系、导出及人工边界；纠正旧 Tab 新增、PDF 仅单页和“已有版本历史 UI”等过时表述。
- [mindmap-desktop-performance-accessibility.md](mindmap-desktop-performance-accessibility.md) / [精简数据](mindmap-desktop-results.json)：七类合成图的真实 Tauri/WebView2 测量、自然内存、虚拟树及人工待验；发布阻断保留。
- [评估与下一步 prompts](../mindmap-next-steps.md)：优先性能/内存，其次备份、图内搜索和历史 UI。
- 验证入口：scripts/run-mindmap-validation.ps1、mindmap-desktop.mjs、mindmap-desktop-suite.mjs、check-mindmap-database.py、check-mindmap-worker.mjs、check-mindmap-export.mjs。

## 本轮 Markdown 即时编辑

- [markdown-live-editing.md](markdown-live-editing.md)：行为、架构取舍、两条输入通道的实际边界、验证和复现。
- markdown-live-results.json：同口径基线/修改后及 21 组即时专项的精简性能记录。
- [markdown-live-followup.md](markdown-live-followup.md) / markdown-live-followup-results.json：关闭阶段保护、上一轮大文档性能与长稳，以及原关闭超时根因未定的边界。
- [markdown-live-memory-performance.md](markdown-live-memory-performance.md) / markdown-live-memory-performance-results.json：固定状态内存归因、完整解析与缓存优化、24 组性能、关闭故障与维护交叠，以及新的独立新库长稳。以该报告指定的最终证据路径为准，不把中间轮文件名中的 final 当作最终实现。
- [markdown-live-input-parser-continuation.md](markdown-live-input-parser-continuation.md) / [结果 JSON](markdown-live-input-parser-continuation-results.json)：最新续测，普通 1 MiB 回退、Lezer 链接重复扫描、失效结果解码、双 isolate 内存及新的 30 分钟长稳；保留全部失败轮和未改善项，关闭超时根因仍未定。
- [markdown-live-long-tail.md](markdown-live-long-tail.md) / [结果 JSON](markdown-live-long-tail-results.json)：长段事件数组成本、完整终态逐请求时间线、分析对象持有路径及重复编辑诊断；区分采集工具持有、产品闭包与正常 React/历史状态，继续保留原发布阻断。

本轮结果独立记录，不改写下列 T14 冻结矩阵；功能实现不表示产品可以发布。

## T14 冻结依据

- acceptance-matrix.json：54 项原始矩阵，40 通过/1 失败/13 待验。
- verification-summary.json：结论与执行边界，releaseReady=false。
- performance-summary.json：包含失败轮次与完整慢样本口径。
- package-final-result.json：最终程序/安装包的哈希与未安装、未签名事实。
- t14-checks.json：原 T14 八项工程检查结果。
- manual-acceptance.md：人工待验步骤，包括用户确认无隔离环境后的安装/升级/卸载交付。
- ime-20261018.md：真实百度输入法问题与修复反馈，不能用模拟替代。
- checks.json：本次整理后重新执行的工程检查（不等于重跑桌面验收）。

冻结 JSON/IME 文档来自清理前原件；其中相对证据路径仍指向原 docs/audit/markdown-t14-20261019 或对应历史目录，原始截图、DB、日志、失败样本均在下述 ZIP 中。旧路径不再是仓库内的实时链接，也不应为凑通过重写原始结论。需要单项原始证据时从 ZIP 按路径提取到仓库外，避免重新引入副本堆积。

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

- [独立导图 v3 备份](mindmap-backup-v3.md)：格式/保留历史/草稿排除、事务与固定重试、隔离桌面验证和 AI/MCP 宿主边界。

- [独立导图图内搜索](mindmap-search.md)：匹配范围、临时展开/退出规则、共享 AI 命令、七类合成图延迟与人工边界。

- [独立导图版本历史 UI](mindmap-history.md)：事务化列表/读取、固定预览确认、新 revision 恢复、AI/MCP 边界及真实验证。
