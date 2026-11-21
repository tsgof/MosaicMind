# T03 · 单元格原位编辑：Cherry 对照与验收

2026-11-21 · **原位编辑及单元格视觉换行已接入。** 现有可视表格面板、矩形多格粘贴和 `markdown_table_v1` 不变。

## 固定基准与复现

- Tencent Cherry Markdown **基础库 0.11.13**，原 npm 产物对应 `3a5868d51ce28634cafbf4259e4ff6e3eb36fb57`；`zh_CN`、`editor.defaultModel=edit&preview`、默认 `enablePreviewerBubble=true`。同一合成夹具在浅色 1200×760、深色 760×560 和 `previewOnly` 验证，不是 Cherry 桌面或 Milkdown。
- `toolbars/PreviewerBubble.js` 把直接命中 `TD`／`TH` 的点击分派到 `utils/tableContentHandler.js`；`$drawEditor` 创建原 `div > textarea`，`$setInputOffset`／`$updateEditorPosition` 按单元格四边及字体、对齐、行高、内边距定位。边框等来自 `sass/previewer.scss`；文件许可证 Apache-2.0。生产提取 `div > textarea`、贴格几何规则与样式，登记 Apache-2.0 声明，不加载上游寻址或逐次写回。
- 探针复用固定 tarball 哈希及进程身份检查，只在独立 Edge profile、合成正文及本机回环中运行，不打开真实笔记库。

```powershell
npm pack cherry-markdown@0.11.13 --pack-destination docs/audit
node scripts/check-cherry-table-cell-upstream.mjs docs/audit/cherry-markdown-0.11.13.tgz
node scripts/check-cherry-workbench.mjs --tables-only --table-cell-baseline
npm test -- src/editor/markdownTables.test.ts src/editor/cherry/markdownTables.test.tsx src/application/service.test.ts
```

## 动作对照

| 上游动作／实际结果 | MosaicMind 当前结果 | 证据与状态 |
|---|---|---|
| 点击表头／正文格，原位出现贴格 `textarea` 并聚焦，继承字号、字体、对齐；直接点击 `strong` 不打开，点格边可编辑原 Markdown | 同样贴格显示，点击格本身打开；Tab 进入表格，方向键移到目标，Enter 或 F2 也可打开。链接、行列菜单和整表面板不被接管 | 上游 `01`、`06–08`；本地 `t03-inline-light`、几何和键盘断言。界面已对照 |
| 每次按键释放就改正文；Esc 不退出也不回滚；点外部移除输入框、已写内容仍在 | 按确认的适配先暂存，Ctrl+Enter／✓ 应用一次，Esc／× 取消回焦。点击外面不应用，未应用内容阻止保存、切文档、切换显示方式和正常关闭 | 上游 `02–05`；本地暂存／焦点／保存与模式守卫、故障注入、桌面一次撤销。已批准差异 |
| 两张相同表能定位第二张，但 `甲\|乙` 只读到 `甲\`，继续输入会破坏该行 | 从已解析的固定表格/格索引读取完整原文，沿既有 `set_cell` 保留合法反引号及转义；同格外部修改能让原输入失效，不覆盖外部修改 | 上游 `12–13`；本地重复表、转义、MCP 幂等与冲突。未复制上游错误 |
| `上<br>下` 在覆盖框及预览中是真换行；Enter 写入 `<br>` 并可往返 | 相同结构的覆盖层可编辑实际换行。Enter 与多行纯文本粘贴仍只暂存；显式应用后以 `<br>` 写回同一物理行，分栏及阅读可见，并能重新打开多行编辑 | 上游 `09–11`；本地同夹具的粘贴、暂存、预览、重开与一次撤销，及隔离桌面保存/重启通过 |
| 深色窄窗可打开，滚出视口隐藏、滚回恢复；纯预览不启用 | 覆盖层随滚动、容器与窗口尺寸移动；滚出时暂存挂起，可点击返回或取消。快照失效时保留只读文本可复制、不能提交。只在可写分栏启用 | 上游 `14–17`；本地滚动、重排、深色、兼容输入、陈旧快照与阅读负例 |

## 换行格式与安全边界

- 只有 GFM 表格内解析为独立 HTML token 的精确 `<br>` 转成派生硬换行；不解析任意 HTML、不更改 Markdown 预览白名单。代码跨度、转义或实体中的 `<br>`、带属性和其他拼法、表格之外的 HTML 均不走此规则。应用时若暂存换行落在代码、链接地址、转义等无法呈现的位置，保留暂存并报错，不静默变成字面标记。
- 只在可写分栏编辑；源码与整表面板继续显示原标记。单格应用沿原有 `set_cell`，编码后仍限 8192 个 UTF-16 单元。外部保持原有工具 `markdown_table_v1`，给单物理行的值（用 `<br>` 表示换行），不传 LF、不读本地浮层或剪贴板。沿用 `note.table_cell_ui.stage` 的例外。
- HTML 和 PDF 排版输入走同一安全预览树；DOCX 用 WordprocessingML 的 `w:br`。已验证样例 HTML、PDF 排版输入及 DOCX 包内部结构；未验证实际 PDF 文件排版或真人使用 Word 的结果。

## 宿主契约

仅支持顶层 GFM 的明确单元格。沿 `markdown_table_v1` 的 `set_cell` planner、原字节范围与宿主补丁。现有行为允许规范化被编辑表格自身的边框与分隔行，不能据此声称同表所有物理空白不变；表外和重复表的其他实例保持原样。与已有可视面板共享 `holdDocumentEdit`；失效或外部并发后允许复制或显式取消，不自动重定位。按现有能力提供 `markdown_tables_v1`／`notes_read` 查询、`markdown_table_v1` 写入及原操作回执。未读出窗口中的未应用文字、不允许外部点击或改变焦点；例外见 `note.table_cell_ui.stage`。未更改冻结 schema 或迁移。

## 复现与最近证据

```powershell
node scripts/check-cherry-workbench.mjs --tables-only --table-cell-only
node scripts/check-cherry-workbench.mjs --tables-only --table-cell-only --table-cell-pending-negative
powershell -ExecutionPolicy Bypass -File scripts/run-markdown-chart-desktop.ps1 -Scenario table-cell
```

**视觉换行增量**（本轮使用同一重复表夹具）：

- 固定上游 17 条观察：`docs/audit/cherry-table-cell-upstream-1795247175326/`，查看 `09–11`。本地 28 项通过、控制台错误 0：`docs/audit/cherry-workbench-1795247753641/`（`t03-staged-three-lines.png`、`t03-applied-three-lines.png`、`t03-clipboard-staged.png`）。原位入口禁用对照 11 项、表格回归 42 项分别见 `cherry-workbench-1795247602976/`、`cherry-workbench-1795247610452/`；待应用保护关闭后的负例在预期断言失败，见 `cherry-workbench-1795247762182/failure.json`。
- 独立 WebView2 Release 9 项及正常重启 4 项通过，控制台错误 0。验证真实 SQLite 保存、一次撤销/重做、正常关闭后重开仍有换行。证据 `docs/audit/cherry-table-cell-desktop-20261121155344/`。首轮脚本误用可见状态等待没有盒子的 `<br>`，已改为结构断言并以新 appId 重跑。
- 前端全量 157 文件、1407 项通过，TypeScript、lint、MCP 清单、生产构建通过。11 个非 PDF 格式渲染回归通过，`docs/audit/markdown-format-render-1795247699749/`；专项覆盖真实代码跨度、CRLF、原始表外字节、8192 限制、冻结工具拒绝 LF、HTML/DOCX/PDF 排版输入。
- 仍待真人中文 IME、读屏、物理 DPI、宽表专门横向滚动、系统 WebView2 剪贴板及真实跨进程模型验收；没有把合成 composition 或浏览器粘贴计作原生人工验证。

**此前单行阶段（历史证据）**：

- 上游 17 条观察、控制台错误 0，`docs/audit/cherry-table-cell-upstream-1795185811553/`，转义缺陷此前单独复现 `cherry-table-cell-upstream-1795185515457/`。基线同夹具 11 项（原实现 `cherry-workbench-1795185652514/`；本轮基线只在独立浏览器关原位入口重放：`cherry-workbench-1795230115611/`）。
- 生产浏览器 21 项、既有表格回归 42 项通过，控制台错误 0。见 `docs/audit/cherry-workbench-1795230092201/` 和 `docs/audit/cherry-workbench-1795229865701/`。仅在隔离浏览器移除待应用保护后，负例按预期在禁止切模式断言失败，见 `docs/audit/cherry-workbench-1795230104016/failure.json`。
- 独立 WebView2 Release 9 项（含键盘、撤销/重做及实际 SQLite 保存）及重启 4 项通过，控制台错误 0，两次正常关闭。首轮测试启动器定位「新建笔记」不唯一，修正后使用全新 appId；最终证据 `docs/audit/cherry-table-cell-desktop-20261121110006/`。
- 前端全套 149 文件、1337 项通过，类型、lint、MCP 清单、生产构建通过。原始日志 `docs/audit/t03-engineering-20261121110054/npm-test.log`。未改 Rust／原生 schema；本轮原生检查为隔离 Release。
- 真人中文候选、真实读屏、物理 DPI、专门宽表横向滚动及新功能实际跨进程模型会话仍未验。该阶段未包含 DOCX/PDF 表格换行；不作为完整发布验收。
