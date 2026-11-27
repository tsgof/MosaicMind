# Markdown 源码跳行

在源码或分栏左侧的正文中按 `Ctrl+Alt+G`（macOS 为 `Cmd+Alt+G`）。面板默认选中当前逻辑行号：输入 `120` 跳到第 120 行，`120:4` 跳到该行首后 4 个 UTF-16 码元，`-3` 向上三行，`50%` 跳到全文中部。Enter 提交、Esc 或 × 取消。越界行列限制在文档边界；语法无效时保持原光标。跳转定位到折叠正文时会展开，不改 Markdown 或产生撤销记录。

## 对照范围

固定 Cherry Markdown 0.11.13（`3a5868d51ce28634cafbf4259e4ff6e3eb36fb57`，Apache-2.0）全量浏览器包，`zh_CN` 和默认 Sublime 键位；在隔离 Edge 跑了浅色分栏 1200px 和深色源码 520px。原版入口来自 `searchKeymap` 的 `Mod-Alt-g`。产品复用锁定的 `@codemirror/view` 6.43.14 `showDialog`（MIT），保留底部内嵌输入框、提交键和关闭按钮。`@codemirror/search` 6.7.2（MIT）的 `gotoLine` 会直接对打开时捕获的状态提交异步结果，未提供宿主失效钩子；这里沿用其行列语义，在宿主重新核验会话和正文后才移动光标。无新增依赖。

| 原版动作 | 产品行为 |
|---|---|
| 快捷键打开面板，预填并选中当前行。 | 同键位、原版结构；中文标签及宿主主题适配。 |
| `3:2`、`-1`、`100%` 提交后定位并回到正文。 | 同语义；标准及兼容输入各自恢复真实输入焦点。 |
| 无效文字或 Esc 不改变位置。 | 同行为；合成组字 Enter 不提交。 |
| 原版不含宿主标签停驻和输入桥接。 | 切换模式、输入方式或离开文档关闭面板；拒绝对已变化的正文应用打开时的目标。即时编辑和阅读不启用。 |

不暴露远程按键、面板或视图焦点工具；可复用的读快照及打开文档入口、负责人和复查条件见 [MCP 验证](../mcp/verification.md)。

## 复验

```powershell
$env:MOSAICMIND_CHROMIUM = 'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'
node scripts/check-cherry-go-to-line-upstream.mjs docs/audit/cherry-gap-2026-11-26/cherry-markdown-0.11.13.tgz
node scripts/check-markdown-shortcuts.mjs
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/run-markdown-chart-desktop.ps1 -Scenario shortcuts -CdpPort 19977
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/run-checks.ps1
```

- 固定原版 20 个观察点通过，控制台错误 0：`docs/audit/cherry-go-to-line-upstream-1795749469873/`。
- 产品浏览器快捷键专项 103 项通过，控制台错误 0；覆盖两种输入的跳转、取消和焦点，折叠揭示、模式切换、过期正文、合成组字和深色 520px 窄窗：`docs/audit/markdown-shortcuts-1795749873438/`。
- 隔离 Windows WebView2 Release 首轮 73 项、冷重启 14 项通过，控制台错误 0，两阶段正常关闭：`docs/audit/cherry-shortcuts-desktop-20261127112436/`。
- 默认工程检查 8/9：全量单测 1,627 项通过、3 项超时；以单 worker 定向复跑这 3 个文件，24 项通过，不计作全量通过。日志：`docs/audit/checks-20261127-112436-7cff94ff/`、`docs/audit/go-to-line-unit-retry.log`。
- 未验真人中文输入法、系统读屏及 macOS 实机；无 Rust 源码改动，未运行 Rust lib 全量测试。
