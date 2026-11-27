# Markdown 预览代码主题与自动换行

2026-11-26。分栏或阅读预览时，从编辑器工具栏「代码主题」图标进入 Cherry 下拉菜单，可独立开关「自动换行」、选 11 种原版主题或恢复「跟随工作台」。初次使用仍跟随工作台且不换行，既有配色不迁移。窄窗可滚动；方向键、Home/End 与 Esc 沿现有写作菜单。

## 对照与边界

| 原版行为 | 宿主结果 |
|---|---|
| 工具栏代码图标、换行分隔、11 个主题、当前项标记 | 复用 0.11.13 glyph、次序和菜单布局；额外增加默认的「跟随工作台」。 |
| 代码块底色与语法色独立于正文和应用主题 | 原版颜色映射到现有 lowlight 高亮，不重复解析或引入 Prism 运行时；分栏／阅读只作用于 Markdown 围栏代码块。源码、即时编辑、行内代码、缩进代码块及 Mermaid 不变。 |
| 代码换行独立，主题和换行跨重载 | 沿现有本机偏好和失败重试；启用行号时仍每逻辑行一个数字。折叠与复制继续使用原源范围及文本。 |
| 上游富文本路径携带代码主题 | 按批准范围，本项目预览主题和换行不进入富文本复制、导出或正文事务。 |

上游版本、同夹具截图和取舍见[原版基线](../research/CHERRY_CODE_THEME_BASELINE.md)。样式与图标来自固定 Cherry 0.11.13 发布包；[调色来源及许可证](../../vendor/cherry-code-palettes/NOTICE.txt)、[分发声明](../../public/EDITOR-THIRD-PARTY-NOTICES.txt)。

## AI/MCP

`markdown_code_appearance_v1` 使用独立的代码外观授权，正文、背景及正文颜色授权均不包含它。`get/change/reset/retry` 只操作本机偏好，写入带 `sessionId`、`expectedVersion` 和固定 `operationId`，撤权后不披露数据。同 ID 取原回执；失败重试用新 ID。范围、模式、写入和保存链都不随主题改变。未更改冻结工具结果或 `scope_get.actions`。

## 复验

```powershell
$env:MOSAICMIND_CHROMIUM = 'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'
node scripts/check-markdown-code-theme.mjs
node scripts/check-markdown-code-fold.mjs
npm test -- src/application/markdownCodeAppearanceTool.test.ts src/editor/MarkdownPreview.test.tsx src/services/markdownFormatExport.test.ts
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/run-checks.ps1
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/run-markdown-chart-desktop.ps1 -Scenario code-theme -CdpPort 19978
```

- 隔离 Edge 16 项通过，浏览器错误 0：逐项计算色、默认回退、逻辑行号、原文和非目标范围不变、重载、阅读、即时编辑无入口、窄窗高对比及键盘。证据 `docs/audit/markdown-code-theme-1795678168749/`。
- 折叠／全文复制 27 项、代码语言切换 20 项、代码正文编辑 18 项通过，证据 `docs/audit/cherry-code-fold-1795678535479/`、`docs/audit/cherry-code-language-1795678630930/`、`docs/audit/cherry-code-body-1795679098656/`。正文编辑脚本按实际局部投影校验模拟 IME，并精确匹配编辑按钮。预览、格式导出、MCP 授权／取消／幂等／冲突和重试定向测试 27 项通过。
- 独立 Windows WebView2 Release 首次、冷重启各 6 项通过；核对独立进程与数据身份、偏好保存、源码字节不变和正常关闭，控制台错误 0。证据 `docs/audit/cherry-code-theme-desktop-20261126153435/`。
- 工程检查 9 项通过，含全量测试 1,590 项、集成测试 139 项：`docs/audit/checks-20261126-153435-faf0d305/`。真人 IME、实体读屏和 DPI、真实模型及独立 MCP SDK 未验；原生只跑本专项 Release，未重跑 Rust lib 测试。
