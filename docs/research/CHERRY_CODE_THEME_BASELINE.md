# Cherry 独立代码配色：原版基线

2026-11-26。以下记录原版实测与实施前的宿主差距；方案已获批准，生产接入及验收见[代码主题专项](../verification/markdown-code-theme.md)。

## 固定环境

- Cherry Markdown `0.11.13`，提交 `3a5868d51ce28634cafbf4259e4ff6e3eb36fb57`，固定 npm 浏览器包（复现助手校验 SHA-512）。隔离 Windows Edge、`zh_CN`、默认 `edit&preview`；先用默认工具栏，再用 `toolbars.toolbar: ['bold', 'codeTheme']` 单独启用。验证浅色、深色、1200px 与 520px；不是 Cherry 桌面或 Milkdown。
- 合成夹具含标题、正文、行内代码、JavaScript 长行和纯文本代码块。每个主题均比较实际计算色、原 Markdown、正文色、行内代码色和源码区文字色；换行用真实代码块宽高、滚动宽度验证。对照脚本不读 MosaicMind 数据库或系统剪贴板。

## 原版动作与实际结果

| 原版动作 | 实际结果 | 证据与状态 |
|---|---|---|
| 打开默认工具栏 | 即使有高亮，默认也不显示「代码主题」入口；显式注册才出现代码图标和原版下拉。 | 默认 `01-default-toolbar`，启用 `01-original-menu`；已实测。 |
| 从下拉选择主题 | 自动换行在首行，分隔线后依次为 `light`、`dark`、`one light`、`one dark`、`vs light`、`vs dark`、`solarized light`、`tomorrow dark`、`okaidia`、`twilight`、`coy`。11 项逐一切换；例如浅色页面的 `one dark` 代码底色为 `rgb(40, 44, 52)`，关键字为 `rgb(198, 120, 221)`。正文、行内代码和源码区文字色不变，Markdown 字节不变。 | `theme-*` 对照值、`02-dark-code-light-page`；已实测。 |
| 点「自动换行」 | 不改主题，长行从 533px 宽内换行切到可横向滚动，滚动宽度 1796px。换行与主题刷新后都保留；改页面主题不清除已选代码配色。 | `03-wrap-toggle`、`04-reload`、`05-narrow-dark-menu`；已实测。 |
| 主题交给富文本输出 | 固定产物的 `Previewer.getValue` 会附上 `data-code-block-theme`，富文本复制路径也引用它。 | 源码核对；未验系统剪贴板、HTML 导出独立打开、PDF 或其他格式。 |

## MosaicMind 现状与建议

现有分栏／阅读预览用 `lowlight` 生成 `hljs-*`，代码块与语法色跟随工作台、纸面及自动配色，长行横向滚动；已存在的代码复制、语言选择、折叠和就地编辑各有独立路径。本项不需要替换解析器、重写 Markdown 或重建编辑器。

1. 按原版启用配置复用 **代码图标、下拉、换行分隔、11 个主题的名称与次序以及选中态**。沿用现有语法树，把上游主题的颜色映射到 `hljs-*`，不加第二套高亮运行时。Cherry 主包声明 Apache-2.0，但打包样式有独立 PrismJS 主题注释；实现前分别核对样式和图标的来源、许可证及适用声明，不按主包许可证一并推定。
2. 请求批准两项宿主差异：**新增「跟随工作台」作为默认**，保留老用户的颜色、纸面、自动配色及默认不换行；显式主题才覆盖代码块配色。**首批只作用于分栏／阅读预览的围栏代码块**，不改变源码或即时编辑高亮、行内代码、富文本复制及各导出格式；上游富文本行为另立验收，不算对齐。独立换行也只作用于这些块，行号与逻辑行对应，长块折叠、就地写回和复制全文保持原样。
3. 偏好沿现有本机保存和重试链，不写正文、不进入撤销；为设置提供类型化读取和修改能力，复用既有身份与偏好授权并评估独立版本工具。不能按「只是本机」自动豁免，也不允许任意模拟点击。正式验收覆盖同夹具 11 色、默认回退、换行与行号、跨主题重载、键盘与高对比、代码折叠／复制回归及隔离桌面重启。

## 复验

```powershell
$env:MOSAICMIND_CHROMIUM = 'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'
node scripts/check-cherry-code-theme-upstream.mjs docs/audit/cherry-gap-2026-11-26/cherry-markdown-0.11.13.tgz
npm test -- src/editor/MarkdownPreview.test.tsx src/services/markdownFormatExport.test.ts
```

- 默认配置 1 个观察点：`docs/audit/cherry-code-theme-default-upstream-1795676262215/`。
- 显式启用 16 个观察点：`docs/audit/cherry-code-theme-enabled-upstream-1795676265049/`。两组浏览器错误均为 0，原始颜色、尺寸、进程身份及截图见各目录。
- 本地现有预览与格式导出定向检查 2 个文件、26 项通过：`docs/audit/cherry-gap-2026-11-26/code-theme-local.log`。未运行生产功能验收，因为没有实现或改动生产代码。
