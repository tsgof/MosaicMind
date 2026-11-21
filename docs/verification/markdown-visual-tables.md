# Markdown 可视表格（2026-11-12）

本轮属于 D43 增量，不解除 T14 发布阻断；当前实现与限制如下。

## 入口与行为

- 编辑器工具栏“表格”，或分栏预览中顶层表格的“编辑表格”，打开非模态可视面板。光标所在表格优先；多表格可通过选择器定位。阅读预览/只读时可查看，不能修改。
- 支持表头和正文单元格的行内 Markdown、上/下插入行、左/右插入列、删除行列、默认/左/中/右对齐、按列排序、矩形多格粘贴和删除表格。表头固定，不允许删除最后一列；单元格不支持物理换行；[分栏原位编辑](markdown-table-cell-inline.md)可用 `<br>` 表示视觉换行。
- 改动先保留在面板，点击“应用到正文”或 Ctrl+Enter 后，一张表对应一次原文补丁、一次撤销。Tab/Shift+Tab 遵循原生表单焦点；标准/兼容输入共用同一 Cherry/CodeMirror 实例和历史。
- 未应用修改阻止保存、文档导航、历史/草稿恢复和正常窗口关闭；必须显式应用或放弃。关闭面板需明确放弃，外部改文保持面板值并拒绝过期应用；文档切换和窗口关闭不会静默丢弃。
- IME 组合期不应用/改结构/关闭，不截获候选键；原生 input 保留组合草稿。普通弹窗、只读、冻结、关闭及会话不匹配仍由原 adapter 拒绝写入。自动保存仅保存已应用的权威原文；未应用面板值不属于已保存正文或崩溃恢复快照。

## 原文与实现边界

`content.source` 仍是唯一权威。查询直接复用生产 `analyzeMarkdown(source, 'references')` 的 GFM AST 源位置；只提取单元格原始片段，不把 AST stringify 回正文。结构或单元格修改局部规范化边框和分隔行；纯排序保留表头、分隔行及原始数据行；表格外 BOM、LF/CRLF、Unicode、空格与未知扩展原样保留。literal pipe 按 GFM 转义，已有转义、代码 span 和格式标记保留。

支持顶层 GFM 表格，原文及应用后的文档不超过 262144 UTF-16 单元，最多 100 行（含表头）/32 列/2000 格，单次最多512步、单格输入8192单元。缺格可补齐；多余格不丢弃，拒绝结构修改。引用、列表、directive 内的嵌套表格、合并单元格、跨物理行的单元格、拖拽尺寸及超限文档继续使用源码入口，没有登记为实现。

复用项目既有 unified **11.0.5** / remark-gfm **4.0.1**（MIT），Cherry 固定来源与 Apache-2.0 声明不变；无新增依赖或复制整套 Cherry Vue/Milkdown 表格引擎。宿主只实现原文补丁及原生表单适配，避免引入第二正文模型。

## AI/MCP

- `markdown_tables_v1`：沿授权 `notes_read` 分页读取固定 revision/session/localVersion，返回快照绑定 ID、原文起止、行列数、对齐和可编辑性；不返回单元格正文。64项摘要分页；中途撤权、取消或版本变化不返回混合表格结果。
- `markdown_table_v1`：同一 planner，动作按顺序应用为一次 `notes_patch`。原 operationId 幂等，原任务查询/取消/重试继续 `operations_get/cancel/retry`，不是另建任务或另存正文。插入新表复用 `markdown_format_v1` 的 `table`。
- UI 可视修改直接使用原 adapter；外部工具通过原应用服务授权和持久任务。v1 旧命令/格式/颜色/外观描述符未扩枚举；两个表格工具拥有独立 schema/黄金测试。能力矩阵如实保留 partial。

## 验证与复现

- 前端全量 **1128/1128**，最终包含预览/服务/挂载 adapter 的相关子集 **99/99**；Rust **107/107**。类型、lint、集成129项、生产构建、两个 Worker 与 Release 通过。应用后保留当前单元格行列选择，不重置到表头；预览缓存按钮仅绑定回调/原文偏移/版本，避免闭包持有完整解析结果。
- 首轮 Full 的既有 `CanvasView` 连接选择用例失败；单跑10项通过，随后全量1128项通过。未放宽断言或修改画布实现；首轮失败日志保留。
- 完整 Edge **263项**，最终聚焦表格 **30项/控制台0错误**：单元格/结构、键盘、焦点与对齐、源码与预览、双输入、主题/560px窄容器、单次撤销重做、待应用保护及 MCP 幂等/冲突同步。
- 最终独立 appId Release/WebView2 与真实 SDK→stdio EXE→named pipe→renderer **23项**，正常关闭重启 **5项**：真实 SQLite 回读、两个工具 discovery/未授权拒绝、快照查询、修改、原回执幂等/查询/重试、UI 同步、一次撤销、过期拒绝和正常关闭保护。核实 PID/EXE/StartTime/appId/存储，且页面实际脚本路径与当前生产 bundle 一致；两次正常关闭退出，无强退。
- 独立浏览器分别注入“删除 pipe 转义”和“应用后焦点重置表头”变体，验收明确因 `literal pipe is safely escaped` 与 `apply retains the selected cell and its column alignment` 失败；生产源码及 bundle 未被修改。无注入版本再次通过，证明断言能够拒绝破坏行为。
- 原生驱动初次误查“关闭”而实际控件为“关闭面板”，改用弹窗 Escape；后续 SQLite 两次独立回读恰遇撤销/重做的自动保存切换，现从同一次匹配回读取得 ID，不跨回读拼快照。失败证据保留，没有放宽业务断言。
- 工程证据：`docs/audit/checks-20261112-160058-940ed716/`（首次 Full，前端有失败）；`checks-20261112-160456-485d0292/`（九项全通过）；`docs/audit/tables-final-tests.log`（最终全量）、`tables-final-build.log`。完整 Edge：`docs/audit/cherry-workbench-1794471260967/`；最终聚焦：`cherry-workbench-1794471643738/`。最终构建/桌面/重启：`docs/audit/tables-desktop-20261112-161410/`；初轮桌面驱动失败及通过证据在 `tables-desktop-20261112-160444/`。

正常身份交付：`output/MosaicMind-0.1.1-windows-x64-tables-20261112-161912.exe`，21,534,720 字节，SHA-256 `8B7288D493E35FA74F9C4CAC94DD4C50BC3AD1505230F1AF067172CCCFAD1EC0`。版本0.1.1、`com.mosaicmind.desktop`，未签名/安装/发布；没有启动正常身份访问真实库。最终正常与隔离构建日志、产物清单及 bundle 核验在同一桌面证据目录。

可视表格的按列暂存排序、专用 MCP 工具与隔离证据见[排序专项](markdown-table-sort.md)；矩形剪贴板和专用工具见[多格粘贴专项](markdown-table-paste.md)。

回归入口要求验证固定快照、未应用修改保护与共享原文撤销；应用后行列／对齐目标跟随当前单元格。

```powershell
npx vitest run src/editor/cherry/markdownTables.test.tsx
node scripts/check-cherry-workbench.mjs --tables-only
# 预期非零：独立浏览器注入破坏，不修改工作区源码
node scripts/check-cherry-workbench.mjs --tables-only --table-negative-control
node scripts/check-cherry-workbench.mjs --tables-only --table-focus-negative-control
# 必须是独立 appId/合成存储，脚本写入前核实 PID/EXE/StartTime/appId/路径
node scripts/check-markdown-tables-desktop.mjs <隔离身份manifest.json>
node scripts/check-markdown-tables-desktop.mjs <隔离身份manifest.json> restart
```

真人微软/百度 IME 候选窗、读屏、100行大表长期交互与真实模型会话仍待验。合成 composition 事件、SDK 和浏览器测试不替代这些人工验收；既有安装/升级/卸载及正式发布阻断保持。

## 分栏行列操作（T01）

可写分栏中的顶层 GFM 表格，指针移到行列交界线会出现高亮线和「＋」，点「＋」直接在该处分隔插入。悬停不写正文；键盘插入、删除和对齐仍可通过「行列操作」选择目标后显式执行。不删除表头，不在表头前插行，不可删最后一列。批量与暂存仍走「编辑表格」；对象面板打开时就地入口不会抢写。阅读预览、只读、候选输入、过期快照不写入。

位置来自预览源码偏移，提交前复核会话、版本和原文；分栏、面板与外部工具复用 `planMarkdownTableEdits`，不增加正文写入路径。每次确认只提交一次编辑器事务，表外不重排，支持一次撤销。交互借鉴清单固定的 Cherry 事件分派；没有引入上游代码或运行时依赖。AI/MCP 仍用 `markdown_tables_v1` 查询、`markdown_table_v1` 写入并查询原回执，参数和授权未变。行列选中、滚动及焦点是本地 UI 状态，不新增模拟界面工具；外部调用用固定快照参数表达目标，产品负责人在确有独立窗口控制需求时复查。

```powershell
npx vitest run src/editor/cherry/markdownTables.test.tsx src/editor/markdownTables.test.ts src/application/markdownTableTool.test.ts src/application/service.test.ts
$env:MOSAICMIND_BROWSER_NODE_MODULES = "$PWD/docs/audit/browser-runtime/node_modules"
node scripts/check-cherry-workbench.mjs --table-actions-only
# 预期非零：隔离浏览器移除快照防护，必须被同长度外部修改用例抓住。
node scripts/check-cherry-workbench.mjs --table-actions-only --table-actions-negative-control
# 预期非零：注入错误的边线行号，必须被精确插入位置断言抓住。
node scripts/check-cherry-workbench.mjs --table-actions-only --table-edge-negative-control
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/run-markdown-chart-desktop.ps1 -Scenario table-actions
```

全量 Vitest 1327 项通过，类型、lint 和生产构建通过。隔离 Edge T01 26 项、原表格回归 42 项均通过，控制台无错误；三个负向注入均在目标断言失败。覆盖两张同文表、精确 CRLF 撤销、键盘与焦点、双输入、560 px 宽表、浅深色、模拟强制颜色/减少动效、暂存保护与过期拒绝。浏览器截图与结果见 `docs/audit/cherry-workbench-1795166918731/`，日志见 `docs/audit/t01-checks/`。独立 appId 的 Release/WebView2 + 真实 SDK/stdio 共 34 项，正常关闭重启 5 项通过。覆盖就地对齐、精确撤销/重做、焦点返回、SQLite 回读，以及原工具权限、过期、幂等、待应用保护；两次退出均无强退。证据见 `docs/audit/cherry-table-actions-desktop-20261120173000/`；前两轮定位器失败保留，未降低业务断言。

完整 Cherry 浏览器套件复跑仍在阅读增强的局部模糊像素阈值断言失败（29.44 → 19.24），见 `docs/audit/t01-checks/cherry-workbench-full.log`；不记作全套通过。真实 IME 候选窗、读屏、长时大表和正式发布仍需人工或发布环境验收。

交界线入口复验：全量 Vitest 1327 项、T01 隔离 Edge 37 项、原表格 42 项、独立 Release/WebView2 + SDK 37 项和重启 5 项均通过，类型、lint 和生产构建通过。覆盖直接插行/列、表头上边不插入、重复表精确定位、一次撤销、窄栏横滚、高对比和暂存保护；错误行下标和过期快照注入均在对应断言失败（预期）。截图和结果见 `docs/audit/cherry-workbench-1795168239604/`、`docs/audit/cherry-table-actions-desktop-20261120174934/` 与 `docs/audit/t01-edge-checks/`。本次未复跑完整 Cherry 浏览器套件；上述模糊断言、真实 IME 与读屏不记为通过。
