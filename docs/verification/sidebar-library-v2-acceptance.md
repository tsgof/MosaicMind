# 左侧文档库 v2 首版续验

2026-11-25 · 对应[侧栏专项的文件行交接](sidebar-library-search.md#文件行交接2026-11-25)、[v2 设计](../research/sidebar-library-v2/README.md)及[验收索引](README.md)。本地文件夹仍仅在隔离候选开放，AI/MCP 权限不变。

## 精简全局入口

- 侧栏移除「素材库」「AI 审核」「新建项目」三条重复入口，保留现有文档范围、搜索、目录、回收站与主题入口。「文件 → 素材库」使用原有素材页和画布离开保护，不唤起选择文件；「文件 → 从磁盘导入 → 素材…」仍是独立命令。AI 审核仍在顶栏，新建项目仍在项目切换器。未新增领域动作或外部工具。
- `scripts/run-glass-desktop.ps1 -LibraryLocation` 在隔离 Release 加验宽窗和窄窗无重复入口、替代入口、素材库与导入分离，并沿用目录定位及重启断言。首跑此前几项入口操作通过，随后定位出现重复树（`docs/audit/adaptive-glass-desktop-20261125193732/`），实例正常退出。项目树、本地文件夹的 React key 现分别命名，保留按项目重挂载。
- 修复后隔离 Release/WebView2 通过 23 项定位专项断言，目录视图与列表视图各通过一次重启，三阶段控制台错误为零且正常退出。证据在 `docs/audit/adaptive-glass-desktop-20261125194512/` 的 `library-results.json`、`library-*-restart.log`、`close-*.json` 和 `desktop-library-*.png`。
- `-LocalFolders` 在最终候选上复跑，14 项文件交接断言通过，正常重启和断开后重启通过，三阶段控制台错误为零且正常退出。证据为 `docs/audit/adaptive-glass-desktop-20261125194846/`。
- 定向 Edge 正例 71 项通过（搜索、搜索状态、目录树、抽屉、标签和视图偏好）；三项负例分别命中同名路径、背景焦点隔离和偏好重载断言。证据为 `docs/audit/sidebar-v2-entry-targeted2-20261125194256/` 的五组正例、`sidebar-v2-entry-preference-positive.log`、`sidebar-v2-library-drawer-negative.log` 和 `sidebar-v2-entry-controls-20261125194941/`。工作台全项浏览器脚本在 `文字颜色` 定位超时，不计全项通过。
- 工程 Full 10/11，Rust 125 项及 Release 构建通过。Vitest 1,569/1,571，T6 超时及任务复选框用例失败。两文件定向复跑 20/21，任务复选框通过，T6 默认仍超时，单独用 15 秒诊断通过。原检查日志及复跑分别在 `docs/audit/checks-20261125-193818-c052a5c2/`、`docs/audit/sidebar-v2-entry-vitest-retry.log`、`docs/audit/sidebar-v2-entry-t6-extended-timeout.log`。最终 React key 修改后重跑了类型检查、lint、隔离 Release 和侧栏浏览器专项。

## 已连接目录失效后重启

以 `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/run-glass-desktop.ps1 -LocalFolders -LibraryV2Continuation` 构建隔离 Release。使用独立 appId、合成项目与目录；过程核对 PID、EXE、StartTime、appId 和 SQLite 路径。证据：`docs/audit/adaptive-glass-desktop-20261125183233/`。

1. 用真实选择器连接目录，展开并预检原件后取消。正常退出并核对非强制关闭回执；此后才把目录移走，在原路径新建同名目录，放入异字节同名文档和替换目录专属文件。
2. 冷重启时直接显示「目录身份已变化，请重新选择」。展开及重试拒绝列举，没有文件操作行。用真实旧条目分别配旧 token 和新浏览 token，原件与副本预检均拒绝；失败不改登记记录。`invalid-root-on-restart.png`、`invalid-branch-retry.png` 可对照。
3. 显式通过选择器授权替换目录产生新连接，不重绑旧连接。只有新连接能浏览替换文件；逐条断开后回焦连接入口。正常退出并再次重启，连接和交接入口未恢复。三阶段关闭记录见 `close-*.json`，项目表快照、两份目录内容和 SHA-256 据 `restart-fixture.json`、`offline-replacement.json` 前后核对不变；控制台错误 0。

原 `-LocalFolders` 同轮回归（不带新增开关）在 `docs/audit/adaptive-glass-desktop-20261125182616/`：14 项原件／副本断言通过，保留取消、显式写回、替换拒绝、ACL、固定副本目标、迟到结果、草稿恢复、断开持久化；三阶段均正常退出。不是用本轮性能或主题测试替代原断言。

## 1,000 篇性能

`scripts/check-library-v2-performance.mjs <manifest>` 使用已核验身份、空笔记库的独立 Release，走真实 SQLite。单项目 1,000 篇、两个目录、共 3,355,804 正文字符。同名结果分属两目录；深处命中没有无关摘要；批量词命中 61 篇，以固定时间戳使最旧记录落在第三页，确认 30→60→61、ID 不重复且定位到正确目录，未打开正文。固定主机：Windows build 26300、i7-12700H、约 16 GiB、WebView2 UA 149，CSS 视口 1280×900。

耗时单位 ms。结果耗时从浏览器实际按键／点击事件到满足结果条件后两帧，搜索包含 180 ms 防抖；输入耗时是按键到第二帧的代理量，不是物理按键到屏幕扫描。首样本是 renderer 重载后的首查询，未清 OS／SQLite 缓存。每组 12 次的 nearest-rank P95 等于该组最大值；未制定固定放行 SLA，不外推到低配设备或更大库。

| 场景 | 样本 | 结果 min / P50 / P95 | 输入 min / P50 / P95 |
|---|---:|---:|---:|
| 首次深处命中 | 1 | 222.20 / 222.20 / 222.20 | 7.00 / 7.00 / 7.00 |
| 同名结果 | 12 | 212.70 / 215.30 / 221.70 | 4.40 / 7.40 / 13.60 |
| 正文深处 | 12 | 210.90 / 216.10 / 223.90 | 4.77 / 7.40 / 11.30 |
| 61 命中首屏 | 12 | 214.00 / 219.80 / 226.90 | 4.50 / 7.50 / 12.70 |
| 第二页 | 12 | 31.30 / 31.80 / 38.10 | — |
| 第三页 | 12 | 24.90 / 30.90 / 31.80 | — |
| 定位第三页最旧稿 | 12 | 30.60 / 36.90 / 44.80 | — |

证据：`docs/audit/adaptive-glass-desktop-20261125182726/` 的 `performance-results.json`（原始样本、分布、设备、错误数组）、`performance-fixture.json`、`perf-*.png` 和 `close-performance.log`。性能实例正常退出；该目录中早先缺脚本的 `connect.log` 不算一次失效续验通过。

## 文件交接主题矩阵

Windows 11 独立 VM（build 22621）上的 Release WebView2。在应用「主题与纸面」实际选浅色和深色，核对 `aria-pressed`、`data-theme` 及存储偏好；分别使用 1280×900 和 760×560 CSS 视口。三组系统状态：默认外观、原生「高对比度黑色」、在辅助功能中关闭动画效果而保持普通对比度。

按 `scripts/check-library-v2-themes.mjs <manifest> app|system-contrast|system-reduced` 复现。系统状态只在隔离环境切换；通过 `connectOverCDP` 的 `noDefaults` 禁止 Playwright 注入默认媒体值，核对 WebView2 的 `forced-colors` 和 `prefers-reduced-motion`。初次高对比度尝试被 CDP 默认值覆盖，留在 `docs/audit/sidebar-v2-theme-vm-preflight/`，不计产品失败或通过。

三组各 4 个组合，合计 12/12，控制台错误 0。每个组合操作 Tab 与 Enter、检查焦点轮廓，分别打开「导入为项目副本」和「外部 Markdown 预检」再取消，检查回焦、原件字节不变、项目零笔记。证据在 `docs/audit/sidebar-v2-theme-vm/`，含主题状态 JSON、菜单／两类预检截图、Windows 设置截图证据包和正常关闭日志；应用视口变更不算物理 DPI。VM 的原主题及动画设置已还原。取消回归不代替上一轮真实写回与固定副本目标测试。

## 真人与物理环境待验

以下均未记通过，按[人工验收 M01/M03/M04](manual-acceptance.md)在独立身份和等价合成目录上补齐。当前隔离 VM 只有 `en-US` 键盘，且只有虚拟 100%（DPR 1）会话；没有真人听测、物理显示器或未被提示过的试用者。

| 项目 | 操作和预期 | 缺少条件 |
|---|---|---|
| 真实中文 IME | 用微软拼音和百度输入法在搜索框输入同名标题、深处正文词；候选窗仍开时按 Enter/Esc/方向键，应只作用于候选，不发未提交查询、不清搜索、不误切正文。再在原件正文及项目副本正文组字、取消、上屏和继续编辑，确认焦点、草稿和保存目标不跳。标准／兼容分别记录候选窗。 | 已配置中文输入法的独立桌面和可观察候选行为的操作者；CDP 录入不作替代。 |
| 读屏 | 开启 Narrator 或 NVDA；从文档库用键盘经过失效根、文件行、更多操作和两类预检，实际听是否报出角色、名称、失效或目标信息、确认与取消；确认关闭后播报返回的控件。 | 可聆听输出并判断播报是否准确、是否有遗漏的操作者；ARIA/UIA 树只作辅助。 |
| 物理 DPI | 在真实 Windows 显示器上切 100%／125%／150%，按要求重登，记录实际 `GetDpiForWindow`、DPR 与 WebView2 版本。宽／窄窗操作连接选择器、文件菜单、两类预检和 IME 候选窗，核对边缘裁切、滚动、实际点击命中和焦点。 | 可调整系统缩放的隔离物理显示器；VM、CSS 视口或浏览器缩放不作替代。 |
| 原件／副本辨识 | 不提示入口，给试用者等价的合成任务：「改磁盘原文件」与「留一份项目副本」。在编辑前让其指出保存会改哪个具体对象、另一份是否保持原样；按预检时和编辑时分别记录首次误解、误操作及求助。任一混淆先修入口／确认文案，复测后才考虑放行。 | 未被告知答案的真人试用者；脚本能断言文案和写入边界，不能测理解。 |

精简入口前的工程基线：`scripts/run-checks.ps1` 9/9 退出 0，Vitest 186 文件／1,571 项，独立集成 13 文件／139 项（`docs/audit/checks-20261125-183627-e957b6dd/`）；Edge 71 项和三项负例的记录在 `docs/audit/sidebar-v2-browser-20261125185031/`。首版待人工门槛齐备后再评估放行。
