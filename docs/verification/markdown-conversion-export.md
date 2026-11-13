# Markdown 格式转换导出

转换读取点击时的 Markdown 草稿快照，不触发正文保存；输出经 Tauri 原生暂存、类型/大小校验和不可覆盖发布。可用格式：HTML、无样式 HTML、RTF、LaTeX、MediaWiki、reStructuredText、Textile、OPML、DOCX、PDF、PNG 长图、EPUB。DOCX 保留标题、段落、强调、列表与 GFM 表格；PDF 采用页面栅格化以支持本机中文字体，文字不可搜索/复制；PNG 为 2x 长图。EPUB 和网页/图像输出基于安全预览树。

转换不自动读取受管资源、远程图片或本地路径，相关图片会缺失/呈占位；导出原始 Markdown 或文档及资源仍是携带资源的入口。格式各自有结构损失，输出需检查。生产构建生成第三方声明，逐包记录完整许可文本。新接入的 remark-math、remark-gfm、KaTeX 和 Mermaid 均采用 MIT；Mermaid 的传递依赖还含 Unlicense、Apache-2.0 和 EPL-2.0/GPL-3.0 双许可包，按 EPL-2.0 许可文本分发。未加入 GPL 专用依赖。

扩展实现参考 GitHub 上的 [remark-math](https://github.com/remarkjs/remark-math)、[remark-gfm](https://github.com/remarkjs/remark-gfm)、[KaTeX](https://github.com/KaTeX/KaTeX) 与 [Mermaid](https://github.com/mermaid-js/mermaid)。Markdown 源文仍是唯一正文；数学只转换派生渲染树，KaTeX trust 关闭；Mermaid 使用 strict 安全级别、清除 foreignObject/脚本/外链。图表源码上限 32 KiB、SVG 上限 1.5 MiB；导出单次最多 20 图，失败保留源码。结构图与数学暂不扩展旧 DOCX/RTF 等文本转换语义。

ODT 未实现：OpenDoc 仍处预发布且 SDK 不稳定，本轮不将其作为发布运行依赖；可独立原型验证后再决定是否接入。PDF 未采用 pdfmake，因为此实现需保留当前工作区已选的 html2canvas/jsPDF 栅格化路径，避免未嵌入 CJK 字体造成乱码。

新格式仅从桌面可信 UI 可用。MCP v1 `documents_export_source` 的冻结输出只允许 `.md` / `.mosaicmap`，本功能未扩展旧 schema。覆盖清单登记为未接入；替代入口是 Markdown 导出对话框，验收人为产品负责人，复查条件是定义并验证独立版本化导出信封、授权、固定快照及发布回执。

可复用验收样本：[markdown-format-test.md](fixtures/markdown-format-test.md)，覆盖中文与组合字符、常见 Markdown/GFM、图片占位、原始 HTML、数学、Mermaid、五种 GFM Alerts 和脚注。格式测试验证安全 HTML 与扩展降级；DOCX/EPUB 解包检查正文及结构。

`npm run test:markdown-format-render` 在独立 Edge 临时配置中调用相同转换器，实际写出全部 12 种格式到忽略目录 `docs/audit/markdown-format-render-<时间戳>/`。检查包括 PDF.js 全页解码/渲染与每页非空像素、PNG 浏览器解码/尺寸/非空像素、DOCX/EPUB/PNG/PDF 文件签名。2026-11-06 检查通过：12/12 生成；PDF 2 页（893×1263 渲染像素/页），两页均含可见内容；PNG 1588×3100，含 62,287 个采样非白像素。渲染截图为该 audit 目录下 `pdf-page-1-rendered.png`、`pdf-page-2-rendered.png` 和 `png-rendered.png`。实际渲染发现 DOCX 的 Node Buffer 打包方式不能在浏览器执行，以及 EPUB UMD 包需按浏览器方式加载；已修复，并恢复其临时全局变量。渲染检查还发现 PDF 分页会让小节标题孤立在页尾，现调整切片边界使标题与后续内容保持同页。

2026-11-06 扩展复验：Edge 独立临时配置 12/12 格式生成；PDF 三页、PNG 长图均有内容，实际页图确认公式、Mermaid 节点标签、五类提示块、脚注与自适应宽表格可读。Vitest 61 项专项、完整前端 1,018 项、typecheck、lint、production build 通过。证据保留于忽略目录 docs/audit/markdown-format-render-1793959791735/。

2026-11-07 PNG 长图修复：原 PNG 误用 PDF 的 794px 页面画布与 48px 内边距，生成 1588px 宽图，不符合窄长图用途。PNG 现使用独立 320px 画布、10px 内边距及 2x 输出；Edge 实渲染检查要求最终宽度为 640px。后续对照用户提供的标准图，发现 PNG 临时 DOM 缺少标题、段落、代码块、行内代码、列表和表头等基础样式，且正文仅 8px；现加入专用栅格样式并调至 12px，提示块类型、语法高亮、表格和扩展内容均有清楚层级。正文已有一级标题时也不再重复插入文档名。Edge 全格式实渲染通过：PNG 640×3830，顶部文字及页面像素检查通过；PDF 保持 3 页。最终证据位于忽略目录 docs/audit/markdown-format-render-1794046451723/。

以上是转换器及其浏览器渲染验证，不是用户桌面端原生选址/暂存/发布的端到端验收。PDF 仍为不可搜索的栅格页；图片资源按既有策略显示占位，不读取远程或本地文件。EPUB 阅读器和 DOCX 目标应用打开验证仍待完成。原生暂存/发布边界由 artifact tests 验证。
