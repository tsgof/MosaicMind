# W06 按行拆分光标：原版补验

2026-11-27。固定 Cherry Markdown 0.11.13、提交 `3a5868d51ce28634cafbf4259e4ff6e3eb36fb57`（Apache-2.0）。用隔离 Edge 加载经哈希验证的原版全量 npm 包，`zh_CN`、默认分栏和 `sublime` 键位。夹具为 `one\nalpha 中\nthree\n`，包括末尾空行；证据覆盖浅色 1200 px 和深色 520 px。

| 原版动作 | 观察 |
|---|---|
| 单光标在行中按 `Ctrl+Shift+L` | 光标移到本逻辑行末尾，不写正文。 |
| 三行选区按同一键，再按一次 | 每行末尾一个光标；重复执行不增加光标，不写正文。 |
| 从文末反向选至上一行开头 | 同时在上一行行末与末尾空行放光标。选区结束于下一行行首时，该行也算入。 |
| 拆分后输入 `!` 再撤销 | 三处均插入 `!`；一次 `Ctrl+Z` 精确恢复正文和三个光标。 |

原版内置快捷键页签还列出 `Ctrl+鼠标左键` 的「插入多个光标」。该手势不属于当时的键盘实施批次；后续与 Alt+拖动一同在[鼠标多选区专项](../verification/markdown-mouse-selections.md)补验。

## 已批准的宿主差异

- **标准输入**：建议先在源码和分栏左侧复用 `Editor.js` 的键位及行尾选区规则，并沿用当前 CodeMirror 的选区、输入、历史和主题。快捷键只改临时选区，不写正文；实际输入再走已有事务。需补折叠行、只读、组合输入、焦点、原快捷键冲突和模式切换负例。若切换至只支持单选区的兼容输入，建议在多个光标仍活动时阻止切换，提示先收起多光标，不静默丢弃选区或历史。
- **兼容输入**：原生 `textarea` 只有一组 `selectionStart`／`selectionEnd`，现有桥接也只读写主选区。建议保留现有 `Ctrl+L` 整行选择，不接管 `Ctrl+Shift+L`，不模拟多个插入点、不自动切换输入方式。
- **AI/MCP**：这一步只调整本机光标，不开放读写本机选区或通用远程按键。明确的多位置正文编辑仍可由授权调用者在固定快照上一次提交 `notes_patch`；不能把正文补丁当作控制本机光标。编辑器与 MCP 维护者在存在显式窗口授权和多选区生命周期方案时复查。

用户批准标准输入先接入、兼容输入保持单选区。产品验证见[按行拆分光标专项](../verification/markdown-split-line-cursors.md)；原版实测不计为产品验收。

```powershell
$env:MOSAICMIND_CHROMIUM = 'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'
node scripts/check-cherry-line-shortcuts-upstream.mjs docs/audit/cherry-gap-2026-11-26/cherry-markdown-0.11.13.tgz
```

原版脚本共 9 个观察点通过（含既有行快捷键），控制台错误 0。截图与明细：`docs/audit/cherry-line-shortcuts-upstream-1795744114594/`。
