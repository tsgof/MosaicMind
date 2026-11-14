# 历史记录：容器绘制覆盖表（2026-11-14）

> 本页保留当时实验结果与失败；其中全量SVG目标、待迁移/纯度条件已于2026-11-14取消。当前实现与验收以[绘制收敛](rendering-convergence.md)、[技术边界](vector-ui.md)为准，不以历史实现冒充当前通过。

共用 `VectorBox/useVectorFrame` 保留原标签/子节点/ref/事件与 CSS 布局。无裁剪的容器由 SVG 绘制边框、焦点、纯色背景及可解析的内外阴影；滚动/裁剪容器只迁移能够在滚动口内显示的纯色背景，**外边框与外阴影仍待外置SVG框适配**。渐变、伪元素、列表标记和复合边框也未据此登记完成。下表是接入入口，不等于每项状态均已专项验收。

| 页面/源文件 | 已接入的类/入口 | 仍待覆盖或专项 |
|---|---|---|
| AppShell | search-field、sidebar-lower、error-banner、document-attachments、empty-icon | 导航主面板阴影、滚动条及其他结构 |
| AppTopbar | toolbar-separator | 顶部整体混色底层/阴影；已有VectorSurface继续保留 |
| AppInspector / editor/NoteInspector | inspector-title、inspector-entity、inspector-section、entity-icon、evidence | metadata内部行边框；证据实际来源完整流程 |
| NoteLibrary | organization-filters、note-record-error、current-organization | 原表单共享光标/焦点、标签装饰 |
| AppDialogs | asset-tray、asset-row | 素材托盘滚动边框/外阴影、弹窗外框与backdrop |
| AnalysisReviewPanel | analysis-message、review-item、analysis-config | 列表标记、进度控件、真实授权上传/审核流程 |
| NoteHistoryPanel | history-confirm | 历史容器/差异底板、真实恢复完整流程 |
| editor/RichTextEditor / cherry/CherryEditorPanel / MarkdownToolbar | editor-toolbar、toolbar-separator | 正文/预览结构装饰和其余编辑器容器 |
| mindmap/WorkbenchBody | search-field | 导图全套面板/第三方内部控件 |
| views/KnowledgeViews | view-tabs | 各视图其余专用容器 |
| views/CanvasView / KnowledgeGraphView / KnowledgeMindmapView / TimelineView | explorer-toolbar/search/error、canvas-selection-panel、layout-preview、non-tree-relations、view-loading等适用入口 | 各图后端、节点、网格/miniMap、其余装饰；时间线检视器快照刷新仍待修 |
| workbench/CommandMenu | command-menu、command-submenu、separator | command-menu滚动外框/外阴影、滚动条 |
| workbench/PowerMonitor | power-monitor-popover、power-monitor-popover-meta | 原生监控数据流程/绝对定位状态专项 |

最初71处有类入口，加1处菜单分隔符，共72处；这是接入位置数，不是全产品完成数量。原始定位表保存在忽略目录 `docs/audit/vector-box-migration{,-extra}.json`。构建与浏览器验证入口见 [容器续验收](vector-ui-surfaces.md)。
