# 功能规则与验收索引

先看 [STATUS](../STATUS.md) 的当前结论，再按改动范围查对应专题的必跑项、负例及隔离桌面要求。各轮的代码/浏览器、隔离 Release、SDK、真实模型和人工验收分别记；原始记录在忽略的 `docs/audit/`。应用身份与合成数据要求见[回归手册](regression.md)。下列功能表是当前专项入口，不代表发布通过；[T14 冻结结果](#t14-冻结依据)、[历史记录](#历史验收与恢复)和[研究证据](#研究证据不计产品验收)分开查阅。

## Markdown 与工作台

| 任务 | 规则、命令或证据 |
|---|---|
| 双链笔记基础（未接入 UI） | [解析边界、合成样本及后续交付门槛](note-links.md) |
| 表格联动地图 | [受管导入、下载确认、绑定及验收](markdown-table-map.md) |
| 表格联动雷达、热力 | [对照、绑定、导出、AI/MCP 与专项验收](markdown-table-matrix.md) |
| 公共工作台、文件、副本、有损转换 | [工作台](workbench-file-workflow.md) |
| 外部 `.md` 原位保存 | [原文件会话、冲突、回执与恢复](external-markdown-save.md) |
| Windows 打开 Markdown 与导入预检 | [权限、原文与专项验收](markdown-open-preflight.md) |
| 工作台 UI：分栏焦点、专注写作、章节路径、阅读预设、命令面板 | [P0–P2 实现与验收](ui-workbench.md) |
| 左侧文档库：已保存正文命中与目录路径 | [侧栏搜索专项](sidebar-library-search.md) |
| 多文档标签、显示状态 SVG 与会话保护 | [文档标签专项](document-tabs.md) |
| Cherry / Markdown 正文、会话、保存、恢复、版本与附件 | [当前集成与验证](cherry-document-subsystem.md)；[底板与柔光](markdown-reading-enhancement.md) |
| Markdown 全角符号转半角 | [Cherry 标记、双输入、一次撤销与 MCP](markdown-half-width.md) |
| Markdown 新写作栏（生产默认、保留隔离对照） | [对照入口、工具边界及验证](markdown-writing-prototype.md) |
| Markdown 四模式、阅读查找、代码复制和对象入口 | [范围、MCP 与专项验收](markdown-object-actions.md) |
| Markdown 长代码块折叠 | [Cherry 对照、完整复制、查找展开和键盘验收](markdown-preview-code-fold.md) |
| Markdown 代码围栏语言切换 | [R02 原生选择器、局部事务与验收](markdown-preview-code-language.md) |
| Markdown 预览代码主题与自动换行 | [Cherry 对照、独立偏好、MCP 与验收](markdown-code-theme.md) |
| Markdown 预览代码正文实时编辑 | [R02 原版对照、写回边界与专项验收](markdown-preview-code-body.md) |
| Markdown 脚注原地预览 | [Cherry 对照、富内容、键盘、回链和安全范围](markdown-preview-footnotes.md) |
| Markdown 外链 MP4 | [显式确认、原生公网校验、播放与验收](markdown-external-video.md) |
| 单公式便携 SVG | [原版对照、离线轮廓、下载／复制与验收](markdown-formula-svg.md) |
| Markdown 整篇富文本复制 | [Cherry 对照、HTML／纯文本和 Windows 剪贴板验收](markdown-rich-copy.md) |
| Markdown 源码查找／替换 | [W02 Cherry 浮层、匹配与验收](markdown-source-search.md) |
| Markdown 空行工具栏、围栏／斜杠／标点候选 | [W04 原版对照、双输入和保存／撤销验收](markdown-writing-assist-w04.md) |
| Markdown 打字机视口 | [W05 原版锚点、定位优先级与桌面重启验收](markdown-typewriter-w05.md) |
| Markdown 聚焦当前行 | [双输入、软换行、独立外观开关及浏览器验收](markdown-line-focus.md) |
| Markdown 写作工具栏显隐 | [保留项、恢复入口、双输入与验收](markdown-writing-toolbar.md) |
| Markdown 快捷键 | [内置行操作、格式及查找重绑、双输入验收](markdown-shortcuts.md) |
| Markdown 按词快捷键 | [内置帮助、双输入、撤销与组合保护](markdown-word-shortcuts.md) |
| Markdown Alt 数字键重绑 | [选区字号、双输入与冲突保护](markdown-alt-shortcuts.md) |
| Markdown 图片或附件快捷键 | [受管资源确认、取消、插入和验收](markdown-resource-shortcut.md) |
| Markdown 按行拆分光标 | [原版规则、多光标输入与兼容输入保护](markdown-split-line-cursors.md) |
| Markdown 鼠标多选区 | [矩形框选、多光标、单次撤销与验证](markdown-mouse-selections.md) |
| Markdown 连续选中同文 | [逐次匹配、折叠揭示、一次撤销与验证](markdown-next-occurrence.md) |
| Markdown 源码跳行 | [行列、相对行、百分比与验证](markdown-go-to-line.md) |
| Markdown 分栏预览对应块高亮 | [主光标、过期保护及验证](markdown-preview-source-highlight.md) |
| Markdown 状态栏行列号 | [主光标、中文兼容、窄窗与统计回归](markdown-cursor-position.md) |
| Markdown 结构统计 | [全文口径、选区区分与浏览器验收](markdown-structure-stats.md) |
| Markdown 源码块折叠与正文可折叠详情 | [浏览器对照、原文保护与导出](markdown-block-fold-and-details.md) |
| Markdown 文首 YAML 字段编辑 | [精确补丁、只读边界与验收](markdown-metadata-fields.md) |
| Markdown 正文时间线 | [五状态节点、插入与导出](markdown-body-timeline.md) |
| Markdown 正文选项卡与多列 | [选项卡插入、查找定位和导出](markdown-body-tabs.md) · [多列插入、窄栏堆叠与导出](markdown-body-columns.md) |
| W06 源码标题折叠（仅源码和分栏左侧） | [默认构建回归](markdown-source-fold-default.md) · [启用前补验](markdown-source-fold-release-gates.md) |
| 写作栏 Aa、页面外观与整页底板 | [入口分工、Cherry 对照和专项证据](editor-colors.md) |
| 文字颜色、背景及真实系统选图 | [外观专项](cherry-document-subsystem.appearance.md#文字背景回归入口) |
| Markdown 预览标题编号 | [本机偏好、原文边界与验收](markdown-preview-heading-numbers.md) |
| 输入 `#` 创建标题时预览闪动 | [状态栏布局修复与逐帧回归](markdown-heading-input.md) |
| 正文自适应柔光玻璃 | [产品实现、v3 兼容、浏览器/隔离桌面与人工待验](adaptive-glass.md) |
| 细砂玻璃 | [单点采样、柔光对照与 MCP v4](grain-glass.md) |
| 图片/主题自动配色 | [正式子集、真实像素、桌面和未覆盖角色](image-theme-integration.md) |
| Markdown 分栏任务、固定快照与撤销 | [范围、MCP 与专项验收](markdown-preview-tasks.md) |
| Markdown 选区浮条、双输入与撤销 | [范围、MCP 与专项验收](markdown-selection-toolbar.md) |
| Markdown 即时行为与两条输入通道 | [当前规则与历史摘要](markdown-live-editing.md)，含[中文兼容输入修复](markdown-live-editing.md#markdown-native-live-fix) |
| Markdown 四模式视口与即时滚动空白 | [模式锚点、负例与桌面验收](markdown-live-editing.md#mode-viewport-20261120) |
| Markdown 格式转换导出 | [格式范围、授权与验证](markdown-conversion-export.md) |
| Markdown 复杂表格 | [引用／脚注单格、可逆范围合并、TAPD、导出及 MCP](markdown-complex-tables.md) |
| Markdown 可视表格与 AI/MCP | [原文范围、事务、限制与验证](markdown-visual-tables.md) · [分栏行列操作](markdown-visual-tables.md#分栏行列操作t01) |
| Mermaid 放大、返回源码与只读页签 | [放大与定位专项](markdown-mermaid-viewer.md) · [R05 页签、复制与验收](markdown-mermaid-tabs.md) |
| Mermaid 持久布局 | [宽度、高度、对齐、精确写回与导出降级](markdown-mermaid-layout.md) |
| 公式 LaTeX／MathML 复制及 PNG／JPG 下载 | [R04 专项及验收](markdown-formula-copy.md) · [KaTeX 原版复现](markdown-formula-actions-baseline.md) |
| 点选公式模板 | [实现与验收](markdown-formula-template.md) · [原版基线](markdown-formula-template-baseline.md) |
| Markdown 拼音 | [独立指令、兼容语法、写作入口和验收](markdown-pinyin.md) |
| 历史差异分段 | [R06 逐行比较及验收](markdown-history-diff.md) · [Cherry 原版基线](markdown-history-diff-baseline.md) |
| 手机宽度预览 | [R07 验收](markdown-mobile-preview.md) · [Cherry 原版对照](markdown-mobile-preview-baseline.md) |
| Markdown 手动移动表格行列 | [移动契约、原文保真及验证](markdown-table-move.md) |
| Markdown 按尺寸新建表格 | [Cherry 网格、快照与专项验收](markdown-table-size.md) |
| Markdown 单元格原位编辑 | [T03 原位输入、视觉换行与验收](markdown-table-cell-inline.md)；[连续切格和显式应用](markdown-table-cell-inline.md#连续键盘编辑) |
| Markdown 列表项就地改字 | [T05 上游对照、局部事务与验收](markdown-list-inline.md) |
| W07 段落把手 | [顶层段落拖动、引用转换、原文与撤销验收](markdown-block-handle-w07.md) · [W04／W07 WebView2 续验](markdown-w0407-native.md) |
| 表格生成 Mermaid 图表 | [校验、预览、一次插入/撤销与验收](markdown-table-chart.md) |
| 按当前表格重新生成图表 | [选定围栏、前后预览、一次撤销](markdown-table-chart-refresh.md) |
| 表格与图表实时联动 | [插入、实时更新、失效与导出](markdown-table-chart-linked.md) |
| 表格联动散点图 | [配置、SVG 及验收](markdown-table-scatter.md) |
| Markdown 受管图片裁剪 | [裁剪副本、原图保护与像素验收](markdown-image-crop.md) |
| Markdown 正文受管音视频 | [导入、内嵌播放、授权与降级](markdown-inline-media.md)；[视频封面](markdown-inline-media.md#受管视频封面) |
| Markdown 受管图片引用替换 | [固定引用、资源授权与独立桌面验收](markdown-image-replacement.md) |
| Markdown 图片调整与 AI/MCP | [拖宽、尺寸/对齐、资源/导出边界与验证](markdown-image-adjustment.md) |
| Markdown 图片浮动绕排 | [分栏／阅读、窄栏回退与导出](markdown-image-float.md) |
| Markdown 单图边框、阴影、圆角 | [操作与验收](markdown-image-decoration.md) · [原版基线](markdown-image-decoration-baseline.md) |
| Markdown 正文图片查看 | [授权、缩放和验证](markdown-image-viewer.md) |
| Word／网页富内容粘贴与 AI/MCP | [转换、原文事务、安全与验证](markdown-rich-paste.md)；[W01 切换格式与上游对照](markdown-paste-format-switch.md) |
| Cherry 自动目录与 AI/MCP | [目录语法、定位、撤销与验证](markdown-auto-toc.md) |
| 文档左侧快速导航、书签与 AI/MCP | [枝状／经典细条](quick-navigation-branches.md)、[交互、位置校验、持久化/备份及实测](quick-navigation.md)、[目录与书签独立页面](navigation-pages.md)、[即时编辑定位空白](markdown-live-editing.md#即时编辑快速定位空白) |

## 导图、白板、AI/MCP 与系统

| 任务 | 规则、命令或证据 |
|---|---|
| 独立导图功能/交互/导出 | [统一参考](mindmap.md) |
| 导图备份、搜索、版本恢复 | [导图纳入备份的 v3 验证](mindmap-backup-v3.md)、[图内搜索](mindmap-search.md)、[历史](mindmap-history.md) |
| 导图性能与可访问性 | [合并记录](mindmap-performance.md)：前阶段与最终续测各保留对应结果 JSON；旧样本不作当前基线 |
| Drawnix 白板 | [独立格式、资源、保存恢复、AI/MCP 与桌面验证](whiteboards.md) |
| AI/MCP | [最新验证及历史边界](../mcp/verification.md)、[接入复现](../mcp/clients.md)；动作覆盖见[生成矩阵](../mcp/capabilities.csv) |
| 绘制与性能 | [混合绘制边界](vector-ui.md)、[收敛证据](rendering-convergence.md)、[当前 Cherry/CM 受控 A/B](rendering-performance.md)、[Markdown 历史长稳与归因](markdown-performance.md) |
| 桌面、故障/性能/迁移回归 | [回归手册](regression.md) |
| D03 原生测试环境 | [本轮结果与限制](d03-native.md) |
| D04 关闭保护 | [进展与待验](d04-close.md) |
| 人工待验 | [操作与结果表](manual-acceptance.md) |

## T14 冻结依据

- [验收矩阵](acceptance-matrix.json)：原始 54 项（40 通过/1 失败/13 待验），不改写；G01 后续解决见[工作台报告](workbench-file-workflow.md)。
- [验收汇总](verification-summary.json)：原结论与执行边界，releaseReady=false。
- [性能结果](performance-summary.json)：完整慢样本与失败口径；[打包结果](package-final-result.json)：程序/安装包哈希及未安装、未签名事实。
- [T14 工程检查](t14-checks.json)：原八项工程检查；[整理轮工程检查](checks.json)：2026-10-19 整理工程检查，均不代表当前 Full 或重跑桌面。

这些是原轮次快照，不是当前发布结论。后续只更新对应专项和 STATUS；旧 `docs/audit/` 路径按[维护记录](maintenance.md)恢复，不改写冻结结果。

## 历史验收与恢复

- [旧轮次验收摘要](status-validation-2026-11.md)：历史计数和口径，不作为当前结果。
- [D02 取消结论与证据](d02-startup.md)：不继续旧调查，取消不代表验收通过。
- [原百度 IME 记录](ime-20261018.md)：仅代表当轮输入法验证。
- [维护与证据恢复](maintenance.md)：按需查找旧稿及审计快照；`docs/audit/` 不是新克隆自带的内容。

## 研究证据（不计产品验收）

- [W06 Cherry 与兼容输入原型基线](markdown-source-fold-baseline.md)：原型观察不替代上方默认构建验收。
- [独立玻璃选型](glass-material-evaluation.md)。自动配色：[扩展130输入／188场景与组合对照](theme-stress-evaluation.md)、[通用图片／透明／确定性研究](universal-image-theme-evaluation.md)、[文字／语法与标记补测](foreground-theme-evaluation.md)、[七图部件／彩度适配](component-theme-seven-evaluation.md)、[单图部件／状态对比](component-theme-evaluation.md)；[原配色](color-theme-evaluation.md)与[字形保护](color-transparency-evaluation.md)偏离任务范围，原推荐撤回；这些独立实验不是产品接入证据。
