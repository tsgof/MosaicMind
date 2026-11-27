# Markdown · Alt 数字键重绑

2026-11-27 · Markdown「快捷键帮助 → 自定义快捷键」可录入 `Alt+1` 至 `Alt+4`。四个组合均不预设；例如可分别分配给选区字号 12／18／24／32 px。选中正文后执行，沿用现有格式事务，一次撤销恢复原文与选区。候选、冲突拒绝、停用和本机偏好沿用同一面板；Apple 平台不录入或执行这些组合，保留 Option 输入。

## 对照

| 固定 Cherry 0.11.13（Apache-2.0，默认分栏、Sublime 键位、`zh_CN`） | MosaicMind |
|---|---|
| 同一夹具选中 `alpha`，`Alt+1` 至 `Alt+4` 均生成 `!17 alpha!`。 | 复用原有双页签和键帽。按已批准的[字号宿主语义](../research/CHERRY_SHORTCUTS_BASELINE.md#下一批查找替换与选区字号重绑已确认)，手动绑定后分别生成 `!12 alpha!`、`!18 alpha!`、`!24 alpha!`、`!32 alpha!`，不把上游四键同值设成默认。 |

仍是 `workbench.local_view.writing_shortcuts` 本机交互；字号格式继续用已授权的 `markdown_format_v1`，不公开远程按键，不变更 schema 或动作矩阵。无新增依赖。

## 复现

```powershell
$env:MOSAICMIND_CHROMIUM = 'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'
node scripts/check-cherry-shortcut-followup-upstream.mjs docs/audit/cherry-gap-2026-11-26/cherry-markdown-0.11.13.tgz
node scripts/check-markdown-shortcuts.mjs --alt-only
node scripts/check-markdown-shortcuts.mjs
node scripts/check-markdown-line-focus.mjs
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/run-checks.ps1
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/run-markdown-chart-desktop.ps1 -Scenario shortcuts -CdpPort 19977
```

- 原版截图与观察：`docs/audit/cherry-format-key-probe-upstream-1795765354865/`。产品 Edge 新增专项 16 项通过、控制台错误 0；`docs/audit/markdown-shortcuts-1795765650826/` 含候选、应用、撤销截图与结果。保护负例：接入过程中同一模拟 IME 按键曾写入 `!12 alpha!`，补保护后标准／兼容输入均不写入；另覆盖 AltGr 和停用。
- Edge 常规快捷键 116 项、行聚焦 24 项通过，控制台错误 0：`docs/audit/markdown-shortcuts-1795765650730/`、`docs/audit/markdown-line-focus-1795765650922/`。
- 隔离 Windows WebView2 首次 86 项、冷重启 21 项通过，控制台错误 0，核验绑定重载和一次撤销：`docs/audit/cherry-shortcuts-desktop-20261127155150/`。
- 默认工程检查 9/9 通过（单测 1,639、集成 139）：`docs/audit/checks-20261127-154733-8c90ab9e/`。未验真人 IME、实体 AltGr 键盘、读屏或 macOS 实机；本轮不改 Rust，未跑 Rust lib 全量测试。
