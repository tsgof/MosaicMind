# Cherry 源码块折叠与可折叠详情

2026-11-22 · **工作台已接入，隔离浏览器通过；不是桌面发布验收。**

## 源码块折叠

沿用原版 CodeMirror 折叠栏（行号左侧）、行尾 `…`、`Ctrl+Shift+[`／`]`。源码与分栏左侧支持标题、围栏代码、多行引用、有续行的列表项及 GFM 表格，标准／兼容输入共用状态。即时编辑和阅读不显示源码折叠栏；右侧预览不会因左侧折叠隐藏正文。

兼容输入仍使用原生 textarea；包含折叠标记的活动块只投影选中的行，以免盖住折叠栏，普通段落保留原来的多行输入窗。查找命中及跨折叠范围的选取会展开匹配；若删除或替换实际触及未展开源码，先展开并取消本次编辑。折叠不是文档修改，不进入撤销、保存或版本历史。

## 正文可折叠详情

从源码键入 `+++ 标题`，另起一行以 `+++` 结束；`+++- 标题` 默认展开。组内可用 `++ 标题`／`++- 标题` 增加默认收起／展开的条目。示例：

```markdown
+++ **补充材料**
这里可以放列表、代码块或其他 Markdown。

++- 查看结论
这一项默认展开。
+++
```

| 上游与验收项 | 宿主结果 |
| --- | --- |
| Cherry Markdown 0.11.13（`3a5868d51ce28634cafbf4259e4ff6e3eb36fb57`、Apache-2.0）`Editor.js` 的 CM 折叠栏 | 同一行首折叠标记、折叠后行尾 `…`；标准／兼容输入查找、全选和隐藏内容保护通过 |
| `core/hooks/Detail.js`、`sass/markdown.scss` 的原生 `details/summary` 和分组结构 | 分栏／阅读保留原生披露交互与箭头；按宿主主题和焦点可见性适配颜色。无需背景脚本或任意 HTML。仅做正文显示和语法入口，不宣称对齐 Cherry 手风琴插入／移除工具栏或所有容器嵌套语法 |
| 标题可有行内 Markdown，条目可独立展开 | 原文仍是唯一权威；阅读查找、显式目录跳转只打开目标；关闭详情不保存新正文，也不影响页面中的其他条目 |
| 导出保留所有正文 | HTML 保留披露及默认状态；打印／PDF 输入、PNG、EPUB、Word 和文本导出使用完整正文，不以当前展开状态截断。Markdown 原文仍保留定界符，不支持 Cherry 扩展的阅读器可看原文。未启用原始 HTML `<details>` |

## 复现与边界

```powershell
$env:MOSAICMIND_CHROMIUM='C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'
node scripts/check-cherry-source-fold-upstream.mjs docs/audit/cherry-markdown-0.11.13.tgz
node scripts/check-cherry-source-fold-host.mjs
node scripts/check-cherry-details.mjs docs/audit/cherry-markdown-0.11.13.tgz
npm run test:markdown-format-render
npm test
```

- 源码折叠：上游 **2** 个模式通过；工作台 **8** 个场景通过。证据 `docs/audit/cherry-source-fold-upstream-1795346697802/`、`docs/audit/cherry-source-fold-host-1795347573892/`。
- 详情：上游浅／深 **2** 个场景通过；工作台 **4** 个场景通过，包含深色窄窗、键盘、阅读查找与目录。证据 `docs/audit/cherry-details-upstream-1795347596945/`、`docs/audit/cherry-details-host-1795348020196/`。Vitest 同时验证 CRLF／BOM、代码中的字面定界符、外部定义、原始 HTML 负例和 HTML／Word／打印／RST 的内容保留。
- 相关回归：预览长代码折叠 27 项、写作辅助 31 项、打字机 8 项、编辑模式视口 18 项、工作台视口 56 项通过；正式渲染器 Worker 和 11 种非 PDF 导出通过通用夹具。
- 未补跑原生 Tauri/WebView2 交互、真实微软拼音／读屏／物理缩放，未实际生成并抽取原生 PDF；打印 HTML 的完整正文已断言。早先 W06 标题专项不计为本次块折叠原生验收。
- 两类折叠都只影响本地窗口；授权正文读取仍返回完整原文，不新增远程折叠命令或持久化视图状态。
