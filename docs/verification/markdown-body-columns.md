# Markdown · 正文多列排版

在可写 Markdown 工作台选择「插入 → 多列排版」，或在命令面板搜索「多列排版」。默认插入两列并选中「第一列」，可直接改字。插入只在整段之后或顶层空行进行，不覆盖选区、拆段或转换已有区块；代码围栏和已有面板中拒绝写入。一次撤销移除整个模板。

```markdown
::: cols
### 现状

线下提交申请。
::
### 改进

在工作台提交。
::
### 结果

减少重复录入。
:::
```

每个独占一行的 `::` 开始一列。支持普通 Markdown（包括标题、列表、围栏、表格、引用链接），围栏内定界符仍为字面。也识别无空格的 `:::cols`、旧 `2cols`／`3cols` 和 `left`／`center`／`right`／`justify`（含短别名）。旧别名按指定列数补齐，超出的文字留在末列。未闭合、附加任意属性或嵌套面板不生效，不开放任意 HTML。独立 Markdown 原文保留作者语法。

## 对标与宿主差异

- 固定 Cherry Markdown 0.11.13（`3a5868d51ce28634cafbf4259e4ff6e3eb36fb57`，Apache-2.0），开启 `engine.syntax.panel.enableAlign`／`enableCols` 并配置 `toolbars.toolbar: ['align']`。`core/hooks/Panel.js` 提供语法和列分割，`toolbars/hooks/Align.js` 提供原版入口；`sass/markdown.scss` 提供等宽、180px 最小列宽、对称留白和点线样式。沿用相关样式规则，适配宿主主题和容器，不引入 Cherry 预览器或新依赖。
- 实测上游 1040px 分栏、实际预览 453px 时三列需要约 540px 横向空间；520px 纯阅读窗口才触发上游堆叠。按确认的宿主方案，新建归「插入」而非「对齐」；正文能为每列提供 180px 时等宽并排，否则按源顺序堆叠，最多十列参与等宽布局；十列以上始终堆叠。没有新顶栏按钮，不因布局变化改正文。超宽代码或表格仍沿各自的局部滚动。
- 阅读模式不展示插入。打印 HTML、静态 HTML、剪贴板、Word 和文本格式顺序展开各列，优先保留文字、表格及可提取顺序，不承诺导出后的并排布局。尚无独立 `bodyColumns` 外部工具；已获授权的外部客户端可经固定快照 `notes_patch` 写入该语法，冻结格式契约不变。

## 验收

```powershell
$env:MOSAICMIND_CHROMIUM='C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'
node scripts/check-cherry-body-columns-upstream.mjs docs/audit/cherry-markdown-0.11.13.tgz
node scripts/check-markdown-body-columns.mjs
node scripts/check-markdown-body-columns.mjs --negative-force-single # 应在宽栏布局断言失败
npm test -- src/services/cherryColumns.test.ts src/services/cherryTabs.test.ts src/editor/markdownTabsInsert.test.ts
npm run test:markdown-format-render
```

- 上游 4 个观察，证据 `docs/audit/cherry-body-columns-upstream-1795409867202/`。宿主隔离浏览器 2 场景（`docs/audit/markdown-body-columns-1795410573578/`）：浅色宽分栏等宽、深色窄分栏及手机预览堆叠、同窗回宽栏、键盘／鼠标插入、编辑焦点与首列选区、一次撤销、围栏拒写、阅读隐藏入口。格式专项检验 HTML、打印输入、剪贴板、DOCX XML 和 RST 的顺序；文件未在 Office 或原生 PDF 中补验。强制单列负对照在宽栏几何检查失败。
- 当前 Windows 虚拟机控制服务不可达，未跑本功能的原生桌面、真实输入法、实体 DPI 或读屏。
