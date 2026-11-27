# Markdown 按行拆分光标

在**标准输入**的源码模式或分栏左侧，选中多行后按 `Ctrl+Shift+L`（macOS 对应 `⌘+Shift+L`）。每个涉及的逻辑行末尾会出现一个光标，随后键入会作用于所有光标。按一次 `Ctrl+Z` 撤销这次输入，按 `Esc` 收起多光标。快捷键帮助的「内置快捷键」列出适用范围。单光标时，同一快捷键只把光标移到该行末尾。

| Cherry 原版预期 | MosaicMind 结果 |
|---|---|
| 两端所在逻辑行都计入，包括选区止于行首、反向选区、末尾空行；重复拆分不累加光标。 | 复用原版行尾规则，不写正文；软折行不算新行。 |
| 拆分后输入同步应用；一次撤销恢复输入前的正文和光标。 | 复用 CodeMirror 输入、历史和现有 source 保存链，不做逐行提交。 |
| 浏览器版原版没有宿主的标题折叠与全局输入切换。 | 涉及折叠内容时先展开，让所有目标可见。当前或已停驻标签有多个选区时，拒绝改为兼容输入并给出说明；已收起并切换后，兼容输入撤销保留正文结果，但只恢复一个选区。 |
| 原版为标准编辑区的本机键位。 | 只在可写标准源码／分栏正文拥有焦点时执行；即时编辑、阅读、查找、兼容和组合输入不接管。兼容模式的 `Ctrl+L` 不变。 |

来源：[Cherry Markdown 0.11.13 原版补验](../research/CHERRY_SPLIT_CURSORS_BASELINE.md)，提交 `3a5868d51ce28634cafbf4259e4ff6e3eb36fb57`（Apache-2.0）。适配 `Editor.js` 的行尾选区算法，保留原版键位并复用宿主 CodeMirror 选区、折叠和主题，无新依赖。鼠标操作见后续[专项](markdown-mouse-selections.md)。AI/MCP 不读写本机选区；授权编辑可按固定原文和区间使用已有 `notes_patch`，不改冻结 v1。

## 复验

```powershell
npx vitest run src/editor/cherry/cherryAdapter.test.ts src/editor/MarkdownInteractions.native-input.test.tsx src/editor/markdownShortcutSettings.test.ts
node scripts/check-markdown-shortcuts.mjs
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/run-markdown-chart-desktop.ps1 -Scenario shortcuts -CdpPort 19977
```

- 浏览器键位专项与回归 53 项通过，控制台错误 0，覆盖标准源码与分栏、单次撤销、兼容输入与切换保护、只读和合成 IME 拒绝、折叠展开、窄窗口及高对比。证据 `docs/audit/markdown-shortcuts-1795745859730/`。
- 独立 Windows WebView2 Release 首轮 28 项、冷重启 14 项通过，控制台错误 0；验证后台标签保留多光标、工作台设置拒绝切换和返回后的准确选区。两阶段正常关闭。证据 `docs/audit/cherry-shortcuts-desktop-20261127102308/`。
- 同一输入配置的半角转换浏览器回归 38 项通过，控制台错误 0：`docs/audit/markdown-half-width-1795746367289/`。
- 默认工程检查 8/9 通过。全量 Vitest 1629 项通过；工作台文档组织 T6 超过 5 秒，单独复跑通过，不计作全量通过。证据 `docs/audit/checks-20261127-102213-2b1baf1d/`、`docs/audit/split-cursors-t6-solo.log`。
- 定向工程测试：3 个文件、20 项通过。真人中文 IME、系统读屏、macOS 实机未验；不新增原生代码，未运行 Rust lib 全量测试。
