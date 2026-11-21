# MosaicMind 与 Cherry Markdown：功能差距与 UI 建议

2026-11-18 · 研究建议，不代表功能已实现或排期已确定。

**MosaicMind 不缺一个更完整的 Markdown 编辑器；它更需要把已有能力放到用户正在操作的地方。** Cherry Markdown 最值得借鉴的是选区和对象的就地操作。MosaicMind 应保留项目工作台、原文保真、草稿恢复、受管附件和独立图示。借 Cherry 的交互，不换内核，不追功能数量。

## 对照范围

- 上游以 Cherry Markdown **0.11.13**、桌面客户端 **0.5.3** 为基准；独立 Milkdown 包 **0.0.2** 和 VS Code 插件能力分别标明，不计为基础库默认能力。
- MosaicMind 当前固定的是 Cherry **0.11.11** 的 Editor/CM6Adapter 源码子集；预览、工具栏、资源和保存由宿主负责。宿主差距不会随 Cherry 升级自动补齐。来源、提交和 Apache-2.0 声明见[固定集成说明](../../vendor/cherry-editor/README.md)。

## 功能差距

| 方面 | MosaicMind 已有 | 差距与建议 |
|---|---|---|
| 文字、链接、代码块 | 格式工具栏、快捷键帮助、链接插入、代码高亮和行号、四种模式 | Cherry 有选区气泡、代码块复制；独立 Milkdown 有链接旁的打开、复制、编辑、取消链接。先补代码块复制与链接就地操作，再做精简选区气泡。 |
| 查找、目录、阅读 | 源码查找替换、左侧目录、书签、章节路径、正文自动目录、分栏同步 | 目前阅读模式查找会切回源码。应直接在阅读页高亮和跳转，不加第二套目录。自动标题编号可作为可选显示或导出设置，不必写入正文。 |
| 表格、任务列表 | 顶层 GFM 表格可视编辑，增删行列、改对齐、暂存后一次应用；即时模式可勾任务 | 借 Cherry 的表格旁入口，缩短行列操作路径；分栏可考虑直接勾任务，阅读仍只读。排序、粘贴多格可后做；合并单元格不是普通 GFM 表格的必补项。 |
| 图片、公式、图示 | 受管图片尺寸/对齐、公式、Mermaid 预览和模板、独立导图和 Drawnix 白板 | 借 Cherry 就地操作：图片先做拖拽显示宽度；Mermaid 先做放大查看和返回源码。显示调整、替换引用和裁剪是三个独立动作；替换引用不修改原资源。 |
| 表格转图表 | Mermaid 饼图、柱图和折线图模板，数据手填 | 借 Cherry 的「从表格生成图表」流程：选类别列和数值列、校验、预览、插入。先复用 Mermaid，明确产物是数据快照；不做双向同步，不为此先引入 ECharts。 |
| 元数据与兼容 | 展示文首 YAML/TOML，已有 GitHub 风格 Alerts | 上游 0.11.13 新增 Front Matter 读写 API，但 Alerts 不用重做。作者、标签等字段真正用于筛选或导出时，再做保留注释、顺序和未知字段的局部编辑。 |
| 导出与磁盘文件 | PDF、PNG、DOCX、EPUB 等导出；导入副本、历史和恢复 | 优先做可搜索、可选中文字、能嵌入已授权本地图片的 PDF，而不是增加格式。调研时 PDF 是栅格页，受管图片在部分输出仍是占位。Cherry 桌面端可原位编辑磁盘文件；MosaicMind 的导入是副本，不能伪装成原位保存。 |

四种模式、富文本粘贴、GFM Alerts、目录、字数统计、基础可视表格、图片宽度和多格式导出均非空白。项目也已有多选区基础；不按上游特性列表逐项重复开发。

## 建议优先级

### 值得现在加

- **代码块一键复制、链接就地编辑/复制/取消、阅读查找。** 不需要新正文格式，覆盖普通笔记与技术写作。先收整现有入口，再接轻量的选区和对象操作条。

### 改造后再加

- **表格、图片就地编辑。** 拖动只显示暂态，完成后提交一次；批量表格操作先暂存后应用。复用类型化动作、原文局部事务和撤销链，不在预览 DOM 维护第二份正文。新增写操作同步覆盖 AI/MCP 权限、过期快照、只读等负例。
- **离线图表与富媒体。** 表格转图表先复用 Mermaid。若有访谈或学习笔记需求，优先播放当前项目受管附件并支持时间点跳转，不自动加载任意 URL。
- **文件互操作。** 先做文件关联后的预检、显式导入及「工作区副本」标记。有明确 Git 仓库内写文档需求时，再论证外部变更、冲突与恢复；不让磁盘文件和数据库同时成为正文权威。

### 当前不必要

不整包接入 Milkdown，不加第二套右侧目录，不引入在线 Draw.io iframe，不默认图床上传或发布，不搬网页端工具栏插件体系。Vim、自定义键位、手机壳预览、Ruby 注音和表格地图等待具体需求。Cherry 的流式渲染可留给将来的 **AI 结果只读预览**，不将流式文本写入正在编辑的正文。

## UI 借鉴与改进

从本轮宽窗与窄窗合成夹具可见：查找和帮助在两排工具栏重复；源码、分栏、即时在顶栏，阅读在底栏；窄窗专注模式下格式栏仍换行占空间。优先调整信息层级与交互路径，不重做主题。

| 借鉴点 | 建议 |
|---|---|
| 工具跟着对象走 | 选区只显示「加粗、斜体、链接、更多」；链接、表格、图片分别显示相关动作。不再增加常驻一排，不依赖悬停；提供键盘入口与 Esc 回焦，候选输入不弹出、不抢焦点。 |
| 模式切换集中 | 「源码 / 分栏 / 即时 / 阅读」统一入口。宽窗平铺，窄窗下拉显示当前模式；底栏留给保存、统计、恢复。用户主动选择分栏时，窄窗不擅自退出。 |
| 精简常驻工具 | 查找、帮助各保留一个主入口；公式、图表、提示块下沉到「插入」或命令面板。专注模式同步缩减工具栏；分栏中线可调比例，复用已有设置并保留键盘和设置入口。 |
| 保留产品视觉识别 | 保留左侧细条、章节路径、书签、实色阅读预设和柔光。提升按钮层级、焦点与命中区域，不靠加厚底板、加深遮罩；源码模式可用宽度不必跟随阅读宽度。 |

**只排三项时：**① 收整工具栏、统一四模式入口；② 代码块复制＋链接就地操作；③ 阅读查找＋表格/图片上下文入口。之后再做表格转图表和 PDF 交付改进。真人中文 IME、物理 DPI、读屏与保存恢复的发布阻断，仍优先于富媒体和高级图表。

## 来源与核验边界

- 上游：[固定版本中文 README](https://github.com/Tencent/cherry-markdown/blob/cherry-markdown%400.11.13/README.CN.md)、[0.11.13 发布记录](https://github.com/Tencent/cherry-markdown/releases/tag/cherry-markdown%400.11.13)、[Cherry 默认配置](https://github.com/Tencent/cherry-markdown/blob/cherry-markdown%400.11.13/packages/cherry-markdown/src/Cherry.config.js)、[独立 Milkdown 包](https://github.com/Tencent/cherry-markdown/blob/cherry-markdown%400.11.13/packages/milkdown/README.CN.md)。网页演示在 Edge 加载超时，未做像素级对照。
- 本项目：[当前状态](../STATUS.md)、[工作台 UI](../verification/ui-workbench.md)、[可视表格](../verification/markdown-visual-tables.md)、[图片调整](../verification/markdown-image-adjustment.md)、[转换与导出](../verification/markdown-conversion-export.md)。宽窗 `section-path.png`、窄窗 `focus-writing-narrow.png` 和结果 JSON 位于忽略的 `docs/audit/ui-workbench-1794980093375/`。
- 分析阶段 Markdown 定向测试 7 个文件、75 项通过。`node scripts/check-ui-workbench.mjs` 首轮一次「专注往返后会话、选区与滚动保持」断言失败；完整重跑 21 项通过，`--writing-only` 再跑 16 项通过，首次失败未定位。未重跑隔离桌面或真人 IME，不能替代[发布专项验收](../verification/README.md)。

## 实施进展（2026-11-18）

首轮（`29a5146`）落地前三项：四模式与工具栏收整、代码/链接操作、阅读查找及表格/受管图片定位入口。未更换内核，不新增正文格式。实现边界、原文/MCP 契约和验证结果见[对象与阅读专项](../verification/markdown-object-actions.md)。

续做：已接入[表格生成 Mermaid 图表](../verification/markdown-table-chart.md)，预览后显式插入独立数据快照；标题背景专项改验现行正文布局。已接入 Windows [可检索 PDF](../verification/markdown-conversion-export.md)，保留可选中文字并嵌入已授权受管图片。又接入[受管图片分栏拖宽](../verification/markdown-image-adjustment.md#分栏拖宽2026-11-18)，松手一次写入原文，资源不变。随后接入 [Mermaid 放大与返回源码](../verification/markdown-mermaid-viewer.md)，复用本机渲染，定位不改原文。再接入[源码选区浮条](../verification/markdown-selection-toolbar.md)，标准和兼容输入复用既有格式动作与撤销。分栏支持[就地勾选 GFM 任务](../verification/markdown-preview-tasks.md)，阅读保持只读。富媒体尚未接入；正式发布阻断仍保留。

已接入[可视表格排序](../verification/markdown-table-sort.md)：按当前列暂存升降序，显式应用，纯排序保留原数据行。

已接入[表格多格粘贴](../verification/markdown-table-paste.md)：从当前格暂存矩形纯文本，越界拒绝整批，应用一次、撤销一次。

已接入[可选的预览标题编号](../verification/markdown-preview-heading-numbers.md)，默认关闭，仅分栏预览与阅读显示，不写正文或影响目录、锚点和导出。

已接入[受管图片引用替换](../verification/markdown-image-replacement.md)：沿原生选图与资源确认，只替换固定会话中选中的一处，保留 alt、标题、宽度和对齐，可一次撤销；不覆盖资源，不开放 AI 路径或裸 ID。

已接入[受管图片裁剪](../verification/markdown-image-crop.md)：按原图像素预览矩形，显式准备 PNG 副本，再仅替换当前引用；不修改原图。

已接入 [Windows 打开 Markdown 后导入预检](../verification/markdown-open-preflight.md)：先确认读取并预览，再确认新建工作区副本，不回写磁盘，不修改默认应用。11 月 19 日补验隔离 Win11 VM 的 Explorer 候选、冷/热打开和单版本卸载；已有显式默认应用的保持、双击与跨版本升级仍待验，详见专项。

2026-11-19 UI 续做：缩短窄窗文档标题，令 560px 专注窗口的模式下拉与编辑工具同排；区分宽窗当前模式，保留正文、主题材质和既有操作。见[工作台 UI](../verification/ui-workbench.md)。

富媒体、Front Matter 字段局部编辑和磁盘原位编辑仍按上文条件立项；不把这些功能或正式发布验收记为完成。
