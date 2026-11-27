# Markdown 连续选中同文

在**标准输入**的源码或分栏左侧，把光标放进词中，按 `Ctrl+D`（macOS 为 `Cmd+D`）选中该词；继续按，每次把下一处同文加入选区。也可从已有选区开始。没有更多匹配时保持原状。选中时不改 Markdown；键入后一次替换所有选区，撤销一次恢复原文与选区，`Esc` 收起多选区。

## 上游对照

固定 Cherry Markdown 0.11.13（`3a5868d51ce28634cafbf4259e4ff6e3eb36fb57`，Apache-2.0）全量浏览器包，默认 Sublime 键位、`zh_CN`、隔离 Edge。`Editor.js` 保留 `searchKeymap` 的 `Mod-d`；产品直接复用已锁定的 `@codemirror/search` 6.7.2 `selectNextOccurrence`（MIT，已有第三方声明），不更改搜索面板、正文保存或历史实现，不新增依赖。

| 原版动作 | 产品结果 |
|---|---|
| 光标在 `alpha` 内，四次按键得到 1、2、3、3 个选区。 | 同一夹具、原版键位和范围；没有下一处时编辑区仍处理该键，不漏到浏览器。 |
| 键入替换所有选区；撤销恢复精确原文和三个选区；Esc 收起。 | 复用原版选择命令和宿主编辑历史；没有新增按钮和浮层。功能已验，截图中的次选区填色不如原版明显，预览侧未同步高亮，不记为视觉完全对齐。 |
| 原版没有宿主兼容输入、即时编辑与结构折叠保护。 | 仅可写标准源码／分栏左侧拥有正文焦点时执行，命中折叠内容时先展开。兼容输入、即时编辑、查找框、只读及组合输入不接管。 |

本机选区不注册远程按键或选区工具。授权调用者使用固定正文快照和 `notes_patch` 提交明确的多位置修改；负责人及复查条件见 [MCP 验证](../mcp/verification.md)。

## 复验

```powershell
$env:MOSAICMIND_CHROMIUM = 'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'
node scripts/check-cherry-next-occurrence-upstream.mjs docs/audit/cherry-gap-2026-11-26/cherry-markdown-0.11.13.tgz
node scripts/check-markdown-shortcuts.mjs
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/run-markdown-chart-desktop.ps1 -Scenario shortcuts -CdpPort 19977
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/run-checks.ps1
```

- Cherry 原版分栏 1200px／深色源码 520px 共 12 个观察点通过，控制台错误 0：`docs/audit/cherry-next-occurrence-upstream-1795748316345/`。
- 产品接入前负对照：首个 `Ctrl+D` 后仍是光标 `[1,1]`，预期选区为 `[0,5]`：`docs/audit/next-occurrence-negative.log`。
- 产品浏览器快捷键专项 80 项通过，控制台错误 0，涵盖标准源码和分栏左侧、替换与撤销、命中折叠、焦点与编辑限制回归：`docs/audit/markdown-shortcuts-1795748473161/`。
- 独立 Windows WebView2 Release 首轮 51 项、冷重启 14 项通过，控制台错误 0，两阶段正常关闭：`docs/audit/cherry-shortcuts-desktop-20261127110139/`。
- 默认工程检查 8/9 通过。全量单测 1,628 通过、2 个工作台用例超过 5 秒；单独复跑两个文件 17 项通过，不计作全量通过。日志：`docs/audit/checks-20261127-110115-7b3983fa/`、`docs/audit/next-occurrence-workbench-retry.log`。
- 未验真人中文输入法、系统读屏和 macOS 实机。未改 Rust，未运行 Rust lib 全量测试。
