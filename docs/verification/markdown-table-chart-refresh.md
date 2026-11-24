# 按当前表格重新生成图表

2026-11-22 · 工作台已接入；隔离浏览器已验，不是原生桌面发布验收。

在「图示 → 从文中表格制图…」选择顶层 GFM 表格，或从该表的可视编辑面板打开制图。先应用待提交的单元格改动；图表不会随之自动更新。如果表格紧接着已有普通数据图表，在「图表位置」选择带行号的「替换」，再选图表类型、类别列和数值列。只有新旧图均成功渲染、且正文仍是预览时的同一会话与版本，才可以「确认替换图表」。相同结果提示无需替换；关闭面板不写入。

- 候选限于紧接该表、符合现有生成格式的连续顶层 Mermaid 柱图、折线图或饼图。行号用于区分重复图表。遇到其他正文块或自定义图表即停止查找。不把相邻关系当成来源证明；本动作不创建持久绑定，也不改带额外标题、指令、元数据、非标准围栏或混合换行的图表。
- 显式确认只补丁选定围栏的正文；表格、围栏头尾、原换行及周边内容不变。与插入共用数据校验、Mermaid 本机渲染和编辑器写回；一次撤销只恢复该图，不撤销已应用的表格修改，不主动保存。
- 对照 Cherry 的可选 ECharts 插件和独立 Milkdown 联动方案，宿主只做本机一次性重生成。未新增依赖、外发、图表格式或专用 MCP 写工具；授权 `notes_patch` 的边界不变。

## 复现

```powershell
$env:MOSAICMIND_BROWSER_NODE_MODULES = (Resolve-Path docs/audit/cherry-browser-tools/node_modules).Path
$env:MOSAICMIND_CHROMIUM = 'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'
node scripts/check-markdown-table-chart-refresh.mjs
node scripts/check-markdown-table-chart-refresh.mjs --negative-identical-previews
node scripts/check-cherry-workbench.mjs --tables-only
node scripts/check-cherry-workbench.mjs --writing-prototype
npm test
npm run test:integration
npm run test:markdown-format-render
npm run typecheck
npm run lint
npm run build
python scripts/mcp-capabilities.py --check
```

- 重生成浏览器 **8 项**，控制台错误 **0**。覆盖显式目标、无变化、可区分的新旧渲染、500px 窄窗、取消、过期、正文局部替换、一次撤销以及同会话先应用表格修改。证据 `docs/audit/markdown-table-chart-refresh-1795353727006/`；负对照用同一张图替换两幅预览，应因像素差为 0 被拒绝。
- 原表格与图表专项 **42 项**、写作栏专项 **49 项**通过：`docs/audit/cherry-workbench-1795353743330/`、`docs/audit/cherry-workbench-1795353760777/`。防护测试覆盖自定义图表、非相邻或重复图表、异形围栏、混合换行及安全的 CRLF 局部替换。
- 全量测试 **1,456 项**、集成 **132 项**、类型、lint、生产构建、格式渲染和能力矩阵通过。工程日志及像素负对照 `docs/audit/chart-refresh-final-20261122212143/`。
- 未补跑原生 Tauri/WebView2 隔离库、读屏和物理 DPI；不从旧版插入专项继承这次新动作的桌面验收结论。
