# Markdown 格式转换导出

转换读取点击时的 Markdown 草稿快照，不触发正文保存；输出经 Tauri 原生暂存、类型/大小校验和不可覆盖发布。可用格式：Markdown（平铺表格）、HTML、无样式 HTML、RTF、LaTeX、MediaWiki、reStructuredText、Textile、OPML、DOCX、PDF、PNG 长图、EPUB。DOCX 保留标题、段落、强调、列表与 GFM 表格；Windows PDF 保留文字层，可搜索、选择、复制中英文；PNG 为 2x 长图。EPUB 和网页/图像输出基于安全预览树。

复杂表格默认平铺，保留全部格值；版式格式可显式选保留合并，详见[复杂表格专项](markdown-complex-tables.md)。

只有 PDF 会尝试嵌入此笔记已授权的受管 PNG/JPEG。其他格式沿既有占位策略；远程与任意磁盘路径均不读取。原始 Markdown 与文档及资源仍是完整留存的入口。格式各自有结构损失，输出需检查。生产构建生成第三方声明，逐包记录完整许可文本。新接入的 remark-math、remark-gfm、KaTeX 和 Mermaid 均采用 MIT；Mermaid 的传递依赖还含 Unlicense、Apache-2.0 和 EPL-2.0/GPL-3.0 双许可包，按 EPL-2.0 许可文本分发。未加入 GPL 专用依赖。

扩展实现参考 GitHub 上的 [remark-math](https://github.com/remarkjs/remark-math)、[remark-gfm](https://github.com/remarkjs/remark-gfm)、[KaTeX](https://github.com/KaTeX/KaTeX) 与 [Mermaid](https://github.com/mermaid-js/mermaid)。Markdown 源文仍是唯一正文；数学只转换派生渲染树，KaTeX trust 关闭；Mermaid 使用 strict 安全级别、清除 foreignObject/脚本/外链。图表源码上限 32 KiB、SVG 上限 1.5 MiB；导出单次最多 20 图，失败保留源码。Mermaid 代码块图表与数学公式暂不扩展旧 DOCX/RTF 等文本转换语义。

ODT 未实现：OpenDoc 仍处预发布且 SDK 不稳定，本轮不将其作为发布运行依赖；可独立原型验证后再决定是否接入。PDF 不另行打包中文字体或引入 HTML 排版库；Windows 使用 WebView2 的系统字体与原生分页。PNG 继续用 html2canvas。

新格式仅从桌面可信 UI 可用。MCP v1 `documents_export_source` 的冻结输出只允许 `.md` / `.mosaicmap`，本功能未扩展旧 schema。覆盖清单登记为未接入；替代入口是 Markdown 导出对话框，验收人为产品负责人，复查条件是定义并验证独立版本化导出信封、授权、固定快照及发布回执。

可复用验收样本：[markdown-format-test.md](fixtures/markdown-format-test.md)，覆盖中文与组合字符、常见 Markdown/GFM、图片占位、原始 HTML、数学、Mermaid、五种 GFM Alerts 和脚注。格式测试验证安全 HTML 与扩展降级；DOCX/EPUB 解包检查正文及结构。

## Windows 可检索 PDF

- 从「当前文档 → 导出 → 转换为其他格式」选择「PDF（可检索）」。从点击时的标题和正文快照排版为 A4；生成阶段可取消，转换失败或取消可重试同一草稿。系统另存对话框确认新路径后，沿原暂存/回读/不可覆盖发布流程；发布回执不明时不自动重选路径或重发。
- 复用安全预览树和已清理的 Mermaid SVG，不重写原文。只对解析出的受管图片 ID 使用 `read_document_resource(noteId, id)`，原生核对绑定、类型、大小和哈希；缺失、未授权、非 PNG/JPEG、远程 URL、本地路径继续显示占位，界面报告未嵌入项。最多尝试 20 个不同资源 ID，按出现次数计入 8 MiB 原图预算；正文 4 MB、排版 16 MiB、输出 64 MiB。其它格式、附件和正文保存链不变。
- 复用 Tauri 已使用的 [webview2-com 0.39.1（MIT）](https://github.com/wravery/webview2-rs) 与 Windows bindings 0.62.2（MIT/Apache-2.0），通过系统 WebView2 的 `ICoreWebView2_16::PrintToPdfStream` 生成文本 PDF。不附带字体文件；字体覆盖和特殊内容依赖本机环境。无可调用打印接口时显式出错，不回退至不可检索栅格页。临时视图为无应用权限的空白窗口：限制导航、禁止新窗口/页面脚本/消息，CSP 禁止外部加载，仅开放内嵌图片、字体和样式；字体/图片就绪后打印，完成、取消或超时销毁。

## 验收

- `npm run test:markdown-format-render`：独立 Edge 对其余 12 种格式回归，检验 PNG 为 640px 宽并包含有效内容、DOCX/EPUB 签名，以及生产 Markdown 预览 worker。2026-11-06、07 的 12 格式结果属于旧栅格 PDF 实现，不当作新 PDF 证据。
- `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/run-searchable-pdf-desktop.ps1`：独立 appId、合成笔记/图片与真实 Windows 选取和另存；源文不变、禁止外发，检查实际文件文字层、中文搜索矩形、多页正文及图片大小/位置/像素。需要 audit 下 Playwright 运行环境及 QA 用 PyMuPDF。原生格式校验、暂存篡改拒绝和发布回读另由 `mindmap_io::` 单测验证。
- 尚不代表 Acrobat/第三方阅读器人工选取、不同 Windows/GPU/字体与长文压力验收；DOCX 目标应用与 EPUB 阅读器兼容仍待验。

### 2026-11-18 实测

- 隔离 Release 走通真实 Windows 选图、取消生成、重试固定草稿和另存；选中已有目标时拒绝并保留其原始字节。5 页 A4 样例的中英文可搜索和提取，65 段正文及末页完整；授权图片像素、宽度、对齐正确，另外 4 项保留占位。原文未变、检查期间无远程 Markdown 图片请求或主窗口控制台错误。证据：`docs/audit/searchable-pdf-20261118160949/`。
- TypeScript、lint、生产构建、前端 141 文件 / 1283 项、11 个非 PDF 格式专项、MCP 清单和 `mindmap_io::` 原生 4 项均通过。Rust 全量并行与串行各为 109 通过 / 2 失败；失败落在备份/恢复夹具删除时的 Windows 文件共享冲突（代码 32），改用独立临时目录后为 110 通过 / 1 失败，剩余失败为通用目录发布的 UTF-16 文件名用例（80070005）。全量原生未算作通过；日志见各次 `searchable-pdf-*` 审计目录。

### 2026-11-23 详情与选项卡补验

- 在分栏中保持详情关闭、第二个选项卡激活，从真实 Windows 保存对话框发布 5 页 A4 PDF。桌面流程 **11 项**、产物 **5 项**通过；原文未变，无远程 Markdown 图片请求，无主窗口控制台错误，进程正常退出。第 5 页的详情标题、折叠正文和两个选项卡标题及正文分别只出现一次，按原文顺序排列，均有可检索的文字层，不包含语法标记。
- 用单独的产物副本移除非活动页校验文本后，PDF 检查按预期失败。另有 24 项前端定向测试、11 种非 PDF 产物回归通过。本轮证据：`docs/audit/searchable-pdf-20261123103930/`（实际 PDF、提取文本、五页渲染及负例日志），非 PDF 证据：`docs/audit/markdown-format-render-1795401633968/`。
