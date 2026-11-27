# Markdown 鼠标多选区

在**标准输入**的源码或分栏左侧，按住 `Alt` 拖动可逐行框选；输入会同时替换选中的各行片段。按 `Ctrl+Z` 一次即可恢复正文和各选区，`Esc` 收起多选区。普通 `Ctrl` 单击（macOS 为 `Cmd`）保留已有插入光标行为；单击全角符号标记优先执行原有转换。

## 对照与范围

Cherry Markdown 0.11.13（提交 `3a5868d51ce28634cafbf4259e4ff6e3eb36fb57`，Apache-2.0），固定 npm 全量浏览器包、`zh_CN`、Sublime 键位，在隔离 Edge 使用 `one\nalpha 中\nthree\n`。基线走浅色分栏 1200px 和深色源码 520px。Cherry `Editor.js` 使用 CodeMirror `rectangularSelection()`；宿主 `initHost` 不安装默认扩展，所以明确注册同一 API，沿用项目固定的 `@codemirror/view` 6.43.14（MIT，已有第三方声明）。不引入第二个运行时、工具栏、正文写入口或自制框选算法。

| 原版动作及预期 | MosaicMind 行为与验收 |
|---|---|
| Ctrl+单击添加第二个光标，不改正文。 | 沿用既有选区行为；同夹具验证，半角标记仍优先转换。 |
| Alt+拖动按列范围生成逐行选区；反向结果相同。 | 复用原组件的命中测试、范围与主题，不写正文；对照浏览器和隔离桌面。 |
| 输入修改所有选区；一次撤销恢复正文和选区；Esc 收起。 | 复用原文、输入、保存和撤销链；同夹具验证。 |
| 原版无宿主兼容输入、即时编辑或受保护编辑会话。 | 矩形手势仅在可写标准源码／分栏左侧启用；兼容输入、即时编辑、只读与组合输入不启用。使用已有多选区输入切换保护。 |
| 松开鼠标后原版显示选区工具浮条，并在预览提示对应正文。 | 本轮只接入矩形选区手势，未移植原版浮条和预览标记；窄窗高对比截图中主选区有填色，其他选区可见光标但填色不明显。不记为 UI 完全对齐。 |

只操作本机临时选区，不暴露任意鼠标或选区控制；授权 AI 如有明确正文修改范围，使用固定原文上的 `notes_patch` 一次提交。复查人和条件见 [MCP 验证](../mcp/verification.md)。

## 复验

```powershell
$env:MOSAICMIND_CHROMIUM = 'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'
node scripts/check-cherry-line-shortcuts-upstream.mjs docs/audit/cherry-gap-2026-11-26/cherry-markdown-0.11.13.tgz
node scripts/check-markdown-shortcuts.mjs
node scripts/check-markdown-half-width.mjs
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/run-markdown-chart-desktop.ps1 -Scenario shortcuts -CdpPort 19977
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/run-checks.ps1
```

- 上游 19 个观察点通过，含两组鼠标流程，无控制台错误：`docs/audit/cherry-line-shortcuts-upstream-1795747094365/`。
- 负对照：接入前运行同一产品测试，Alt+拖动只得到 `[1,14]` 的单一连续选区，而非 `[1,2]`、`[5,6]`、`[13,14]`：`docs/audit/mouse-selection-negative.log`。
- 半角转换回归 38 项通过：`docs/audit/markdown-half-width-1795747373996/`。
- 浏览器快捷键专项 67 项通过，控制台错误 0，含正／反拖、同时替换、一次撤销、520px 高对比及合成组合输入、即时编辑、兼容、只读负例：`docs/audit/markdown-shortcuts-1795747595347/`。更早一次并行构建期间重载超时，完整复跑通过，原失败见 `docs/audit/mouse-selection-browser.log`。
- 独立 Windows WebView2 Release 首轮 39 项，冷重启回归 14 项通过，控制台错误 0，两阶段正常关闭：`docs/audit/cherry-shortcuts-desktop-20261127104257/`。
- 默认工程检查 9/9 通过：全量单元测试 1630 项、集成 139 项，以及写作契约、MCP 矩阵、类型、lint、构建和两个生产 Worker：`docs/audit/checks-20261127-104029-c7d52b7b/`。
- 未验：真人中文 IME、系统读屏和 macOS 实机。无 Rust 业务改动，未运行 Rust lib 全量测试。
