# Cherry 源码块折叠与可折叠详情

2026-11-22 接入 · 2026-11-23 补验 · **隔离浏览器与 Windows Release／WebView2 专项通过；不是发布验收。**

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
powershell -ExecutionPolicy Bypass -File scripts/run-markdown-chart-desktop.ps1 -Scenario disclosures
```

- 源码折叠：上游 **2** 个模式通过；工作台 **8** 个场景通过。证据 `docs/audit/cherry-source-fold-upstream-1795346697802/`、`docs/audit/cherry-source-fold-host-1795347573892/`。
- 详情：上游浅／深 **2** 个场景通过；工作台 **4** 个场景通过，包含深色窄窗、键盘、阅读查找与目录。证据 `docs/audit/cherry-details-upstream-1795347596945/`、`docs/audit/cherry-details-host-1795348020196/`。Vitest 同时验证 CRLF／BOM、代码中的字面定界符、外部定义、原始 HTML 负例和 HTML／Word／打印／RST 的内容保留。
- 相关回归：预览长代码折叠 27 项、写作辅助 31 项、打字机 8 项、编辑模式视口 18 项、工作台视口 56 项通过；正式渲染器 Worker 和 11 种非 PDF 导出通过通用夹具。
- 2026-11-23 独立应用 ID 和合成 SQLite 库中的 Windows Release／WebView2：首次运行 **25 项**、正常重启 **6 项**通过，控制台错误 0。标准源码及兼容分栏均验证围栏、引用、列表、表格折叠，查找揭示、全选、折叠边缘 Delete 保护；阅读预览验证选项卡和详情的脚注回链揭示并恢复焦点。带非默认视图状态正常退出后，重启恢复默认状态，原文与 SQLite revision 未被视图操作改写。证据、进程身份、正常退出回执和截图见 `docs/audit/cherry-disclosures-desktop-20261123103534/`。
- Windows 原生可检索 PDF 已实测：关闭详情及非活动选项卡中的 Markdown 按正文顺序完整保留，可提取和搜索。见[导出专项](markdown-conversion-export.md#2026-11-23-详情与选项卡补验)。真实微软拼音见下方专项；实体读屏与物理缩放未实测。
- 两类折叠都只影响本地窗口；授权正文读取仍返回完整原文，不新增远程折叠命令或持久化视图状态。

## 真实微软拼音 · 2026-11-23

- 隔离 Win11／WebView2 Release，兼容输入分栏。实际键入 `nihao` 后点击源码围栏的折叠省略号：修复前 Windows 先结束候选，WebView2 再派发鼠标事件；未确认的 `ni'hao` 被错误写入正文。修复后操作不展开围栏，也不保存预编辑拼音；候选窗由系统关闭，焦点和光标保持原位。仅拦截这次折叠操作引发的待提交内容，不改变正常候选确认流程。
- 真键盘重新输入，空格选中「你好」，仅改当前普通段落；一次 Ctrl+Z 恢复完整原文。左右分栏仍分别显示源码折叠和完整预览。候选及折叠点击前后核对真实 SQLite 原文、revision 与版本数相同；确认和撤销后分别读回预期原文。专项 **12 条断言**通过，旧 Release 负例可复现；全量前端 **1,480 项**、lint、隔离 Release 构建通过。浏览器源码折叠 8 场景、选项卡 4 场景回归通过。
- 复现入口：`node scripts/check-markdown-disclosures-ime.mjs <隔离进程清单> arm` 准备并记录光标、围栏及存储基线；切换微软拼音中文模式后用实际键盘输入 `nihao`，执行 `pending`；实际单击省略号后执行 `after-fold-click`；重新输入并用空格确认首选，再依次跑 `commit 你好`、按 Ctrl+Z、跑 `undo 你好`。CDP 只用于准备夹具和读证据，不合成 IME 事件。证据、旧版失败记录与虚拟机截图见 `docs/audit/cherry-disclosures-ime-20261123/`。
- 此专项不覆盖标准输入模式使用的 WebView 原生内容编辑器、其他输入法、实体读屏或物理 DPI；不等于发布通过。

## 键盘与 Windows UI Automation · 2026-11-23

- 原生详情的视觉箭头仍保留，修复前 UIA 的按钮名称是 `▼ Supplement`，修复后严格等于原文 `Supplement`；展开／收起仍使用浏览器原生状态，不仿造 ARIA。真实 Tab 聚焦、空格展开、Enter 收起均保留焦点；关闭时正文不出现在 UIA 树，展开后可查询。浅色分栏和深色窄窗的浏览器专项 4 场景通过，新增 Chromium 无障碍树检查标题和展开状态。
- 隔离 Win11 Release 用真实快捷键验证标准及兼容输入的代码块折叠／展开、编辑焦点和折叠状态文本；阅读模式验证「正文选项卡」分组、方向键切换后的选中状态和焦点，以及 Enter 激活脚注回链后打开隐藏页、聚焦 `脚注 1`。SQLite 原文、revision 和版本数保持不变。UIA 提供程序首次查询尚未挂载正文树，复查后折叠状态唯一可见于树中（视觉上隐藏）。没有验证语音播报或辅助技术是否会自动朗读该状态。
- `scripts/check-markdown-disclosures-a11y.mjs` 只经 CDP 准备合成笔记和读取状态，动作使用真实键盘、UIA 树在系统侧读取。完整轨迹、固化产物和截图见 `docs/audit/cherry-disclosures-a11y-20261123/`。全量前端 **1,480 项**、lint、隔离 Release 构建通过；未验读屏语音和物理 DPI。
