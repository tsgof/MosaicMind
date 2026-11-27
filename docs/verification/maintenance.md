# 文档维护与历史恢复

本页只保留恢复入口与文档去向，不作为实现或发布依据。完整旧稿优先从对应审计备份或 Git 历史提取到独立目录；禁止直接覆盖当前工作树。`docs/audit/` 已忽略，本机备份换机需另行复制；冻结结果 JSON 的路径和失败不改写。

## 2026-11-18 整合

本机原件：`docs/audit/docs-consolidation-20261118/before/`，按原仓库路径查找；同目录保留 `baseline.json` 的逐文件 SHA-256 与字节数、`before.patch` / `staged-before.patch` 和 `head.txt`。只恢复到独立目录。该快照不属于当前文档、任务台账或测试入口。

| 旧材料 | 现行维护位置 |
|---|---|
| 架构评审总览、开发计划 execution 分篇 | [架构](../ARCHITECTURE_PLAN.md)、[开发计划](../DEVELOPMENT_PLAN.md)；保留代码证据、阶段和回退定义，进入对应任务卡即可定位。 |
| 旧编辑器/导图选型与 Cherry 审查 | [选型入口](../research/README.md)；生产版本由 vendor 固定，未落地建议不作为已排期任务。 |
| 逐批 SVG 实验/旧余项 | [混合绘制验收](vector-ui.md)、[收敛清单](rendering-convergence.md)和[A/B](rendering-performance.md)；原始数字仅描述当时的实验。 |

## 2026-11-13 提交前职责拆分

- 工作台拆为组合入口、控制 hook、外壳/顶栏/检视器与对话框；Cherry 拆为控制 hook、编辑器生命周期与面板；保存协调器不新增写入路径，副本与恢复沿原接口。即时编辑 widget、文本/DOCX 导出、CSS 顺序分段、原生备份归档/恢复/校验及资源读取分别成模块。
- 既有 UI/应用服务/编辑器/SQLite 测试按用例组拆分，185 个静态测试注册项逐项一致（含参数化注册）；`test:integration` 使用 SQLite 文件名前缀覆盖全部分组。桌面脚本按阶段拆分并保留原身份验证；112 个脚本通过语法与未定义变量检查，未重新运行各历史桌面阶段。
- 架构、开发计划、MCP/Cherry 验证和编辑器目录保留总览与分篇；任务台账以 `taskFiles` 引用五个分组。能力 CSV 仍由原脚本生成，`--check` 逐字节一致；只为该 CSV 和 Vitest 自动快照追加生成物豁免，手写源码/测试/文档保持 20,000 字节限制，钩子 16/16 通过。
- `run-checks.ps1 -Full` 全部 11 项通过：前端 **1194/1194**、集成 **129/129**、原生 **110/110**，类型、lint、构建、两个生产 Worker 与 Release 均通过。Edge Markdown **348 项**、白板 **21 项**，错误 0。首轮 Markdown 因 Vite 依赖过期 504 无法挂载，失败记录保留，重跑通过。
- 证据：`docs/audit/commit-split/`、`docs/audit/checks-20261113-153729-8402fdc5/`、`docs/audit/cherry-workbench-1794555690514/`、`docs/audit/whiteboard-browser-1794555701900/`。Markdown 行尾双空格夹具与上游 vendor 空白保留；真人 IME/读屏、真实模型及正式桌面发布阻断未解除，未安装或发布。

## 2026-11-26 研究文档合并

| 旧主题 | 现行入口 |
|---|---|
| Cherry 写作、阅读两个分册 | [写作与阅读](../research/CHERRY_BACKLOG_EDITOR.md)，照旧保留 W／R 编号及验收边界；表格专项和初始差距报告不改。 |
| 11 月 19 日正文工具栏编排 | [写作界面设计附录](../research/MARKDOWN_WRITING_UI_DESIGN.md#附正文工具栏调研2026-11-19)，与现行设计要求区分。 |
| 写作交接、证据驱动实验与判断资产层分册 | [产品创新研究总览](../research/PRODUCT_INNOVATION.md)，保留两条独立路线和判断资产路线的原实验门槛。 |

整理前全文与 SHA-256 清单在本机忽略的 `docs/audit/research-consolidation-20261126/`。未改产品代码、任务台账或冻结验收；本次文档检查不计产品验收。

## 2026-11-10 文档清理

本轮清理范围与逐文件差异见 `docs/audit/docs-cleanup-20261110-1794312900335/proposal.json` / `proposal.patch`；整理前 40 份 Markdown 原件、逐文件 SHA-256、已有 Git 差异与暂存差异在同目录 `before/`、`baseline.json`、`changes-before.patch`、`staged-before.patch`。该目录为本机恢复材料，不属于功能运行依赖。

| 清理对象 | 仍有效内容的维护位置 |
|---|---|
| docs/REFACTOR_EXECUTION_PLAN.md | 架构边界归 [ARCHITECTURE_PLAN](../ARCHITECTURE_PLAN.md)，任务/依赖归开发计划和台账；UI 原则归 [PRODUCT](../PRODUCT.md)。删除重复路线和示例十日排期 |
| docs/research/CHERRY_REPLACEMENT_PLAN_2026-11-09.md | 已落地内容归 [Cherry 子系统](cherry-document-subsystem.md)，可视表格/图片等剩余要求归其[未完成目标](cherry-document-subsystem.md#未完成目标)，D43 状态仍以原台账为准 |
| d02-startup.md | 原实验原件在本轮 before/；现页只保留取消结论、有限实验结论及证据入口，原台账的历史路径不变 |
| markdown-live-editing.md、markdown-performance.md | 原详细报告在本轮 before/；现页保留有效规则、测量限制、未解问题、结果 JSON 及旧锚点 |
| 本页及架构/产品/状态旧叙述 | 原件同在 before/；去掉已被后续结果取代的轮次叙述和未经当前代码复核的旧待办，保留发布阻断 |

本轮只整理文档，不更改任务状态、能力矩阵、冻结结果、源码或测试；不重跑桌面/模型/人工验收，不提交或发布。实际静态验证见本轮 `validation.json`。

## 既有恢复材料

| 整理轮次 | 恢复位置与口径 |
|---|---|
| 2026-10-19 | 仓库外 `C:\Users\LCX\Desktop\MosaicMind-cleanup-20261019\workspace-before-cleanup.zip`，174543084 字节；同目录 manifest.json 与 Git 快照。ZIP SHA-256：`fc9a60e24b55fee9a80ef0534aa5a76503f2bb6f9b2b6c8aa501584d740faac0` |
| 2026-10-20 | 仓库外 `C:\Users\LCX\Desktop\MosaicMind-cleanup-20261020\audit-mirror-20261020\`；同目录 audit-manifest-20261020.json 逐文件 SHA 对照 5964 文件/10487181477 字节，另存 Git 快照和 ime-regression-evidence；原特殊字符夹具 ZIP 失败，使用镜像 |
| 2026-10-27 导图 | `docs/audit/mindmap-consolidated-20261027/evidence.zip`，164897015 字节，SHA-256 `dc86282f8c42fb64e61ea6d031f8f9d683f7de2553b85380853edc8d9bb6a4fb`；manifest.json 记录 3169 文件的原路径/SHA。中间/失败/最终证据原目录当时仍保留 |
| 2026-10-29 | `docs/audit/docs-consolidation-20261029-131801/`：日常 Markdown 原件、SHA/字节、HEAD/status/diff。Full 九项通过但 Rust 41/102；独立 TEMP 补验 101/102、串行 100/102，文件占用/发布权限失败保留；后续 D03 结果见对应专题 |
| 2026-10-30 16:16 | `docs/audit/docs-consolidation-20261030-161639/`：合并前原件、manifest、Git 快照与校验，六篇性能正文合并时逐段核对 |
| 2026-10-30 17:21 | `docs/audit/docs-review-20261030-172121/`：before/、SHA/字节、Git 差异及 check_docs.py / validation.json；旧 43 任务校验仅属于当时，不作当前任务数量 |

旧二进制在忽略的 `src-tauri/target/markdown-t14-artifacts`；不能用旧构建或旧工程检查数字证明当前候选通过。冻结验收 JSON 的旧审计路径按上述 manifest 恢复，不因缺少本机文件重写结果。

## 原报告路径映射

以下原文件均位于 verification/；用于定位冻结结果中的旧报告路径：

| 原报告 | 现行入口 |
|---|---|
| markdown-native-live-fix.md | [即时编辑/中文输入历史摘要](markdown-live-editing.md#markdown-native-live-fix) |
| markdown-live-followup.md | [关闭与大文档](markdown-performance.md#markdown-live-followup) |
| markdown-live-memory-performance.md | [内存归因](markdown-performance.md#markdown-live-memory-performance) |
| markdown-live-input-parser-continuation.md | [输入与解析](markdown-performance.md#markdown-live-input-parser-continuation) |
| markdown-live-long-tail.md | [长段与持有路径](markdown-performance.md#markdown-live-long-tail) |
| mindmap-desktop-performance-accessibility.md | [导图前阶段](mindmap-performance.md#mindmap-desktop-performance-accessibility) |
| mindmap-desktop-performance-continuation.md | [导图最终续测](mindmap-performance.md#mindmap-desktop-performance-continuation) |
