# T05 · 列表项就地改字：Cherry 对照与验收

**2026-11-21 · 已接入。** 在可写分栏，点击普通、编号或任务列表的顶层单行纯文字；键盘可用 Tab 聚焦，Enter/F2 激活。Ctrl+Enter 或「应用列表修改」提交，Esc 或「取消列表编辑」取消。点开别处不提交，普通 Enter 不续项。复杂项仍用源码，原有链接和任务勾选入口不变。

## 固定基准与动作对照

Cherry Markdown 基础库 0.11.13，固定提交 `3a5868d51ce28634cafbf4259e4ff6e3eb36fb57`；不是 Cherry 桌面或 Milkdown。上游分派在 `toolbars/PreviewerBubble.js`，写回在 `utils/listContentHandler.js`，两文件为 Apache-2.0。本功能复用生产的 Markdown AST 和正文事务，不引入上游生产代码、依赖、DOM→HTML→Markdown 转换或按列表 DOM 顺序写回。同一夹具在浅色 1200×760、深色 760×560、纯预览对照。

| 上游实际动作 → 结果 | MosaicMind 入口／结果 | 证据与状态 |
|---|---|---|
| 点 `LI > P` → 段落本身变为 `contenteditable` 并聚焦，不开弹层 | 同位置的文字节点原位编辑，列表标记和任务复选框留在编辑节点外；Tab 后可用 Enter/F2 | 上游 `01/13`，本地 `t05-01/02/05`；原位入口已对照，键盘入口为无障碍适配 |
| 输入只改预览；Esc 不退出；点标题失焦写回 | 暂存不写正文；显式应用，Esc 取消并将焦点还给同一项；保留可见的应用／取消按钮。未应用的改动阻止本地保存、模式或文档切换、正常关闭 | 上游 `02–04`，本地 `t05-02–04`；已批准差异 |
| Enter 在列表新增空项并结束；嵌套、多段段落可触发；第二段的源码选区实际落在第一段 | 不续项、不跨项；带格式、引用、嵌套、多段或多行仍走源码 | 上游 `05/08–12`，本地正负例；已批准首期范围 |
| 已勾选任务和编号可改字；夹具写回分别吃掉任务标记后空格、合并编号行 | 以固定原文、UTF-16 范围和快照只替换文字，任务状态和编号等标记不动；重复文本不会写错项 | 上游 `06/06b/07/07b`，本地 planner、浏览器和 SDK；未复制上游写回错误 |
| 纯预览不激活 | 阅读、只读、非分栏不开放写入口，引用内列表同样不激活 | 上游 `12/14`，本地 `t05-07`；已对照 |

## 宿主与 AI/MCP 契约

- `planMarkdownListText` 校验原文、位置及前后结构，仅生成一个局部补丁；空白项、多行、会创建结构的输入和过期快照不写。固定活动会话、正文、版本及 revision；通过现有编辑器事务提交，而非直接写存储。应用后一次撤销还原原文。并发修改不重定位，旧的未提交文字保留为可复制的只读内容，显式取消后可重新编辑。
- 新版 `markdown_list_text_query_v1` 定位活动快照中的合格列表项，`markdown_list_text_set_v1` 接收明确原文和替换文字；查询需 `read + draft_read`，替换还需 `edit`。沿 `notes_patch` 和原 `operationId`、`operations_get/cancel/retry`，不自动保存或操作本地焦点，不读取未应用文字。任务勾选仍用原工具；增加或删除整项沿授权 `notes_patch`。冻结 schema 不变；[覆盖矩阵](../mcp/capabilities.csv)登记权限、暂存例外和待验范围。

## 复现与证据

```powershell
node scripts/check-cherry-list-inline-upstream.mjs docs/audit/cherry-markdown-0.11.13.tgz
$env:MOSAICMIND_BROWSER_NODE_MODULES='docs/audit/cherry-browser-tools/node_modules'
node scripts/check-cherry-workbench.mjs --list-text-only
npm test -- src/application/markdownListText.test.ts src/application/markdownListTextTool.test.ts src/application/service.test.ts
powershell -ExecutionPolicy Bypass -File scripts/run-markdown-chart-desktop.ps1 -Scenario list-text
```

- 上游 **16 项观测，控制台错误 0**：`docs/audit/cherry-list-inline-upstream-1795239778764/`。固定 npm tarball 哈希、独立 Edge profile、合成正文。
- 工程：全量 **154 文件／1,376 项通过**（`npm test -- --maxWorkers=4`），Lint、类型检查、生成矩阵及 Release 构建通过。专项覆盖 LF/CRLF、重复项、Unicode、任务与编号标记、结构负例及 MCP 授权、取消、冲突和原操作回执。
- MosaicMind 隔离 Edge **31 项通过，控制台错误 0**：`docs/audit/cherry-workbench-1795240219611/`。涵盖鼠标、键盘、两种输入模式、窄窗、强制颜色／减少动效、候选保护、独立任务勾选、并发和精确撤销。CDP composition 是浏览器事件验收，不等于真人使用 Windows 中文候选。
- Windows 隔离 Release：首轮 **38 项原生/SDK 检查**通过，关窗保护、WebView2 一次撤销、同 EXE stdio/named-pipe、实际 SQLite 已核。首轮重启脚本误等待了已被夹具替换的表格标记；修正探针后，以同一合成 EXE／库重启，**5 项通过**，精确原文及勾选状态恢复。证据：`docs/audit/cherry-list-text-desktop-20261121134218/`。
- 真人 Windows 中文 IME、读屏和完整模型会话仍待验；不以浏览器合成场景替代人工发布验收。
