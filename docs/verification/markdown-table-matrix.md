# 表格联动雷达图与热力图

图示 → 从文中表格制图 → 选择源表 → 雷达图或热力图。默认第一列是对象／行名，后续列为数值；可更改和取消数值列。预览不写正文，确认在原表下插入固定 v1 绑定，一次可撤销，保存仍走当前会话。两种图与原版的 UI 对照、已确认宿主差异见[上游对照](../research/CHERRY_ADVANCED_TABLE_CHART_BASELINE.md)。

- `table-radar`：3–8 个非负数值列，轴上限按各维度数据计算，全零仍显示真实值 0。`table-heatmap`：1–12 个数值列，允许负值。两者最多 24 行，表头和行名须唯一；空值、无效值及丢失列明确报错，不用 0 代替。
- 围栏只记录列名，不保存派生图。重排列仍按绑定解析，同一组下方可存在多种联动图；不改前后正文、分隔符或散点和柱线饼格式。分栏和阅读可查看图、操作相关图例／色标和下载 SVG；两种图都提供键盘可展开的数据明细，不把它算作 ECharts 图内控件的键盘覆盖。
- 复用 ECharts 6.0.0 SVG 和 Cherry 0.11.13 的图面、选中及色标选项；不注入 HTML 提示，不联网。具体改动和许可证见 `public/MATRIX-CHART-NOTICE.txt`。HTML 和打印渲染静态 SVG，失败保留文本；文本型导出显示数据，Markdown／文档包保留围栏。
- 地图同在制图入口，使用独立的[受管导入、联动与验收](markdown-table-map.md)，不复用热力图的矩阵语义。
- **AI/MCP 缺口**：预览及补丁规划复用 `planMatrixChart`，暂不提供专用外部工具。替代入口为写作栏与授权范围内的 `notes_patch` 固定围栏（不等于专用预览或审阅）。负责人：Markdown／MCP 维护者；独立版本契约、固定活动快照、权限、撤销及原操作回执可共同验证后复查，不扩展冻结 v1。

## 验收命令

```powershell
$env:MOSAICMIND_BROWSER_NODE_MODULES = (Resolve-Path docs/audit/cherry-browser-tools/node_modules).Path
$env:MOSAICMIND_CHROMIUM = 'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'
node scripts/check-markdown-table-matrix.mjs
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/run-markdown-chart-desktop.ps1 -Scenario table-matrix -CdpPort 19974
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/run-checks.ps1
```

浏览器验收、工程检查及隔离桌面分别记录。原版截图不能代替产品验收；物理 DPI、真实打印、读屏、兼容输入及 AI/MCP 不由标准输入夹具覆盖。

## 2026-11-26 验收记录

- 固定 Chrome 引擎的隔离 Edge：7 组通过，页面及控制台错误 0。通过写作栏操作两种图，验证雷达图例、热力悬停／选中／拖色标、两份实际 SVG、CRLF 和源表无改写、源表改值、无效值／撤销、HTML 静态图、窄窗阅读、浅色切换和高对比下键盘展开数据。证据 `docs/audit/markdown-table-matrix-1795697730979/`。
- 独立 appId 的 Release／WebView2：首次 8 项、重启 4 项通过，控制台错误 0。标准输入模式从写作栏预览和插入，两种围栏按原保存协议写入合成笔记，重启后阅读均可重绘。证据 `docs/audit/cherry-table-matrix-desktop-20261126204943/`。
- 工程检查 9 项通过，含 1,602 项前端测试、139 项仓储集成及两个 Worker，见 `docs/audit/checks-20261126-204852-cdbc6aeb/`。合成地图覆盖无效几何、容量、区域名与零值区分及两份地图离屏 SVG 隔离；未做本地／URL 导入与地图产品链验收。无 Rust 源码改动，未另跑 Rust lib 全量；隔离 Release 已重新构建。
