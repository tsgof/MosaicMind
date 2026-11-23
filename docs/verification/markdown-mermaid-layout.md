# Mermaid · 持久宽度、高度和对齐

2026-11-22 · 可写分栏已接入；隔离浏览器与导出输入已验证，不是原生桌面发布验收。

在成功渲染的顶层图表下选择「图表布局」，选宽度「自动／50%／75%／100%」、左／中／右对齐，并可填写 100–800 的整数像素高度，再「应用布局」。留空只恢复自动高度；取消不写入；恢复默认后应用会移除所有布局标记。百分比相对图表的正文窗格。固定的是图表显示区域的高度，图形等比适配，可留空白，不裁切、不拉伸。阅读预览使用相同布局但没有编辑入口；看源码与放大不受持久布局改变。暂不支持拖动手柄。

````markdown
```mermaid mm-width=50% mm-align=right mm-height=240px
flowchart TD
  A --> B
```
````

- 沿用标准围栏和 `mermaid` 语言名，把宿主参数作为信息行的附加内容；旧的宽度／对齐标记继续支持，自动高度不写 `mm-height`。不使用任意 HTML、CSS 或上游 Cherry 专用尺寸标记。外部支持 Mermaid 且忽略其余信息串的阅读器可照常渲染，对齐与宽高不保证跨应用一致。测试对照解析前后为同语言、同图表源码的围栏，不宣称所有外部阅读器均兼容。
- 一次局部补丁只改变当前围栏信息行；区分重复图表，不重写 Mermaid 内容、周边 Markdown 或 CRLF。会话／版本、只读、候选输入、窗口与待应用正文编辑保护沿用原事务。未知元数据、嵌套或未闭合围栏不提供改写入口；解析出错仍显示源代码。
- 带样式 HTML、PNG、EPUB 与原生 PDF 的打印 HTML 输入复用显示规则；无样式 HTML 不带布局，Word 沿原代码段降级（完整 Mermaid 源码，不保留宿主布局）。Markdown 原文保存／导出保留信息行。现有表格重生成仍只接纳无额外信息的普通生成围栏；已设置布局的图表不列入替换候选。
- 对照 Cherry Markdown 0.11.13（`3a5868d51ce28634cafbf4259e4ff6e3eb36fb57`）`MermaidBubbleSession.js` 的布局写回；此阶段使用固定选项、显式确认和宿主既有 Mermaid 安全渲染。无新增依赖、外发或专用 MCP 命令；通用写回仍需既有 `notes_patch` 授权。

## 高度补验

- 固定上游 0.11.13：实际渲染 `#300px #200px #right` 得到 200 px 图表区域（`docs/audit/cherry-mermaid-height-upstream-1795359444792/`）；宿主沿现有表单和白名单扩展 `mm-height`，不移植拖拽或第三方标记。
- 浏览器布局 **6** 场景通过：非法值禁止应用，键盘取消、过期保护、重复图精确写回，分栏及 520px 阅读实际高度 240 px，HTML 和打印 SVG 保留高度、无样式 HTML 不含设置，单独清空高度、撤销／重做及恢复默认。证据 `docs/audit/markdown-mermaid-layout-1795359547470/`；强制忽略高度和宽度的负对照均命中几何断言。
- 页签 **13**、表格图表重生成 **8**、放大与定位 **21** 项回归通过，见 `docs/audit/markdown-mermaid-height-browser-20261122-230013.log`；非 PDF 格式渲染通过，见 `docs/audit/markdown-mermaid-height-format-20261122-230039.log`。Word XML 仍含原图表代码，不带高度元数据。
- 九项工程检查通过：全量 1,479 项、集成 132 项，含类型、lint、生产构建和 Worker。证据 `docs/audit/checks-20261122-225947-da161e8a/`。
- 未重跑原生 WebView2、真实 PDF 文件、Office 实机、实体读屏和物理 DPI。

## 复验（以下旧证据为宽度／对齐首版）

```powershell
$env:MOSAICMIND_BROWSER_NODE_MODULES = (Resolve-Path docs/audit/cherry-browser-tools/node_modules).Path
$env:MOSAICMIND_CHROMIUM = 'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'
node scripts/check-markdown-mermaid-layout.mjs
node scripts/check-markdown-mermaid-layout.mjs --negative-ignore-width
node scripts/check-markdown-mermaid-layout.mjs --negative-ignore-height
node scripts/check-markdown-mermaid-tabs.mjs
node scripts/check-cherry-workbench.mjs --mermaid-only
node scripts/check-markdown-table-chart-refresh.mjs
npm test
npm run test:markdown-format-render
```

- 布局浏览器 **6 项**，控制台错误 **0**：取消、预览过期、重复图精确写回、分栏与 520px 阅读的真实几何、切源码、HTML／打印 HTML、撤销／重做／重置。证据 `docs/audit/markdown-mermaid-layout-1795354862603/`。仅在隔离浏览器将图像强制 100% 后，50% 几何断言按预期失败。
- 源码页签 **13 项**、图表放大／定位 **21 项**、表格重生成 **8 项**通过。旧定位断言误用兼容 textarea 的 inner scroll；按投影模式改测实际 CodeMirror 滚动区域中的光标。历史 `--mermaid-caret-negative-control` 本次没有触发失败，不作为通过依据。
- 全量测试 **1,465 项**、集成 **132 项**、类型、lint、生产构建、格式渲染和能力矩阵通过：`docs/audit/mermaid-layout-final-20261122214009/`。
- 未补跑原生 WebView2、实际 PDF 文件、Office 实机、物理 DPI 或读屏。Word 降级通过解包 DOCX 的正文 XML 验证，非 Office 界面验证。
