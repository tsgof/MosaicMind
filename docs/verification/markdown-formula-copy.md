# R04 · 在预览中复制 LaTeX

2026-11-21 · **LaTeX 复制已接入**。分栏或阅读预览点击行内／块级公式，悬停或进入「输出代码 → latex」；键盘可 Tab 到公式，Enter 打开，方向下键进入 `latex`，Enter 复制，Esc 取消并返回公式。只写 `text/plain` 剪贴板，不改正文、撤销或保存状态。

## Cherry 对照

固定 Tencent Cherry Markdown 基础库 0.11.13／`3a5868d51ce28634cafbf4259e4ff6e3eb36fb57`，`zh_CN`、`edit&preview`，行内和块公式显式选 KaTeX。使用 [原版复现](markdown-formula-actions-baseline.md) 的合成文档；产品在末尾补错误式子与普通代码。复用 Apache-2.0 的 `utils/formulaUtilsHandler.js` 中 LaTeX 分支的控件结构，以及 `sass/formula_utils_bubble.scss` 的组/行几何、浅色及定位规则。未移植其它输出 handler 或引入 MathJax、图片库和额外字体；许可证声明在 `public/EDITOR-THIRD-PARTY-NOTICES.txt`。

| 上游动作／结果 | MosaicMind 入口／结果 | 证据与状态 |
|---|---|---|
| 点击某个行内或块级式子，在指针处打开浮层；相同式子独立 | 点击对应公式；保留「输出代码 → latex」两级、约 87.5px 组宽和 40px 行高，小窗在视口内夹紧 | 同夹具对照与双重复式子；首期分支已接入 |
| KaTeX 下点 `latex` 原菜单消失但剪贴板未改变 | 复制所选式子的 LaTeX；成功关菜单、回焦并提示；剪贴板失败保留菜单可重试 | 浏览器和 Windows 系统剪贴板实读；修复上游失效行为 |
| 原组 hover 展开；原样式取消了焦点轮廓 | 同鼠标路径；增加原生按钮、可读名称、展开状态、Enter／↓／Esc、深色/高对比焦点 | 浏览器及 Windows 键盘路径和焦点已验；人工读屏未验 |
| `输出图片`、`输出代码` 的 HTML/SVG、`输出 mathml`、`转义` | 不显示首期未实施的动作；不把整份 KaTeX 菜单标为对齐 | 其余格式未实现 |

## 源码和权限边界

- 用 Markdown AST 的 UTF-16 区间匹配已渲染公式，复制同预览快照的解析器 LaTeX payload；不从 KaTeX 字形、DOM 或 HTML 还原。去掉 Markdown `$`/`$$` 和块级元信息；保留 payload 内反斜杠、空格和块公式的 CRLF，行内跨行及外围空白遵从解析器语义。未知 KaTeX 命令仍复制解析出的原式；不复制错误提示。
- 复制前同步核对当前活动会话、版本和原文，拒绝过期、关闭中及非可信脚本点击。空或超过 16,384 UTF-16 的单式仍可阅读，但不出现复制入口；链接内公式保留链接优先，历史／脚注卡片不是首期入口。没有新写入协议或自动剪贴板读取。
- `note.formula_ui.copy_latex` 记为本机剪贴板例外；授权外部调用者可用 `notes_read` 获取 Markdown 原文，不新增系统剪贴板权限或变动 v1。

## 复现与证据

```powershell
node scripts/check-cherry-formula-upstream.mjs docs/audit/cherry-markdown-0.11.13.tgz
node scripts/check-markdown-formula-copy.mjs
node scripts/check-markdown-formula-copy.mjs --negative-stale # 必须在过期剪贴板断言失败
npm test -- src/services/markdownFormulaSource.test.ts
# 仅在可丢弃的 Windows 桌面会话中运行，独立 appId 不隔离系统剪贴板：
powershell -ExecutionPolicy Bypass -File scripts/run-markdown-chart-desktop.ps1 -Scenario formula-copy -DisposableClipboardSession
```

- 原版 3 条观察、控制台错误 0：`docs/audit/cherry-formula-katex-upstream-1795253853064/`。
- MosaicMind 隔离 Chromium 17 项通过、控制台错误 0：`docs/audit/markdown-formula-copy-1795254313489/`。含行内、块和错误回退的逐式复制，标准/兼容输入宿主，深色窄窗、高对比、减少动效、焦点返回、失败重试、脚本点击拒绝和切换笔记。测试前后核对原文、会话版本和 revision。
- 负例仅移除复制时的快照保护，在目标剪贴板断言失败：`docs/audit/markdown-formula-copy-1795254126155/`；未用替身代替实际成功复制。通用对象和阅读查找浏览器回归 30 项通过：`docs/audit/cherry-workbench-1795254281339/`。类型、lint、前端构建、全量 Vitest 159 文件／1415 项、Rust `cargo check --locked --offline` 通过。

## Windows 桌面续验

- 隔离 Windows 11（build 22621）、WebView2 `157.0.4341.60`、独立 appId `com.mosaicmind.releasesmoke.appearance20261121174820`，Release `--no-bundle` 构建通过。`docs/audit/cherry-formula-copy-desktop-20261121174820/` 留存 EXE、SHA-256、启动清单、控制台和截图。
- WebView2 **6 项**、正常重启 **5 项**通过，控制台错误 0。断言 PID、EXE、StartTime、appId、SQLite 路径和生产包；分栏鼠标与阅读键盘分别复制精确行内／块 LaTeX。两次经持久性核验正常关闭；重开唯一合成笔记，原文相同且浮层没有恢复。首次测试在空状态和重开时误定位到隐藏按钮，修正测试的导航入口后通过，未改产品逻辑。
- 另以同一 Release **普通启动**，不开 CDP、不模拟 WebView 焦点、不授予剪贴板权限。用 Windows 虚拟键鼠点击行内公式、用 Tab／Enter／↓／Enter 复制块公式，分别从来宾系统剪贴板读回 `x^2+1` 和 `\frac{1}{2}`。确认复制及 Esc 回焦、Esc 不写剪贴板。Alt+F4 正常关闭后只读查询 SQLite：同一条笔记仍为原文、revision 2。默认权限批次 11 条断言通过；`evidence-*-default-permissions-*.zip` 含原始工具证据，未接触宿主剪贴板。
- 仍未做真人读屏、实体键盘／真实 IME 和正式发布验收；UI Automation 确认的控件名称和焦点不等于已听到读屏播报。
