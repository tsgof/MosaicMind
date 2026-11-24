# Cherry 交互待实现：阅读、资源与互操作

返回[总索引与约束](CHERRY_IMPLEMENTATION_BACKLOG.md)。`C/`、`D/` 指固定上游路径。此页将纯查看、资源动作和正文写入分开，不用一个「编辑」按钮混装。

## R01 正文图片查看器

**已接入。** 分栏与阅读沿用 Cherry 桌面端 Viewer.js 原版全屏灯箱：缩放、拖动、旋转、翻转、重置；同文档已加载且核验通过的相邻图片可切换和播放。关闭后回到图片，不修改正文或图片。见[授权与专项](../verification/markdown-image-viewer.md)。

- **直接复用** Cherry 桌面端锁定的 Viewer.js 1.11.8（MIT）及原版 CSS；宿主仍控制授权、资源租约和模态生命周期。不整篇预加载，不接管调整尺寸手柄。
- **验收** 大图、缺失/解码失败、权限撤销、连续开关和 URL 清理；阅读模式也能打开但不写入、无网络请求。如果增加「导出原图」，单独走受管资源授权和宿主文件流程，不把图片查看等同于外发或路径可读。

## R02 预览代码块折叠、改语言与就地编辑

**折叠、普通围栏切换语言和正文实时编辑已接入。** [切换语言](../verification/markdown-preview-code-language.md) · [正文编辑](../verification/markdown-preview-code-body.md)。 固定 Cherry 0.11.13 的 `codeBlock.expandCode: true` 对照：超过 10 个正文行的围栏代码默认折叠，底部遮罩展开、右上角收起。折叠只改变本机分栏／阅读视图；复制仍取完整代码，阅读查找跳到裁剪范围外的命中时自动展开。上游默认关闭选项，本项目在工作台启用该配置；功能矩阵、宿主适配和待验项见[专项](../verification/markdown-preview-code-fold.md)。

- **正文编辑**：按用户确认保留原版铅笔、带行号贴块浮层和实时写回，不设确认按钮。只在可写分栏编辑闭合顶层普通围栏；不把预览序号当源码位置，不复制上游全选导致围栏粘连的问题。Esc 退出不回滚，撤销走宿主历史。
- **验收** 长短块、复制全文、阅读查找、减少动效、窄窗、光标返回；如修改语言/内容，保留围栏、原换行、非目标命令及源码标记，验过期、权限、IME、撤销与工具一致。

## R03 脚注原地预览

**已接入，浏览器对照通过。** 分栏／阅读悬停既有 GFM 脚注编号显示原版卡片结构，Tab 聚焦亦可查看，方向键下进入卡片，Esc 退出；正文编号仍跳至定义，卡内回链返回当前引用。重复引用独立定位，缺失定义无卡片。

- 从当前安全预览树渲染富文本，不镜像 DOM、不加外部媒体加载、不打开第二个编辑器。源码语法、保存与撤销不变；不提供外部窗口控制 API。运行证据、浏览器／人工边界见[脚注专项](../verification/markdown-preview-footnotes.md)。

## R04 公式复制与导出

**LaTeX／MathML 复制、PNG／JPG 下载已接入。** 分栏或阅读点击公式，从原版分组操作当前式子，不改正文。[R04 专项](../verification/markdown-formula-copy.md)记录与 [KaTeX 原版](../verification/markdown-formula-actions-baseline.md) 的对照、快照保护、重试及验收；不呈现未接入的格式。

- **借鉴** 指向具体公式和格式菜单；已从同快照的原文区间拿公式，不从字体布局逆推。用现有 KaTeX／html2canvas 离线输出并限制单公式大小，不引入 MathJax。隔离 Windows 新格式已验；来宾无 Word，编辑性未验；不伪造 SVG。AI/MCP 可查询授权范围内公式原文或生成批准产物，不能读系统剪贴板。
- **验收** 行内/块公式、未知命令、重复式子、读屏、复制精确性、超限与失败；导出候选需目标软件验证，不承诺所有公式能在所有格式往返。

## R05 Mermaid 源码切换与图表布局

**只读页签已接入。** 在分栏／阅读的图表内切换「预览／源码」，支持复制本图源码；放大／滚动和返回正文围栏仍在。另有独立的[持久宽度、高度及对齐入口](../verification/markdown-mermaid-layout.md)，只写围栏附加信息；不支持拖动。[R05 验收](../verification/markdown-mermaid-tabs.md)。`C/toolbars/PreviewerBubble.js` 有只读源码页签，`C/toolbars/MermaidBubbleSession.js` 有图表缩放边界、尺寸与对齐写回。

- **借鉴** 「临时放大」「查看/复制源码」「改正文布局」是三类动作。前两类已沿现有源码定位和本机隔离渲染实现。布局写入已按围栏信息格式实施；见专项的外部兼容、HTML/PDF 打印输入及 Word 降级边界。图表渲染失败保留源码，不用过期 SVG 做坐标依据。
- **验收** 异步重渲染、相同图重复、切页不改正文、导航原位置；布局候选要验一次应用/撤销、冲突、只读、授权和导出。上游图形尺寸代码可借手柄/定位，不默认引入其 `#...px` 和对齐标记。

## R06 历史差异分段显示

**已接入逐行差异和增删摘要。** `D/components/ui/VersionHistoryDialog.tsx` 调 `utils/diffLines.ts` 展示分散的逐行变化和增删摘要；MosaicMind 用有界逐行比较显示已保存版或可见草稿的点击时快照，保留原 [`sourceDifference`](../../src/services/noteHistory.ts) 核对精确字符或超限回退。[R06 对照与验收](../verification/markdown-history-diff.md)已覆盖相隔改动、超长末行、键盘、原文及重启。

- **借鉴** 视觉分块、上下文和增删摘要。原算法实测会错行，未引入；MosaicMind 用保留精确行尾的 `diffArrays` 并限制计算量、显示行数和输入规模，超预算降级为原连续精确差异并标示。差异只读，使用原有点击时快照，保留格式和标题独立比较；不从 diff 反向恢复、不因此变更保存或备份。
- **验收** 多处稀疏改动、CRLF 与无尾换行、超大文档及时降级、草稿快照变化提示、键盘及读屏。可共享受权限约束的有界比较数据，不扩大历史访问。

## R07 手机宽度预览

**分栏／阅读已接入。** 复用 Cherry 右侧手机按钮和 375px 画布；窄窗夹到可用宽度，切换保留当前章节。只改当前会话显示，不写正文、首选项或导出。[R07 对照与验收](../verification/markdown-mobile-preview.md)。

- **借鉴** 预览容器单独约束宽度，不搬手机壳装饰。复用现有分栏/阅读首选项、滚动锚点及窄窗 CSS；预设是展示选项，不声称模拟真实移动浏览器或改变导出。验证表格横滚、预览对象焦点、阅读查找和退出时锚点，不引入写操作。

## 后续候选与非目标

| 候选与来源 | MosaicMind 的适配条件与验证 |
|---|---|
| **R08 Front Matter 字段局部编辑**：`C/Cherry.js` 的 `getFrontMatter`/`setFrontMatter` 是 API，不是字段面板；MosaicMind 已接入[分栏字段编辑](../verification/markdown-metadata-fields.md)。 | 只修改现有顶层 YAML 单行标量。保留注释、顺序、未知字段、分隔符和换行；不将字段绑定到工作区标题、标签或分类。复杂 YAML 与 TOML 仍走源码。 |
| **R09 正文音视频**：`C/toolbars/hooks/Audio.js` / `Video.js` 与 `C/core/hooks/Image.js` 的媒体扩展。MosaicMind 已接入[正文受管音视频](../verification/markdown-inline-media.md)。 | 复用系统播放器控件做播放、暂停、进度定位；仅已绑定附件可显式加载。Cherry 的外链、自动读取、工具栏专用格式和时间点深链不在本次范围内。 |
| **R10 磁盘原位编辑**：`D/components/composables/useAppFileOperations.ts` 写当前文件。 | 增加独立 [外部 `.md` 原文件会话](../verification/external-markdown-save.md)，以显式预检、文件身份和字节校验、私有恢复日志替代上游直接写路径；原导入仍是工作区副本。上游 GUI 未实测，不登记完全对齐。 |
| **R11 图片浮动绕排**：`C/utils/imgToolHandler.js` 的 `float-left` / `float-right`。MosaicMind 已有普通对齐、拖宽、替换、裁剪；浮动绕排不同。 | [已接入](../verification/markdown-image-float.md)：分栏／阅读宽列可绕排，窄列和静态导出不浮动，Word 保留替代文字占位；不改资源本体，不搬上游图片标记。 |
| **R12 在线图示、平台发布、流式渲染或新语法**：上游 `C/toolbars/hooks/DrawIo.js` / `Publish.js`、PlantUML 插件与默认 URL、`CherryStream.js`、Ruby 及可选 ECharts 地图等。 | 不作为本轮功能承诺。优先既有白板、独立导图、Mermaid 与项目知识时间线；不引入在线 iframe、默认图床/发布、任意外发或新 HTML 白名单。流式渲染若服务真实模型需求，再走分阶段外发、内容净化和 R1-A 运输边界；Ruby 等按独立格式需求评估。 |

另外，独立 Milkdown `M/wysiwyg/link-editor.ts` 有链接对象操作；MosaicMind 已有链接打开/复制/编辑/取消链接，不为上游模式名称重复立项。不新增右侧第二套目录，不把 Vim/任意键位、自定义平台工具栏、插件或小程序适配计入首批。可选特性仅记录在此，不将默认关闭、未注册或未运行的组件宣传成现有能力。

正文时间线已另行接入，见[五状态正文时间线](../verification/markdown-body-timeline.md)。
