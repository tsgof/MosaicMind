# Cherry 交互对标：写作与阅读

返回[总索引与约束](CHERRY_IMPLEMENTATION_BACKLOG.md)。`C/`、`D/` 指固定上游路径。各项分别标明候选、已接入范围与验收边界；纯查看、资源动作和正文写入保持分离。

- [写作、键盘与剪贴板](#写作键盘与剪贴板)：W01–W07。
- [阅读、资源与互操作](#阅读资源与互操作)：R01–R07 与后续候选。
- [表格与列表](CHERRY_BACKLOG_TABLES.md)：T01–T06，保留独立复现与编辑边界。

## 写作、键盘与剪贴板

### W01 粘贴后切换 Markdown 或纯文本

**已接入 · [上游对照与验收](../verification/markdown-paste-format-switch.md)。** [`richPasteEvent`](../../src/editor/cherry/richPasteEvent.ts) 已区分 `Ctrl+V` 和 `Ctrl+Shift+V`，富内容是局部补丁、一次撤销。`C/utils/pasteHelper.js` 在转换结果不同才给切换按钮，替换原来粘贴的范围并可记住选择。上游 `test/utils/pasteHelper.spec.ts` 有切换、不重复追加等用例。

- **借鉴** 两种结果一次采集、贴近插入位置、只改原插入范围。保留纯文本快捷键；首版不跨文档记偏好，避免将结果不可预期地改成纯文本。两种内容都取本次剪贴板事件，不在切换时重读、不将原始 HTML 落盘。默认保持现有转换规则、安全清洗、空/失败提示及图片确认。若可保持单个撤销语义则验证；如切换是第二次显式动作，明确测试撤销先回到富粘贴、再回到粘贴前，不粗暴合并无关历史。
- **验收** 两个结果相同不出现按钮；多次切换不追加、不覆盖后续输入；移动选区后不能改错段落；会话/原片段失效时关闭，表格内、搜索框、图片剪贴板、只读、中文候选不误接管。通过[富粘贴专项](../verification/markdown-rich-paste.md)；AI 复用调用者显式提供的内容和快照，不能访问系统剪贴板或读取临时菜单数据。

### W02 全词、选中全部匹配与正则

**已接入原版浮层 · [W02 对照与实现边界](../verification/markdown-source-search.md)。**[`markdownSearch`](../../src/editor/markdownSearch.ts) 保留字面量、多行、大小写与原文事务，并添加全字、隔离正则及标准输入选中全部。

- 常规窗口保留上游右上浮层、控件顺序和展开行为；窄分栏换行，宿主保留多行和原文事务。全字按 Unicode 词边界；正则在可取消 Worker 内有界运行，捕获组不展开；零宽和过期结果不写入。
- 标准输入最多选中 1000 项；兼容输入有明确限制。AI/MCP 可按固定草稿查询坐标，不可控制窗口选区。专项分别记录浏览器、隔离桌面及仍需人工验收的项目。

### W03 文档复制为富文本

**已接入 · [上游对照、Windows 剪贴板与验收](../verification/markdown-rich-copy.md)。** 顶栏「复制整篇为富文本」复用 Cherry 复制图标、处理中与成功反馈。一次写入同一份活动草稿的 HTML 与原 Markdown；不改普通 `Ctrl+C`。

- HTML 复用安全导出序列化，不复制宿主 DOM、读取图像或执行微信公众号适配；图片用占位文本。Windows 隔离 WebView2 的系统 `HTML Format` 和 `UnicodeText`、离线富文本与纯文本粘贴均已验。VM 未装 Word，实际 Word 排版未验；系统拒绝提供重试，不悄悄降级为纯文本。

### W04 空白行插入工具栏、斜杠与语法候选

**已接入确认范围 · [原版对照和验收](../verification/markdown-writing-assist-w04.md)。** 源码／分栏顶层空行有 Cherry 七按钮；`Alt+F10` 进入。有效顶层三反引号仍提供 132 项语言候选。

- 顶层真空行键入 `/` 打开命令；可输入英文命令前缀，方向键／Enter 或点击确认。八项：一至三级标题、表格、代码、超链接、清单、面板。面板插入宿主支持的 GFM 提示块；不发出宿主不能渲染的 Cherry 手风琴语法。
- 单／双反引号及常见标点可提供代码、公式、成对符号等建议；输入法候选未提交时不弹，不自动替换，不因导航、回放或粘贴开启。接受通过固定范围补丁提交，可单独撤销。
- 11 月 22 日重跑 **Cherry 基础库**（非桌面 Milkdown）40 项观察：`/` 在顶层空行、围栏内和 URL 尾部均弹出 9 项；`、` 弹出 11 项（含系统命令），单／双反引号各 2 项。原版证据 `docs/audit/cherry-writing-assist-upstream-1795331572028/`；宿主触发范围与模板差异按专项记录。

### W05 写作视口：打字机模式和当前编辑区域

**已接入 · [原版对照与验收](../verification/markdown-typewriter-w05.md)。** 「外观 → 打字机模式」默认关闭，开启后可写源码／分栏的视觉行锚定在距顶部约 40%；标准与兼容输入各沿现有滚动主体。偏好只存本机，不影响「专注写作」、即时／阅读或文档写入。

- 查找、目录／外部定位、阅读返回、手动滚动及组合输入保持既有优先权；再次键入或移动光标恢复锚定。隔离 WebView2 已验证本机偏好重启保留、原文和 revision 不变；真人中文候选、读屏与物理 DPI 待验。

### W06 源码折叠栏与进阶键盘

**标题折叠已在默认构建启用。** 只覆盖源码及分栏左侧。只折标题章节，不改原文或版本；查找／目录能展开定位。见[默认构建回归](../verification/markdown-source-fold-default.md)和[Cherry 基线](../verification/markdown-source-fold-baseline.md)。

- **发布前补验** 已在隔离工作台覆盖长文 BOM／CRLF、键盘、跨折叠选区、分栏滚动、深色窄窗和无障碍树，真实拼音再次通过。用户确认实际读屏和实机显示缩放的人工验收通过，并确认启用；显示类功能不开放远程键盘模拟。见[补验记录](../verification/markdown-source-fold-release-gates.md)。
- **整行选择已接入**：`Ctrl+L` 只变选区，不写原文；重复按仍保持当前行，见[原版实测](../verification/markdown-shortcuts.md#整行选择)。
- **全角符号转换已按批准范围接入**：标准输入复用 12 种逐字标记，英文引号不标记；兼容输入经命令面板执行单字符转换。见[原版基线](CHERRY_FULLWIDTH_BASELINE.md)与[产品专项](../verification/markdown-half-width.md)。
- **按行拆分光标已按批准范围接入**：标准源码和分栏复用 `Ctrl/Cmd+Shift+L` 的行尾规则；兼容输入仍只有一个原生选区。见[原版](CHERRY_SPLIT_CURSORS_BASELINE.md)与[产品专项](../verification/markdown-split-line-cursors.md)。

### W07 段落/块把手

**已接入确认范围 · [上游基线与专项验收](../verification/markdown-block-handle-w07.md)。** Cherry 桌面 Milkdown 原版入口隐藏；强制显示诊断确认拖动可用，转换目标偶有漂移，不把诊断当作默认能力。

- 源码／分栏悬停显示六点把手，点击或 `Ctrl+Shift+F10` 打开菜单；保留上／下移、复制与删除。鼠标拖动仅重排连续顶层普通段落，不越过其它块；松手才写，Esc 可取消。
- 转换支持普通段落 ↔ 每行显式 `> `、内部只有一个普通段落的顶层引用；不拆嵌套、多段引用、提示块或懒续行。用固定会话、版本和块范围提交一次局部补丁，保留无关空行、换行和文字，可一次撤销。
- 续做覆盖标准／兼容输入的浏览器及[隔离 WebView2](../verification/markdown-w0407-native.md)，验证拖动、转换、SQLite 落盘与重启；相邻 W04 的微软拼音续验覆盖兼容分栏。

## 阅读、资源与互操作

### R01 正文图片查看器

**已接入。** 分栏与阅读沿用 Cherry 桌面端 Viewer.js 原版全屏灯箱：缩放、拖动、旋转、翻转、重置；同文档已加载且核验通过的相邻图片可切换和播放。关闭后回到图片，不修改正文或图片。见[授权与专项](../verification/markdown-image-viewer.md)。

- **直接复用** Cherry 桌面端锁定的 Viewer.js 1.11.8（MIT）及原版 CSS；宿主仍控制授权、资源租约和模态生命周期。不整篇预加载，不接管调整尺寸手柄。
- **验收** 大图、缺失/解码失败、权限撤销、连续开关和 URL 清理；阅读模式也能打开但不写入、无网络请求。如果增加「导出原图」，单独走受管资源授权和宿主文件流程，不把图片查看等同于外发或路径可读。

### R02 预览代码块折叠、改语言与就地编辑

**折叠、普通围栏切换语言和正文实时编辑已接入。** [切换语言](../verification/markdown-preview-code-language.md) · [正文编辑](../verification/markdown-preview-code-body.md)。 固定 Cherry 0.11.13 的 `codeBlock.expandCode: true` 对照：超过 10 个正文行的围栏代码默认折叠，底部遮罩展开、右上角收起。折叠只改变本机分栏／阅读视图；复制仍取完整代码，阅读查找跳到裁剪范围外的命中时自动展开。上游默认关闭选项，本项目在工作台启用该配置；功能矩阵、宿主适配和待验项见[专项](../verification/markdown-preview-code-fold.md)。

- **正文编辑**：按用户确认保留原版铅笔、带行号贴块浮层和实时写回，不设确认按钮。只在可写分栏编辑闭合顶层普通围栏；不把预览序号当源码位置，不复制上游全选导致围栏粘连的问题。Esc 退出不回滚，撤销走宿主历史。
- **验收** 长短块、复制全文、阅读查找、减少动效、窄窗、光标返回；如修改语言/内容，保留围栏、原换行、非目标命令及源码标记，验过期、权限、IME、撤销与工具一致。

### R03 脚注原地预览

**已接入，浏览器对照通过。** 分栏／阅读悬停既有 GFM 脚注编号显示原版卡片结构，Tab 聚焦亦可查看，方向键下进入卡片，Esc 退出；正文编号仍跳至定义，卡内回链返回当前引用。重复引用独立定位，缺失定义无卡片。

- 从当前安全预览树渲染富文本，不镜像 DOM、不加外部媒体加载、不打开第二个编辑器。源码语法、保存与撤销不变；不提供外部窗口控制 API。运行证据、浏览器／人工边界见[脚注专项](../verification/markdown-preview-footnotes.md)。

### R04 公式复制与导出

**LaTeX／MathML 复制、PNG／JPG 下载已接入。** 分栏或阅读点击公式，从原版分组操作当前式子，不改正文。[R04 专项](../verification/markdown-formula-copy.md)记录与 [KaTeX 原版](../verification/markdown-formula-actions-baseline.md) 的对照、快照保护、重试及验收；不呈现未接入的格式。

- **借鉴** 指向具体公式和格式菜单；已从同快照的原文区间拿公式，不从字体布局逆推。用现有 KaTeX／html2canvas 离线输出并限制单公式大小，不引入 MathJax。隔离 Windows 新格式已验；来宾无 Word，编辑性未验；不伪造 SVG。AI/MCP 可查询授权范围内公式原文或生成批准产物，不能读系统剪贴板。
- **验收** 行内/块公式、未知命令、重复式子、读屏、复制精确性、超限与失败；导出候选需目标软件验证，不承诺所有公式能在所有格式往返。

### R05 Mermaid 源码切换与图表布局

**只读页签已接入。** 在分栏／阅读的图表内切换「预览／源码」，支持复制本图源码；放大／滚动和返回正文围栏仍在。另有独立的[持久宽度、高度及对齐入口](../verification/markdown-mermaid-layout.md)，只写围栏附加信息；不支持拖动。[R05 验收](../verification/markdown-mermaid-tabs.md)。`C/toolbars/PreviewerBubble.js` 有只读源码页签，`C/toolbars/MermaidBubbleSession.js` 有图表缩放边界、尺寸与对齐写回。

- **借鉴** 「临时放大」「查看/复制源码」「改正文布局」是三类动作。前两类已沿现有源码定位和本机隔离渲染实现。布局写入已按围栏信息格式实施；见专项的外部兼容、HTML/PDF 打印输入及 Word 降级边界。图表渲染失败保留源码，不用过期 SVG 做坐标依据。
- **验收** 异步重渲染、相同图重复、切页不改正文、导航原位置；布局候选要验一次应用/撤销、冲突、只读、授权和导出。上游图形尺寸代码可借手柄/定位，不默认引入其 `#...px` 和对齐标记。

### R06 历史差异分段显示

**已接入逐行差异和增删摘要。** `D/components/ui/VersionHistoryDialog.tsx` 调 `utils/diffLines.ts` 展示分散的逐行变化和增删摘要；MosaicMind 用有界逐行比较显示已保存版或可见草稿的点击时快照，保留原 [`sourceDifference`](../../src/services/noteHistory.ts) 核对精确字符或超限回退。[R06 对照与验收](../verification/markdown-history-diff.md)已覆盖相隔改动、超长末行、键盘、原文及重启。

- **借鉴** 视觉分块、上下文和增删摘要。原算法实测会错行，未引入；MosaicMind 用保留精确行尾的 `diffArrays` 并限制计算量、显示行数和输入规模，超预算降级为原连续精确差异并标示。差异只读，使用原有点击时快照，保留格式和标题独立比较；不从 diff 反向恢复、不因此变更保存或备份。
- **验收** 多处稀疏改动、CRLF 与无尾换行、超大文档及时降级、草稿快照变化提示、键盘及读屏。可共享受权限约束的有界比较数据，不扩大历史访问。

### R07 手机宽度预览

**分栏／阅读已接入。** 复用 Cherry 右侧手机按钮和 375px 画布；窄窗夹到可用宽度，切换保留当前章节。只改当前会话显示，不写正文、首选项或导出。[R07 对照与验收](../verification/markdown-mobile-preview.md)。

- **借鉴** 预览容器单独约束宽度，不搬手机壳装饰。复用现有分栏/阅读首选项、滚动锚点及窄窗 CSS；预设是展示选项，不声称模拟真实移动浏览器或改变导出。验证表格横滚、预览对象焦点、阅读查找和退出时锚点，不引入写操作。

### 后续候选与非目标

| 候选与来源 | MosaicMind 的适配条件与验证 |
|---|---|
| **R08 Front Matter 字段局部编辑**：`C/Cherry.js` 的 `getFrontMatter`/`setFrontMatter` 是 API，不是字段面板；MosaicMind 已接入[分栏字段编辑](../verification/markdown-metadata-fields.md)。 | 只修改现有顶层 YAML 单行标量。保留注释、顺序、未知字段、分隔符和换行；不将字段绑定到工作区标题、标签或分类。复杂 YAML 与 TOML 仍走源码。 |
| **R09 正文音视频**：`C/toolbars/hooks/Audio.js` / `Video.js` 与 `C/core/hooks/Image.js` 的媒体扩展。MosaicMind 已接入[正文受管音视频](../verification/markdown-inline-media.md)。 | 复用系统播放器控件做播放、暂停、进度定位；仅已绑定附件可显式加载。Cherry 的外链、自动读取、工具栏专用格式和时间点深链不在本次范围内。 |
| **R10 磁盘原位编辑**：`D/components/composables/useAppFileOperations.ts` 写当前文件。 | 增加独立 [外部 `.md` 原文件会话](../verification/external-markdown-save.md)，以显式预检、文件身份和字节校验、私有恢复日志替代上游直接写路径；原导入仍是工作区副本。上游 GUI 未实测，不登记完全对齐。 |
| **R11 图片浮动绕排**：`C/utils/imgToolHandler.js` 的 `float-left` / `float-right`。MosaicMind 已有普通对齐、拖宽、替换、裁剪；浮动绕排不同。 | [已接入](../verification/markdown-image-float.md)：分栏／阅读宽列可绕排，窄列和静态导出不浮动，Word 保留替代文字占位；不改资源本体，不搬上游图片标记。 |
| **R12 在线图示、平台发布、流式渲染或新语法**：上游 `C/toolbars/hooks/DrawIo.js` / `Publish.js`、PlantUML 插件与默认 URL、`CherryStream.js`、Ruby 及可选 ECharts 地图等。 | 不作为本轮功能承诺。优先既有白板、独立导图、Mermaid 与项目知识时间线；不引入在线 iframe、默认图床/发布、任意外发或新 HTML 白名单。流式渲染若服务真实模型需求，再走分阶段外发、内容净化和 R1-A 运输边界；Ruby 等按独立格式需求评估。 |

另外，独立 Milkdown `M/wysiwyg/link-editor.ts` 有链接对象操作；MosaicMind 已有链接打开/复制/编辑/取消链接，不为上游模式名称重复立项。不新增右侧第二套目录，不把 Vim/任意键位、自定义平台工具栏、插件或小程序适配计入首批。可选特性仅记录在此，不将默认关闭、未注册或未运行的组件宣传成现有能力。

正文时间线已另行接入，见[五状态正文时间线](../verification/markdown-body-timeline.md)。
