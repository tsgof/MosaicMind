# 表格与图表实时联动

在「图示 → 从文中表格制图…」中选择顶层 GFM 表格，或从表格编辑面板打开制图。将「更新方式」选择为「实时联动」，选择柱图、折线图或饼图和两列，预览后点「插入联动图表」。直接编辑 Markdown 表格，或在表格编辑面板点「应用到正文」，都会使图表随当前正文更新。独立快照仍是默认值；旧图表不自动转换。

- 关联保存在 `table-chart` 围栏中，只保存版本、图表类型和两个表头，不保存数据副本。它按位置关联前一组顶层表格：表格与联动块之间可有其他图表块，但不能插入普通正文。搬移时应将表格与联动块一并移动；若单独移到另一张具有同名表头的表后，会按新位置取数。列按原始表头匹配，重排列不需要重新绑定；所选表头须非空、不重复、最多 128 字。
- 使用和快照相同的本机 Mermaid 渲染及类别、数字和 1–24 数据行限制。文档限 262144 个 UTF-16 单元。表格缺失、表头重命名/重复或数据暂不合法时显示原因，不继续展示旧图；修正正文后自动恢复。联动是单向的，图表不会修改表格、额外保存或生成撤销记录。
- 原文 Markdown 和文档包保留配置，其他不支持该语法的 Markdown 阅读器可能将其视为普通代码围栏。HTML/打印等图形导出走现有 Mermaid 渲染路径，DOCX 等原本以文本呈现代码的格式保留当前派生内容，不导出交互绑定。需要在其他 Mermaid 阅读器中复用时，可从图表「源码」页签复制当前派生内容。
- 复用现有 GFM/snapshot 校验、预览 Worker 和 Mermaid，无新增依赖或外发。`markdown_table_chart_*_v1` 仍只承诺独立快照；已有授权 `notes_patch` 可写入普通 Markdown 中的联动围栏，遵守原会话、版本与撤销约束。专用联动规划工具待新增独立版本，不把通用补丁记作专用工具覆盖；由 Markdown/MCP 维护者在扩展制图 schema 时复查。

## 复现

```powershell
$env:MOSAICMIND_BROWSER_NODE_MODULES = (Resolve-Path docs/audit/cherry-browser-tools/node_modules).Path
$env:MOSAICMIND_CHROMIUM = 'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'
node scripts/check-markdown-table-chart-linked.mjs
node scripts/check-markdown-table-chart-refresh.mjs
node scripts/check-cherry-workbench.mjs --tables-only
npm test
npm run typecheck
npm run lint
npm run build
```

- 联动浏览器 6 项、重生成 8 项、原表格工作台 42 项均通过，控制台错误为 0。联动覆盖选择模式与预览、插入、表格写回后的像素更新、撤销/重做、无效数据和恢复、阅读预览；对照快照像素不变。记录位于 `docs/audit/markdown-table-chart-linked-1795411573254/`。
- 单测覆盖 CRLF 与原文保留、列重排、与快照共存、失效/数据校验、HTML 树及 reStructuredText 导出。
- 全量测试、集成测试、类型、lint、生产构建、格式渲染和能力矩阵检查通过。
- 未在 Tauri/WebView2 隔离桌面复验，也未逐个手工打开所有导出格式。
