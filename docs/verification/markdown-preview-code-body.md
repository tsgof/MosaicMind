# R02 · 分栏代码正文实时编辑

2026-11-21 · **已接入。** 用户确认「边打字边写回，不用确认」；不改[折叠](markdown-preview-code-fold.md)或[切换语言](markdown-preview-code-language.md)的原有入口和语义。

## 原版对照

固定 `Tencent/cherry-markdown` 基础库 **0.11.13** / `3a5868d51ce28634cafbf4259e4ff6e3eb36fb57`，`zh_CN`、`edit&preview` 与 `previewOnly`；启用 `editCode`、`changeLang`、`copyCode`、`expandCode`（上游 `expandCode` 默认关闭）。复用 Apache-2.0 的 `sass/icons/uEA5C-edit.svg` 铅笔、`utils/codeBlockContentHandler.js` 的 CodeMirror 浮层形态及 `sass/previewer.scss` 定位；补宿主配色、语义按钮与键盘，不引入运行时依赖。

| 上游动作／实际结果 | MosaicMind 当前结果 | 证据 |
|---|---|---|
| 悬停右上铅笔，点开贴块 CodeMirror，显示行号并自动折行 | 原铅笔和贴块浮层；Tab/Enter 也能打开，自动聚焦 | 上游 `01–02`；本地 `r02-body-01`、`02` |
| 普通输入实时改主编辑器；Esc 不回滚，外点关闭 | 已确认输入直接写回左侧；无应用按钮，Esc/外点退出不回滚；Ctrl+Z／重做共享宿主撤销栈 | 上游 `03–05`；本地即时源码、退出与连续键入分组；WebView2 保存/重启 |
| 全选替换会吞掉闭合围栏前的换行 | 保持闭合围栏独立一行；提前闭合的内容不写回，允许原地修正，Esc 只放弃未写入部分 | 上游 `06`；本地完整替换、CRLF、原文边界与故障注入 |
| 折叠长代码块点击编辑先展开；深色窄窗可编辑 | 同行为；高对比可见，预览异步更新不夺焦 | 上游 `07–08`；本地长块、兼容模式、深色窄窗、高对比 |
| 纯预览无铅笔 | 仅可写分栏显示；首期只开放闭合的顶层普通围栏；Mermaid、引用/嵌套、缩进及未闭合块用源码 | 上游 `09`；本地只读/阅读负例与范围单测 |

## 正文、保存与权限

- 浮层没有独立保存或文档撤销栈。每次有效编辑重验活动会话、本地版本、固定原文和 UTF-16 范围，再走与原编辑器共同的局部正文事务；首个输入与之前历史分隔，随后按普通连续键入分组。只改正文，保留围栏、语言、附加参数和其他块。已确认内容自动保存沿原延时、固定快照/回执与恢复链，不逐键提交 SQLite。
- 原位范围：文档至多 262144 UTF-16 单元、单块原文至多 16384，LF/CRLF 保持。IME 组合期间不写入候选，完成后才同步；不接受会提前闭合围栏的内容。外部版本变化不会自动重定位，已停止的浮层可复制。被拒或输入法候选占用未完成保护；Esc 可退出（不截断候选），此前已写回的内容不回滚。
- `note.code_body.typing` 只属于本地窗口，不对外暴露焦点、键盘或浮层内容。外部用授权的 `notes_read` 获取固定原文、用 `notes_patch` 显式写入；不扩冻结 v1，也不把本机验收计为 MCP 已覆盖。例外和复查条件见能力矩阵。

## 复现与证据

```powershell
node scripts/check-cherry-code-body-upstream.mjs docs/audit/cherry-markdown-0.11.13.tgz
node scripts/check-markdown-code-fold.mjs --body
node scripts/check-markdown-code-fold.mjs --body --negative-allow-body-fence
node scripts/check-markdown-code-fold.mjs --language
node scripts/check-markdown-code-fold.mjs
powershell -ExecutionPolicy Bypass -File scripts/run-markdown-chart-desktop.ps1 -Scenario code-body
npm test
```

- 上游 9 条观察，控制台错误 0：`docs/audit/cherry-code-body-upstream-1795250650152/`。本地同夹具 18 项（含标准/兼容、CDP 合成 IME、版本冲突、焦点和高对比），控制台错误 0：`docs/audit/cherry-code-body-1795250774797/`。去掉闭合校验后在目标断言失败：`docs/audit/cherry-code-body-1795250631414/`。
- 语言和折叠浏览器回归分别 20、27 项通过：`docs/audit/cherry-code-language-1795250613383/`、`docs/audit/cherry-code-fold-1795250624579/`。全量前端 158 文件、1412 项；Lint、生产构建和 MCP 清单检查通过。
- 隔离 Windows Release 9 项、正常重启 4 项通过，控制台错误 0。验证浮层不关闭即可自动保存到 SQLite，Esc 不回滚，撤销／重做后再保存，重启恢复精确正文。两个进程均正常关闭。证据：`docs/audit/cherry-code-body-desktop-20261121164614/`。
- **待验**：真人 Windows 中文输入法、读屏和物理触屏；合成 IME 并非物理键盘或真实候选器验收。
