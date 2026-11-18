# Markdown 模式、阅读查找与对象操作

2026-11-18 · [差距评估](../research/CHERRY_FEATURE_GAP_2026-11-18.md)的前三项，不改变编辑内核或正文格式。

- 顶栏统一源码、分栏、即时编辑、阅读预览。编辑容器 ≤700px 折为下拉，不单方面退出分栏；分隔线支持拖动及方向键/Home/End，取消拖动不持久化，松手沿原外观设置保存。格式与插入分组；阅读不显示正文编辑格式栏，顶栏仍可调默认字色和背景。
- 阅读内按 Ctrl+F 查渲染正文，Enter/Shift+Enter 跳转，Esc 清除高亮并返回正文焦点；Ctrl+H 提示阅读不替换。跨行内格式命中，不穿越独立段落/表格单元格，不匹配代码行号与控件。检索预算 262144 UTF-16/5000 命中，超限显示部分结果；不支持 CSS Highlight 的宿主明确提示。无 DOM 正文重写。
- 代码复制不包含行号/围栏；剪贴板失败可重试。HTTP(S) 链接通过原安全入口打开，菜单可复制地址；分栏可改地址或取消链接后保留标签原文。仅支持可精确定位的单行行内链接；引用、自动链接和会改变其他 Markdown 结构的修改走源码。操作绑定会话、固定版本与原文；一次局部事务、一次撤销，不自动保存。
- 源码/即时中 Ctrl+Alt+Enter 或命令面板定位光标所在顶层 GFM 表格/受管图片；分栏预览保留就地入口。复用现有暂存面板、快照及事务；阅读只读。分栏拖宽见[图片专项](markdown-image-adjustment.md)；没有新增裁剪或多格粘贴。
- 来源：报告中的 Cherry Markdown 0.11.13 / 独立 Milkdown 交互对照，仅借鉴不复制实现；复用既有 `@lezer/markdown` 1.8.1（MIT，仅定位，不重写 Markdown）和 `@codemirror/search` 6.7.2（MIT，匹配游标），浏览器使用 CSS Custom Highlight。版本和许可证以锁文件及依赖声明为准，无新增依赖。

## AI / MCP

`markdown_links_v1` 按 UTF-16 位置每页最多 64 项，返回会话/版本绑定 ID；需 `read + draft_read`。`markdown_link_v1` 需同样读授权及 `edit`，用固定原文和位置走现有 `notes_patch`、`operationId` 与原回执；任务控制仍用 `operations_*`，新建用 `markdown_format_v1` 或 `notes_patch`。不改旧 v1 契约。表格/图片仍复用既有工具。阅读高亮、分栏比例、系统剪贴板及打开外链为本机操作，不由模型代点，替代入口、验收人和复查条件见[覆盖矩阵](../mcp/capabilities.csv)。

## 复现与验收

```powershell
node scripts/check-cherry-workbench.mjs --objects-only
node scripts/check-cherry-workbench.mjs --objects-only --reading-highlight-negative-control
node scripts/check-cherry-workbench.mjs --tables-only
node scripts/check-cherry-workbench.mjs --images-only
node scripts/check-ui-workbench.mjs
```

负例必须在实际高亮、表格管道逃逸/列焦点、图片像素断言处失败，不以进程非零代替。原始日志见 `docs/audit/cherry-gap-20261118/`；表格、图片的独立身份/合成数据要求见[表格](markdown-visual-tables.md)和[图片](markdown-image-adjustment.md)专项。


## 2026-11-18 实测

| 范围 | 结果 | 证据（`docs/audit/` 下） |
| --- | --- | --- |
| 通用回归 | 9 项检查全通过：类型、lint、前端 1,267 项、仓储集成 131 项、生产构建、两类生产 Worker、写作动作和 MCP 覆盖矩阵。Rust library 111 项通过。最后的外观按钮图标间距用浏览器截图和生产构建复核。 | `checks-20261118-144154-9786e491/`、`cherry-gap-20261118/{cargo,final-build}.log` |
| 浏览器专项 | 对象及阅读 27 项、完整工作台 21 项；表格 31、图片 22、左栏目录 33、自动目录 32、富粘贴 22。实看窄窗分栏、链接地址表单和阅读高亮截图。 | `cherry-workbench-1794984520145/`、`ui-workbench-1794984480241/`、`cherry-gap-20261118/` |
| 负例 | 屏蔽实际高亮命中跨格式绘制断言；表格逃逸、列焦点和图片撤掉尺寸分别命中原文、焦点与像素断言；左栏布局和富粘贴负例命中对应断言。禁用 TOC 渲染器后自动目录确实不出现，等待该控件超时。 | `cherry-gap-20261118/*negative-control.log` |
| 隔离桌面 | 表格与链接 29 项原生／SDK、重启 5 项；图片 22 项、重启 5 项。验证真实文件选择、受管资源、原文与 SQLite 回读、MCP 权限/幂等、一次撤销；外观入口移动后再次构建 Release，工作台 4、预设重启 3、分栏 85、外观/重启 32、SDK 24；该轮早于最终图标间距修整。所有运行均使用独立 appId 合成数据并正常退出。 | `cherry-tables-desktop-20261118142801/verified-rerun/`、`cherry-images-desktop-20261118143105/`、`adaptive-glass-desktop-20261118144450/` |

全量 Cherry 浏览器脚本**未全绿**：已执行 165 项，随后 `checkTitleBackdrop` 等待旧版「笔记标题」文本框超时。当前写作工作台标题是重命名按钮，旧断言还要求标题和正文处于同一背景容器；本轮未放宽该检查，也未重验这项旧标题背景行为。见 `cherry-gap-20261118/full-cherry-browser.log` 与 `cherry-workbench-1794984079035/failure.json`。真人中文 IME、物理 DPI、系统读屏及真实模型跨进程未验；合成输入及 SDK 回归不能替代发布验收。
