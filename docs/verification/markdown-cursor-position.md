# Markdown · 状态栏行列号

2026-11-22 · 工作台已接入，隔离浏览器已验；不是原生桌面发布验收。

源码、分栏与即时编辑的底部状态栏显示 `行 1 · 列 1` 等**主光标源码位置**，阅读预览不显示。行列从 1 开始；软换行不增加源码行数，制表符算 1 列，代理对 Emoji 占两个 UTF-16 位置。普通选区跟随光标所在端，多选区跟随 CodeMirror 主选区；全文与多选区字符／中英文统计保持原口径。位置是只读文本，不抢焦点，也不配置成每次移动都播报的 live region。

对照 Cherry Markdown 0.11.13（`3a5868d51ce28634cafbf4259e4ff6e3eb36fb57`）的 `CursorPosition`：两者均从 CodeMirror 主选区的 `head` 推导列。宿主改用从 1 开始的显示，复用既有编辑器更新事件，标准、中文兼容与即时输入投影同源。没有新建编辑事务、快捷键、设置、统计档位或远程游标接口。

## 复验

```powershell
$env:MOSAICMIND_CHROMIUM = 'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'
node scripts/check-markdown-cursor-position.mjs
node scripts/check-heading-input.mjs
node scripts/check-ui-workbench.mjs --viewport-only
npm test
npm run test:integration
npm run typecheck
npm run lint
npm run build
```

- 行列号专项 **17 项**通过、浏览器错误 **0**：标准及兼容输入、CRLF、制表符和 Emoji、软换行、查找、反向及多选区、编辑与撤销、四模式、换文档、410px 深色底栏。证据 `docs/audit/markdown-cursor-position-1795352532442/`。
- 标题输入布局 **120 项**、工作台视口 **56 项**通过：`docs/audit/heading-input-1795352540049/`、`docs/audit/ui-workbench-1795352575741/`。
- 标题输入的旧 `--negative-control` 本次未能重现其历史失败（退出 0）；当前预览已移除造成换行的常驻格式说明，不把旧负对照计为本轮通过。日志 `docs/audit/markdown-cursor-engineering-20261122210247/heading-negative.log`。
- 全量测试 **1,442 项**、集成 **132 项**、类型、lint、写作动作契约、能力矩阵、两个生产 Worker 及生产构建通过。日志 `docs/audit/markdown-cursor-engineering-20261122210247/`。
- 未重跑原生 Tauri/WebView2、真实中文输入法、实体读屏和物理 DPI。结构统计由[独立专项](markdown-structure-stats.md)验收，不计入本轮行列号历史检查。
