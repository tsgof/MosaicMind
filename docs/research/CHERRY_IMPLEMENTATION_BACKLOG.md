# Cherry Markdown 交互差距：MosaicMind 待实现清单

2026-11-20 · 源码调研与候选需求，不代表已排期、已实现或通过发布验收。当前功能以工作树代码和专项为准；[11 月 18 日对照](CHERRY_FEATURE_GAP_2026-11-18.md)保留当时的建议与实施进展，本页不重复登记已落地能力。

## 从哪里开始

对标细项按[表格与列表](CHERRY_BACKLOG_TABLES.md)、[写作与阅读](CHERRY_BACKLOG_EDITOR.md)查阅；实施和验收仍逐项记录。

| 建议顺序 | 交付目标 | 详情 |
|---|---|---|
| 1 · 已接入 | **直接在分栏表格上增删行列、设置对齐**：不先打开面板，复用现有规则 | [T01](CHERRY_BACKLOG_TABLES.md#t01-表格行列就地菜单) |
| 2 · 已接入 | **手动移动行列**：分栏拖动／行列菜单与工具；不同于排序 | [T02](CHERRY_BACKLOG_TABLES.md#t02-手工移动行或列) |
| 独立阶段 · 已接入 | **图片点开看大图**：分栏和阅读均支持，不写正文 | [R01](CHERRY_BACKLOG_EDITOR.md#r01-正文图片查看器) |
| 3 · W01 已接入 | **贴完再选格式**采用原气泡和已确认宿主适配；**W02 全字／选中全部／有限正则**已接入原版浮层，具体差异与验收见专项 | [W01 专项](../verification/markdown-paste-format-switch.md)、[W02 对照](../verification/markdown-source-search.md) |
| 4 · T04 已接入 | **按尺寸新建表格**：复用 Cherry 9×9 原网格，保留快速模板 | [T04 专项](../verification/markdown-table-size.md) |
| 5 · T03 已接入 | **单元格原位输入与视觉换行**：Enter 换行，应用后存为 `<br>`；覆盖层显式应用／取消 | [T03 专项](../verification/markdown-table-cell-inline.md) |
| 6 · R02 已接入 | **分栏和阅读折叠长代码块**；阅读查找命中时展开，复制仍是全文。可写分栏支持切换语言标签和代码正文实时写回 | [折叠](../verification/markdown-preview-code-fold.md)、[切语言](../verification/markdown-preview-code-language.md)、[正文编辑对照](../verification/markdown-preview-code-body.md) |
| 7 · R03 已接入 | **脚注编号处预览**：分栏和阅读均可悬停或键盘查看，保留点击跳转和回链 | [R03 专项](../verification/markdown-preview-footnotes.md) |
| 8 · W03 已接入 | **整篇富文本复制**：写入 HTML 与原 Markdown；Windows 剪贴板实测通过，Word 待验 | [W03 专项](../verification/markdown-rich-copy.md) |
| 9 · T05 已接入 | 普通、编号和任务列表项就地改字 | [T05 范围](CHERRY_BACKLOG_TABLES.md#t05-普通列表项和任务文字就地编辑)、[上游对照与专项验收](../verification/markdown-list-inline.md) |
| R04 · 三种输出分组已接入 | **分栏／阅读点击公式 → LaTeX／MathML 复制、PNG／JPG 下载**；只操作当前式子，不改正文。便携 SVG 已单列[专项](../verification/markdown-formula-svg.md)；新格式隔离 Chromium 和 Windows／WebView2 已验；来宾无 Word，编辑性未验 | [R04 对照与验收](../verification/markdown-formula-copy.md) |
| R05 · 只读页签已接入 | **Mermaid 图表内切换「预览／源码」**，可复制本图源码；不写布局 | [R05 专项](../verification/markdown-mermaid-tabs.md) |
| R06 · 已接入 | **历史差异逐行显示与增删摘要**：保留当前比较快照和恢复流程；隔离 Windows 已验 | [R06 对照与验收](../verification/markdown-history-diff.md) |
| R07 · 已接入 | **手机宽度预览**：分栏／阅读右侧手机按钮；375px，窄栏限宽，切换保留章节；隔离 Windows 已验 | [R07 对照与验收](../verification/markdown-mobile-preview.md) |
| W04 · 扩展已接入 | **顶层空行斜杠菜单、标点候选**；保留空行七按钮与三反引号语言候选。确认才应用，不在输入法组合中替换 | [W04 对照与验收](../verification/markdown-writing-assist-w04.md) |
| W05 · 已接入 | **打字机视口**：外观默认关闭，可写源码／分栏双输入 40% 光标锚定；保留查找、目录和手动滚动优先权 | [W05 对照与验收](../verification/markdown-typewriter-w05.md) |
| 工作台已接入 · 浏览器已验 | **聚焦当前行**：可写源码／分栏左侧淡化光标视觉行上下的正文；独立外观开关，不滚动、不改文档 | [双输入与验收边界](../verification/markdown-line-focus.md) |
| 工作台已接入 · 浏览器与隔离桌面已验 | **格式快捷键重绑**：Cherry 双页签和候选确认；按批准范围新增标题 1–5 级、下划线、代码块和行内公式；不开放全局键 | [录入范围与验收](../verification/markdown-shortcuts.md) |
| 工作台已接入 · 浏览器已验 | **状态栏行列号及结构统计**：主光标逻辑坐标、全文行数／段落／图片／代码块，保留原有全文和选区字数；未照搬 Cherry 的循环切换统计口径 | [行列号](../verification/markdown-cursor-position.md)、[统计详情](../verification/markdown-structure-stats.md) |
| W06 · 默认构建已启用 | **源码标题折叠**：源码与分栏左侧，标准／兼容输入；右侧全文预览不随源码折叠 | [标题阶段回归](../verification/markdown-source-fold-default.md) |
| 工作台已接入 · 浏览器及隔离桌面已验 | **源码块折叠**：扩展到围栏、引用、多行列表项和表格；**正文可折叠详情**：原生披露、完整静态导出 | [两项验收](../verification/markdown-block-fold-and-details.md) |
| 工作台已接入 · 浏览器已验 | **正文选项卡、图片浮动、Mermaid 持久布局、表格图表刷新**：选项卡不改正文，浮动支持窄栏降级，Mermaid 支持宽高和对齐写回，图表按当前表显式确认刷新（非实时绑定） | [选项卡](../verification/markdown-body-tabs.md)、[图片浮动](../verification/markdown-image-float.md)、[Mermaid 布局](../verification/markdown-mermaid-layout.md)、[显式刷新图表](../verification/markdown-table-chart-refresh.md) |
| 工作台已接入 · 浏览器已验 | **正文时间线**：从「插入」创建五状态模板，Markdown 中按源顺序呈现 | [时间线专项](../verification/markdown-body-timeline.md) |
| 工作台已接入 · 浏览器已验 | **正文多列排版**：从「插入」创建两列，宽栏等宽排布、窄栏按原顺序堆叠 | [多列专项](../verification/markdown-body-columns.md) |
| W07 · 扩展已接入 | **连续顶层普通段落鼠标重排、普通段落／单段引用转换**；可写源码／分栏左侧，保留上／下移、复制、删除 | [W07 对照与验收](../verification/markdown-block-handle-w07.md) |
| 需求触发 | 新格式、文档布局写入、外部文件编辑和附加渲染器，先定格式、权限、导出和恢复边界 | [后续候选](CHERRY_BACKLOG_EDITOR.md#后续候选与非目标) |

优先级是建议，不以 Cherry 的功能数量为目标。各子页用「**已有但绕路**」「**缺失**」「**边界待定**」「**按需**」描述差距；编号只用于需求追踪，不占开发任务或 MCP ID。各项当前实现和验收状态以子页及专项为准；未标接入的仍为候选。

## 对照口径与复核范围

- 比较快照是 Tencent/cherry-markdown [`3a5868d51ce28634cafbf4259e4ff6e3eb36fb57`](https://github.com/Tencent/cherry-markdown/tree/3a5868d51ce28634cafbf4259e4ff6e3eb36fb57)：基础库 **0.11.13**、桌面端 **0.5.3**、独立 Milkdown 包 **0.0.2**。子页用 `C/` 指上游 `packages/cherry-markdown/src/`，`D/` 指 `packages/client/src/`，`M/` 指 `packages/milkdown/src/`。没有把桌面端、第三方插件或可选配置都算成基础库默认能力。
- 本项目固定 [Cherry Editor/CM6Adapter 0.11.11 子集](../../vendor/cherry-editor/README.md)，上游源码出现在 vendor 不等于被宿主注册；判断缺口优先查生产入口 [`CherryEditorPanel`](../../src/editor/cherry/CherryEditorPanel.tsx)、[`useCherryEditorLifecycle`](../../src/editor/cherry/useCherryEditorLifecycle.ts) 和 [`MarkdownPreviewContent`](../../src/editor/MarkdownPreviewContent.tsx)。旧 TipTap、独立导图和白板不被视作 Markdown 模式，也不改造它们来填缺口。
- 基础库：复查 `Cherry.config.js`、`Editor.js`、`Previewer.js`、`toolbars/HookCenter.js`、`PreviewerBubble.js` 的注册、配置和分派，并追到剪贴板、查找、表格、列表、代码、脚注、图片、公式及图示 handler。桌面端：对照文件操作、灯箱、历史、Milkdown 适配；独立 Milkdown：检查表格、图表和链接相关实现与测试入口。不为未运行过的配置组合声称已经实测。
- VS Code 本轮查到 `packages/vscodePlugin/src/extension.ts` 的预览事件、文档编辑队列、上传分离和 `textEdit.ts` 局部替换；小程序 `packages/miniProgram/src/renderer/index.js` 是数据型流式渲染。二者用于识别宿主差异，**不**作为 MosaicMind 本轮对标功能，也未逐项跑插件、微信运行时或所有 Cherry 插件组合。此清单涵盖已确认项目，不宣称枚举上游能力全集。

## 对标实施与验收

对标按具体功能逐项推进，不要求移植整个 Cherry 产品；**一旦选定对标项，原版 UI 和该功能在确认范围内的实际行为都是交付要求**。已上线但未做逐项比对的功能，只记已接入，不记已对齐。

1. **先复现上游，再写代码。** 按上节固定提交说明目标来自基础库、桌面端还是独立包，记录启用模式、配置、入口、组件／依赖与 handler；在相同合成数据、主题和窗口条件下实际走完上游流程，留截图与复现步骤。逐项列出入口、全部控件、默认值、触发条件、操作结果、键盘／鼠标手势、错误、取消和边界，不把源码里有但未启用的选项算成默认能力。上游未能运行时记录原因，不标已对齐。
2. **直接复用 UI，不另造一版。** 许可证、第三方声明和依赖闭包核对通过后，优先接入同版本组件、样式、图标和交互状态，保留布局、控件顺序、浮层位置和反馈。不能直接接入时，先说明原因和原样复刻方案，经用户确认后再做，不换成通用卡片弹窗或自创工具栏。只有必要的宿主、安全、无障碍和本地化适配可偏离；涉及删减功能或改变可见布局、操作路径的差异，先列理由、替代方案和验收条件，经用户确认后才实施。记录来源、版本、许可证和本地修改。
3. **逐项对照交付，不用截图代替功能。** 在对应专项维护 `上游动作／预期 → 本项目入口／结果 → 证据 → 状态` 表；用同一夹具留上游与本项目的对照截图，并实际运行正例、必要负例和适用的隔离桌面／人工验收。对照表区分「已对齐」「已实现待验」「未实现」「已批准差异」，没有对应证据或未经同意的缺项，不能写成「完全对齐」。例如 [R01](CHERRY_BACKLOG_EDITOR.md#r01-正文图片查看器) 不能只验放大：还须验证原版灯箱和缩略图，以及旋转、翻转、拖动、重置和多图切换实际改变查看画面而不改写图片。

## 复用与实现边界

1. **原样的是 UI 和可见行为，不是写入路径。** 不移植上游预览 DOM 写入、猜测源码位置、直接 dispatch 主编辑器或逐键提交算法。UI 可原样复用，写入沿本项目类型化 handler。R02 经用户确认采用实时输入：已确认的字符走宿主正常键入事务，不逐键保存、不增加应用按钮。基础库、桌面端、插件、素材和服务分别核对许可证，不推定同许可。
2. **同一会话、一个正文权威。** `content.source` 唯一权威；以对象位置、文档/会话、版本、原始片段固定意图，重验后走原有局部补丁和编辑器事务。拖动、对话或候选不写正文；一次显式动作一次撤销，R02 普通输入沿宿主键入分组。过期不猜测重定位，不丢暂存内容。不新增保存权威，不跳过固定操作、回执和草稿恢复协议。见 [CONTRACTS](../CONTRACTS.md)。
3. **UI、AI、MCP 共用领域语义。** T01/T04 等复用已有动作，不为 UI 入口另造协议；新增写动作从有效范围、只读、过期、权限、取消、幂等到同步 UI 有明确结果，新接口独立版本，不扩冻结 v1。快捷键、拖动、系统剪贴板、临时视图属于宿主交互，不向外部暴露任意 UI 操作或剪贴板；可机器复用的部分用类型化查询、调用者显式内容、生成产物和现有资源批准替代。在每项落地时登记覆盖清单中适用入口；例外须记理由、替代入口、验收人和复查条件，不能提前标完成。见 [R1-A](../ai/R1A_SPEC.md) 和 [MCP 覆盖清单](../mcp/capabilities.csv)。
4. **先跑真实任务，再谈视觉。** 新增入口按[验收索引](../verification/README.md#markdown-与工作台)跑正负例。编辑相关须验双输入、真实 IME、过期和冲突；适用时验浅深色、高对比、减少动效、窄窗口、键盘、读屏和焦点返回。涉及系统剪贴板、文件、资源或保存时，用独立 appId 与合成数据做桌面验收。未运行项写原因；不能拿快照或通用测试代替专项。

## 已有能力：不要重复立项

四种 Markdown 模式、两种输入链、源码选区浮条、阅读查找与标题编号、代码块复制和行号、链接就地操作、正文目录/左侧目录/书签/分栏同步、Word/网页富粘贴、GFM Alerts、任务状态就地勾选、顶层可视表格增删/对齐/排序/多格粘贴、表格生成独立 Mermaid 图表快照、Mermaid 放大和返回源码、受管图片宽度/对齐/分栏拖宽/引用替换/裁剪、历史预览与恢复、多格式导出（含已接入的 Windows 可检索 PDF）、Windows 打开后的显式预检导入。已有项的范围和已知限制见 [STATUS](../STATUS.md) 与[专项索引](../verification/README.md)，不等于发布已验完。

## 清单形成时的调研证据

- 固定上游源码已检出并复核提交，原始检出留在忽略的 `docs/audit/cherry-source-gap-2026-11-20/upstream/`；无需提交整包快照。
- 本项目表格、预览、富粘贴和查找基线：8 个测试文件、57 项通过。本轮重跑 `node scripts/check-cherry-workbench.mjs --tables-only`（`MOSAICMIND_BROWSER_NODE_MODULES` 指向隔离 Playwright 目录），使用独立 Edge profile 与合成数据，42 项通过。截图和结果在 `docs/audit/cherry-workbench-1795165910251/`；这是已有功能基线，不是待实现项的验证。
- 形成清单时只改研究文档；未在上游浏览器逐项复测，未为待实现项跑新 UI、真实 IME、隔离 Tauri 或正式发布验收。
