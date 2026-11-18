# Markdown 预览标题编号

2026-11-18 · [Cherry 差距报告](../research/CHERRY_FEATURE_GAP_2026-11-18.md)续做。

- 「编辑外观 → 预览标题编号」，默认关闭。开启后只在分栏右侧、阅读预览显示；源码和即时编辑不变。偏好沿已有外观存储，非文档属性，正常重启恢复。
- 使用当前预览的标题层级与原始偏移。遇到更深标题，挂到最近一个比它浅的标题下，跳级不补零；例如 `H2 → H4 → H3 → H2` 显示 `1 → 1.1 → 1.2 → 2`。重复标题按各自位置编号；围栏内的 `#` 不计。正文编辑后随该预览快照重新计算。
- 只绘制视觉前缀，不写 `content.source`，不占用正文撤销，不改变标题文字/无障碍名称、锚点、自动目录、左栏目录、书签、阅读查找和章节路径。导出仍使用原始解析结果，不自动加编号。复用现有 GFM 解析和预览布局，无新增依赖。

## AI / MCP

不将跨文档的本机外观偏好附带开放给正文授权主体；不新增工具或改冻结协议。用户用外观设置切换；授权调用者可用既有 `markdown_toc_query_v1` 取得固定标题层级。[覆盖矩阵](../mcp/capabilities.csv)记录限制、替代入口、验收人与复查条件。

## 复现

```powershell
$env:MOSAICMIND_BROWSER_NODE_MODULES = "$PWD/docs/audit/browser-runtime/node_modules"
node scripts/check-cherry-workbench.mjs --heading-numbers-only
node scripts/check-cherry-workbench.mjs --heading-numbers-only --heading-numbers-negative-control
node scripts/check-cherry-workbench.mjs --toc-only
node scripts/check-cherry-workbench.mjs --outline-only
node scripts/check-cherry-workbench.mjs --objects-only
& scripts/run-markdown-chart-desktop.ps1 -Scenario heading-numbers
& scripts/run-checks.ps1
```

负例在隔离浏览器禁用 CSS 前缀绘制（DOM 数据仍在），应命中可见编号断言；桌面用独立 appId 和合成文档，不使用正常账户存储。

## 实测

| 范围 | 结果与证据（`docs/audit/`） |
| --- | --- |
| Edge | 编号专项 14 项，自动目录 32、左栏目录 33、对象与阅读查找 27 项通过，控制台错误 0。含分栏/窄窗阅读绘制、跳级/同名、键盘、编辑重算、撤销、锚点和 HTML 导出。`cherry-workbench-1795002201662/`、`cherry-workbench-1795002252973/`、`cherry-workbench-1795002286725/`、`cherry-workbench-1795002311281/`。 |
| 故障注入 | 保留数据但禁用 CSS 前缀后，命中实际绘制断言：`cherry-workbench-1795002229455/failure.json`。 |
| 隔离 Release / WebView2 | 33 项通过（其中编号专项 4 项），正常重启 6 项。验证偏好跨重启持久化、标题文字与文档版本不变。`cherry-heading-numbers-desktop-20261118194245/`。 |
| 工程 | 统一 9 项通过，Vitest 1,293 项、仓储集成 131 项，含外观旧记录回退和冻结 MCP 协议。`checks-20261118-194223-81018e22/`。 |

未手验真人中文 IME、物理 DPI、系统读屏；DOM 无障碍名称断言不替代读屏。未改 Rust 源码，以隔离 Release 编译运行复核，未重跑 Rust 单测。
