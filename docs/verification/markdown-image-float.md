# Markdown · 图片浮动绕排

在分栏预览的受管图片旁点「调整图片」，从「图片对齐」选「左浮动」或「右浮动」，然后应用。和普通左／右对齐不同，紧接着的正文段落可沿图片另一侧流动。阅读预览显示布局，不提供写入控件。建议将图片单独放在一个段落，后面接要绕排的正文。

- 预览列内容宽度达到 520 CSS px，顶层普通段落可绕排；显示宽度最多占列宽的 55%，不改已保存宽度。标题／列表／表格不绕排，最多影响紧邻的一个后续段落。窄列、嵌套块和图像链接回退到对应的普通块对齐。
- 应用复用现有图片局部事务：仅新增或修改该引用的 `:image[…]{width="240px" align="float-right"}` 表现元数据，原图、替代文字、标题、共享定义及其他引用保持不变。拖宽保留浮动方向；撤销／重做沿正常编辑历史。即时编辑仍显示原有缩略图，不承诺原位绕排。
- Markdown／文档包保留原语法。HTML、打印／PDF 输入、PNG 与 EPUB 不保留浮动；已有导出路径若提供图片字节则用普通块对齐，否则仍沿用占位规则。Word 对浮动图片输出带替代文字的占位，不嵌入图片，也不承诺 Word 原生绕排。冻结的 `markdown_image_v1`／`markdown_images_v1` schema 不变：查询将浮动投影为同方向的块对齐，旧工具不接受浮动值。

## 对照与验收

固定 Cherry Markdown 0.11.13（Apache-2.0）`utils/imgToolHandler.js` 与 `utils/image.js`：图片浮层有普通左／居中／右对齐，以及独立「左浮动／右浮动」。上游点击会把 `#float-left`／`#float-right` 写进图片 alt。宿主保留相同中文名称与实际绕排行为，但使用已有图片调整面板及宿主原文包装，不复制上游的 alt 标记、装饰按钮或浮层写回。独立设置宽度、阅读只读和窄栏回退为本地适配。

```powershell
$env:MOSAICMIND_CHROMIUM='C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'
$env:MOSAICMIND_BROWSER_NODE_MODULES=(Resolve-Path 'docs/audit/cherry-browser-tools/node_modules').Path
node scripts/check-markdown-image-float-upstream.mjs docs/audit/cherry-markdown-0.11.13.tgz
node scripts/check-markdown-image-float.mjs
node scripts/check-markdown-image-float.mjs --negative-no-float # 应在实际浮动断言失败
node scripts/check-cherry-workbench.mjs --images-only
node scripts/check-cherry-workbench.mjs --image-viewer-only
npm run test:markdown-format-render
```

- 上游 **2**、宿主 **3** 场景通过；覆盖左右浮动、实际文字几何、后续标题清除、保持等比、拖宽／撤销／重做、阅读只读和窄栏回退。证据 `docs/audit/cherry-image-float-upstream-1795356956335/`、`docs/audit/markdown-image-float-1795357329582/`。禁用浮动的负对照命中断言，日志 `docs/audit/markdown-image-float-targeted-20261122-222209.log`。
- 图片调整 **41**、查看器 **18**、正文选项卡 **3** 项／场景通过，浏览器无错误。证据 `docs/audit/cherry-workbench-1795357538077/`、`cherry-workbench-1795357577067/`、`cherry-tabs-host-1795357520318/`。聚合初轮两项图片回归误入通用检查后失败；按上述直接入口重跑通过。
- 全量 **1,477** 项、集成 **132** 项、九项工程检查通过，见 `docs/audit/checks-20261122-222108-ccd544ff/`。通用格式渲染重试 **11** 种通过，见 `docs/audit/markdown-format-render-1795357473090/`；专项另断言打印 HTML 的普通块布局及 Word XML 占位。未补跑原生 WebView2、实际 PDF、Office 实机、实体读屏或物理 DPI。
