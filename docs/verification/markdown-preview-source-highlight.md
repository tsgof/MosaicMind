# Markdown 分栏预览对应块高亮

在分栏左侧用键盘移动光标，右侧会短暂标记主光标所在的预览块。标准与兼容输入可用；高对比或减少动效时改为静态描边。标记只提示位置，不改变滚动、正文、保存、撤销或导出，不自动打开已折叠的详情或切换正文选项卡。

## 原版对照与范围

固定 Cherry Markdown 0.11.13（`3a5868d51ce28634cafbf4259e4ff6e3eb36fb57`，Apache-2.0），`zh_CN`、默认浏览器分栏/Sublime 键位，合成标题和两个段落。复用原版 `Editor.js` 的键盘抬起触发、`Previewer.js` 的单块标记，以及上游 Sass 的 1 秒、前 60% 保持的动画节奏；用现有主题色及 AST 位置映射适配宿主，不另造组件或解析器。

| 原版行为 | MosaicMind |
|---|---|
| `Ctrl+End` 标记末段，`Ctrl+Home` 切至首标题；每次只标记一块。 | 同一夹具验证两种输入；多选区只看主光标，不逐字高亮。 |
| 淡出后恢复块的底色。 | 保留淡出，减少动效和高对比用不跳动的描边。离开分栏立即清除。 |
| 原版按自身渲染块的行映射。 | 仅标记当前文档与修订已渲染的可见对应块；没有映射、预览过期或正文组合输入时不新建标记。未移植原版滚动路径中的附加触发。 |

这是本机反馈，非远程操作；替代查询、负责人和复查条件见 [MCP 验证](../mcp/verification.md)。

## 复验

```powershell
$env:MOSAICMIND_CHROMIUM = 'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'
node scripts/check-cherry-preview-highlight-upstream.mjs docs/audit/cherry-gap-2026-11-26/cherry-markdown-0.11.13.tgz
node scripts/check-markdown-shortcuts.mjs
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/run-markdown-chart-desktop.ps1 -Scenario shortcuts -CdpPort 19977
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/run-checks.ps1
```

- Cherry 原版浅色 1200px、深色 740px 两组通过，控制台错误 0：`docs/audit/cherry-preview-highlight-upstream-1795750844084/`。
- 产品浏览器快捷键专项 106 项通过，控制台错误 0；覆盖标准和兼容输入、自动清除、离开分栏、窄窗高对比及减少动效：`docs/audit/markdown-shortcuts-1795751056455/`。
- 隔离 Windows WebView2 Release 首轮 76 项、冷重启 14 项通过，控制台错误 0，两阶段正常关闭：`docs/audit/cherry-shortcuts-desktop-20261127114625/`。
- 默认工程检查 9/9 通过；单测 1630 项、集成 139 项：`docs/audit/checks-20261127-114515-2137a456/`。
- 未验真人中文输入法、系统读屏及 macOS 实机；无 Rust 业务改动，未运行 Rust lib 全量测试。
