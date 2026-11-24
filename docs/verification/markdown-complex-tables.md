# T06 · 复杂表格可视化编辑

## 用户操作

- 可写分栏点击正文/引用/脚注定义中的单元格，沿用 T03 贴格输入框；Ctrl+Enter 应用，Esc 取消。脚注浮层仍为只读。引用、脚注仅开放单格与合并布局操作，结构调整走源码。
- 「行列操作」中拖选矩形，或设置选区起点后选终点；也可在单元格间用 Shift+方向键扩选再打开菜单。横、纵和矩形合并，不能跨表头/表体或切进局部已有跨度。非空格先逐项预览，确认后才隐藏。拆分不丢数据；键盘可完成核心路径。
- 普通表格结构操作重映射不受影响的合并范围；切断合并区或覆盖其数据时，菜单与表格面板要求另选「拆分后继续」。拖动从单格边界定位，如需拆分用菜单继续。完整网格面板和图表仍读取未展开的格值。
- 对符合语法的顶层 TAPD 段落，在分栏查看「导入 TAPD 表格」。展示转换前文本、转换后网格和范围，确认后一次写回。仅转换矩形、可精确分隔的输入；不支持不规则交叉合并、转义分隔符及原始 HTML。无表头时补空 GFM 表头；旧文档不自动转换。

## 持久格式与导出

普通 GFM 保留全部数据。紧邻表格、同一解析容器的 `mosaicmind:table-layout` 注释仅记录 v1、表格精确源码指纹（统一 LF 后 SHA-256）及合并范围。不按 DOM 顺序寻址。范围超限、重叠或指纹失配时显示全网格；可显式移除失配注释，也可在可写分栏的「行列操作 → 重新绑定合并布局」核对后重绑。同一容器内紧邻的 v1 标记才能恢复；按旧坐标显示目前的左上格与将隐藏的非空值，不尝试跟踪移动的行列。范围无效、标记损坏或快照过期时不写入；成功仅更新标记，一次撤销。无数据库迁移，无任意 HTML 渲染。覆盖格仍在源文、复制源码和原始 Markdown 中。

导出默认平铺；「Markdown（平铺表格）」只移除本布局标记。HTML/PDF/DOCX 版式导出可显式选择保留合并，界面明确提醒被覆盖值不显示。HTML 与 PDF 排版共用安全派生树；DOCX 沿现有 docx 库生成 `gridSpan` / `vMerge`。跨系统打开原文时，不识别标记的 GFM 工具仍有全部格值。

## 对标与 AI/MCP

| Cherry 固定基线 | MosaicMind | 状态与证据 |
|---|---|---|
| 引用与 Cherry 脚注表格在分栏显示贴格输入 | 复用 T03 输入结构与已批准的显式应用行为，脚注使用本产品的 GFM 容器定位 | [上游复现](../research/CHERRY_BACKLOG_TABLES.md#复杂表格上游复现2026-11-23)，本地专项 |
| 可选 TAPD 自动跨度，无手动合并编辑 UI | 原有行列菜单新增可逆手动范围合并；TAPD 显式兼容转换，不复制原厂按键写回或不规则跨度 | 用户已确认的宿主方案；不是原版手动合并对齐 |

`markdown_complex_tables_v1` 读取固定草稿及分页网格/范围摘要；`markdown_complex_table_edit_v1` 写入单格、合并（仅空覆盖格）、拆分、丢弃失配布局与显式 TAPD 转换。复用 `notes_read` / `notes_patch` 授权、操作回执和取消；不改变旧工具 schema 和 `scope_get.actions`。没有接入可由外部任务发起再等待人工批准的持久流程，覆盖非空值必须在工作台操作；重绑同样必须由用户在工作台核对，未扩充冻结工具。负责人为 Markdown/MCP 维护者，独立确认契约接入时复查。版式导出仍用可信桌面对话框，责任与复查见[导出专项](markdown-conversion-export.md)。

## 复现

```powershell
$env:MOSAICMIND_BROWSER_NODE_MODULES = (Resolve-Path docs/audit/cherry-browser-tools/node_modules).Path
node scripts/check-cherry-complex-tables-upstream.mjs docs/audit/cherry-markdown-0.11.13.tgz
node scripts/check-cherry-workbench.mjs --tables-only --complex-tables-only
node scripts/check-cherry-workbench.mjs --tables-only
npm run test:markdown-format-render
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/run-markdown-chart-desktop.ps1 -Scenario complex-tables -CdpPort 19929
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/run-checks.ps1
```

自动化使用独立身份和合成文档，不触碰现用安装、系统剪贴板或真实笔记。人工 IME、读屏、真实模型、实际 Word 布局及实际复杂表格 PDF 分页需要单独验收。


## 2026-11-23 验收证据

- 固定上游：8 条观察、错误 0，`docs/audit/cherry-complex-tables-upstream-1795416435374/`。本地隔离 Edge：复杂表格 14 项、顶层回归 42 项、原位单格回归 28 项，错误 0。见 `docs/audit/cherry-workbench-1795418469787/`、`cherry-workbench-1795418488484/`、`cherry-workbench-1795418792999/`。禁用原位待应用保护的破坏注入在「切换显示方式」断言被拒绝，见 `cherry-workbench-1795418807660/failure.json`。
- 隔离 Release/WebView2：14 项（含真实 MCP SDK、stdio、管道、未授权负例、同步、重复原回执、过期新操作拒绝）和正常重启 6 项通过，WebView 错误 0。核对 PID/EXE/启动时间/appId/数据库路径；从 SQLite 回读准确原文；重启后拆分并撤销。证据：`docs/audit/cherry-complex-tables-desktop-20261123152034/`。首轮原生探针误拿兼容输入 textarea 的活动行作全文，改用同一编辑器状态的完整源码重跑，未把失败轮计为通过。
- 工程全量 11 项通过：前端 179 文件 / 1551 用例，集成 10 文件 / 132 用例，Rust 114 用例；类型、lint、MCP 能力矩阵、写作契约、生产构建、两个 Worker 及 Release 构建通过。证据 `docs/audit/checks-20261123-152141-61b20e8c/`。非 PDF 格式 12 项通过，`docs/audit/markdown-format-render-1795418690053/`；专项测试验证合并 HTML、PDF 排版输入及 DOCX 内部 `gridSpan` / `vMerge`。
- 未通过机验覆盖：实际合并表格 PDF 的系统另存与跨页排版、手动 Word/读屏/真实中文 IME、高对比/物理 DPI 和真实模型。非空合并的外部待确认任务及版式导出的 MCP 入口仍未开放，不计覆盖完成。


### 失配重绑增量

- Edge 复杂表格 18 项通过（含键盘打开、核对、取消、确认及一次撤销）；深色窄分栏截图：`docs/audit/cherry-workbench-1795420163359/complex-rebind-review-dark.png`。规划器覆盖顶层、引用与脚注 CRLF 原文保留，并拒绝越界、未知版本和非相邻标记。
- 隔离 Release/WebView2 与真实 SDK、正常重启及重绑 SQLite 回读通过，`docs/audit/cherry-complex-tables-desktop-20261123155018/`。首轮重启探针误用兼容输入活动区替换全文；已改为对实际文档状态做单格源码编辑，并用新 appId 重跑。
- 工程默认 9 项及非 PDF 格式 12 项通过，`docs/audit/checks-20261123-155146-1505140b/`、`docs/audit/markdown-format-render-1795420455370/`。本轮无原生代码变动，未重跑 Rust 全量；实际读屏／输入法仍待人工复验。
