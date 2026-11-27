# 表格联动散点图

「图示 → 从文中表格制图… → 选择表格 → 散点图」，选择横轴、纵轴，可选点大小和分组；预览后用「插入联动散点图」确认。也可以从表格编辑面板进入。图放在表下，原表头和正文保留；柱、折线、饼图的快照和联动格式不变。

- `table-scatter` 围栏中的 `version: 1` 仅保存列名。绑定同一组的上方顶层 GFM 表格；重排列仍按唯一原始表头取数。普通正文夹在中间、缺失／重复列名、非数值或空数据时显示原因，不继续展示旧图。最多 24 数据行，四列分别使用；点大小为非负数。编辑表格后自动刷新，一个正文事务插入，不直接保存。
- 复用锁定的 ECharts 6.0.0 SVG、Cherry 0.11.13 的散点大小归一化、图例分组与本地图内 SVG 下载；不复用原版 HTML 提示或远程地图加载器。分栏与阅读均可操作图例、悬停查看点，另有键盘可展开的数据明细。宿主入口、表下位置和独立围栏为已批准差异；图表不是原版所有自定义 JSON/标题配置的移植。许可证见 `public/EDITOR-THIRD-PARTY-NOTICES.txt`。
- HTML 及打印使用同一数据的离线 SVG，失败保留数据文本；Markdown／文档包保留绑定。使用代码块文本的导出格式保留当前散点数据，不承诺交互。无网络地图、雷达和热力。
- AI/MCP：UI 调用 `planTableScatter` 类型化动作；独立预览、审阅插入工具未开放。授权的 `notes_patch` 可写固定围栏，不计作专用工具覆盖。Markdown／MCP 维护者在独立信封的快照、审阅、原操作回执、冲突与取消可跨进程验收时复查；已登记能力缺口，不更改既有 v1。

## 验收

```powershell
$env:MOSAICMIND_BROWSER_NODE_MODULES = (Resolve-Path docs/audit/cherry-browser-tools/node_modules).Path
$env:MOSAICMIND_CHROMIUM = 'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'
node scripts/check-markdown-table-scatter.mjs
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/run-markdown-chart-desktop.ps1 -Scenario table-scatter -CdpPort 19972
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/run-checks.ps1
```

- 隔离 Edge 的生产夹具构建 9 项通过、页面错误 0：预览不写、局部插入、图例、悬停、真实 SVG 下载、实时取数、非法值与撤销恢复、HTML SVG 和窄窗阅读。证据 `docs/audit/markdown-table-scatter-1795689135287/`。固定版本上游证据及语法差异见[对照](../research/CHERRY_ADVANCED_TABLE_CHART_BASELINE.md)。
- 定向单测覆盖源字节保留、重排列、重复列、数值错误及文本导出。独立人工读屏、物理 DPI、真实打印和外部模型验证不以浏览器通过替代。
- 隔离桌面 Release／WebView2 复跑通过：首次 6 项、重启 4 项，控制台错误 0。标准输入经实际写作栏入口预览无写入、局部插入、SQLite 保存、阅读渲染和重启恢复。证据 `docs/audit/cherry-table-scatter-retest-20261126184415/`。原通用表格 `chart` 案例在进入制图前的兼容输入暂存断言失败；另一次兼容输入夹具出现重复表格行。未把标准输入专项当成这两条路径通过。
- 工程检查：写作契约、能力清单、类型、lint、集成 139 项、生产构建和两个 Worker 通过，见 `docs/audit/checks-20261126-183508-43b5f280/`。该轮前端组织筛选一项超时，独立全量重跑 1592 项通过，见 `docs/audit/cherry-gap-2026-11-26/scatter-unit-rerun.log`。无原生代码改动，未重跑 Rust lib 全量；已在隔离桌面重新构建无安装包 Release。
- 图内 ECharts 图例、悬停和 SVG 工具按原版使用指针；键盘可完成制图、插入和读取数据明细。不要把数据明细等同于图内控件的完整键盘验收。
