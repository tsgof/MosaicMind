# Markdown · 内置按词快捷键

「快捷键帮助 → 内置快捷键」列出 `Ctrl+Shift+←/→` 按词扩选、`Ctrl+Backspace` 向后删除一个词（macOS 键帽沿 CodeMirror 显示 Option）。不新增或重绑命令。标准源码与兼容分栏沿用当前编辑器选区和撤销；冻结正文可选择，但不删除。组合输入期间不把这三组键交给正文命令，也不取消系统默认处理。

| Cherry 0.11.13 原版（Apache-2.0，默认分栏、`zh_CN`、Sublime 键位） | MosaicMind |
|---|---|
| 内置页列出三条操作；`one alpha` 末尾向左选中 `alpha`，开头向右选中 `one`。 | 沿用已接入的原版面板结构、动作名和 CodeMirror 6.11.1（MIT）标准键位。双输入同夹具选区方向与位置一致。 |
| 文末按 `Ctrl+Backspace` 留下 `one `，一次撤销恢复正文及光标。 | 同结果；另验冻结、模拟组合输入和窄窗高对比。只保护宿主事件，不改分词算法。 |

这三项是窗口内选区和编辑操作，不开放远程按键。授权调用者可通过 `notes_state` 读取固定快照、用 `notes_patch` 提交明确范围；不改冻结契约。负责人和复查条件沿用[本机行编辑动作的 MCP 边界](../mcp/verification.md)。

## 复现

```powershell
$env:MOSAICMIND_CHROMIUM = 'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'
node scripts/check-cherry-word-shortcuts-upstream.mjs docs/audit/cherry-gap-2026-11-26/cherry-markdown-0.11.13.tgz
node scripts/check-markdown-shortcuts.mjs --word-only
node scripts/check-markdown-shortcuts.mjs
node scripts/check-markdown-line-focus.mjs
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/run-checks.ps1
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/run-markdown-chart-desktop.ps1 -Scenario shortcuts -CdpPort 19977
```

- 原版 4 个观察点通过；产品 Edge 4 组场景通过，控制台错误均为 0。证据 `docs/audit/cherry-word-shortcuts-upstream-1795766364141/`、`docs/audit/markdown-shortcuts-1795766364025/`。实施前帮助缺行，且带 `isComposing` 的标准输入按键从 `[9,9]` 移到 `[9,4]`；同用例在接入保护后通过。
- 隔离 Windows WebView2 首次 89 项、冷重启 24 项通过，控制台错误 0；按词操作和撤销两轮均运行：`docs/audit/cherry-shortcuts-desktop-20261127161141/`。
- 工程检查 6/9。类型和 lint 报错集中在本轮未改动的 `markdownReadingEnhancementV4.test.ts`；单测 1,640 通过、3 项超时。证据 `docs/audit/checks-20261127-160016-f3aafd9f/`。Edge 常规快捷键、行聚焦和 Alt 数字键回归串行复跑均在页面加载时超时，未到行为断言；本轮不记通过。未测真人 IME、读屏或 macOS 实机。
