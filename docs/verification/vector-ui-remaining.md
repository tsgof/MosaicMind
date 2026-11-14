# SVG 剩余绘制台账（2026-11-13）

以代码入口和浏览器像素为准；状态只有待实现、待验、已验和系统边界，不估算完成比例。通用完成条件：真实 SVG primitive/text；隐藏对应层后像素消失且无 HTML/CSS 后备；主题/高对比/窄屏/缩放、键盘/焦点和原领域结果不变。正文额外保留复制、选区、IME、原实例与撤销，验证长文和视口成本。

| ID | 页面/入口 | 分类与剩余内容 | 完成条件/专项 | 状态 |
|---|---|---|---|---|
| T1 | TimelineView / TimelineSurface | 应用：工具栏、创建表单、背景纵线、来源分隔和证据底板已用SVG；按钮CSS边框另见S1 | Repository 创建/日期历史/筛选和前四层像素已验，证据底板仍需专门流程 | 部分已验 |
| D1 | VectorDateField / TimelineView | 用户授权改为真实ISO文本会话；活动字形/分段选择/未完成值接SVG，隐藏native date只负责规范值/约束/系统日历 | 32项生产浏览器、15项独立Release及活动像素负例通过；共享光标/焦点绘制仍见F1/S1 | 已验（字形/选中） |
| F1 | VectorField / VectorTextarea | 普通文本/密码/多行光标、共享焦点环及composition字形/下划线接SVG；数字badInput/光标、密码揭示图标、滚动条、resize待做 | [字段续迁移](vector-ui-field-chrome.md)：真实键盘/选择/空行/滚动、组合像素负例及独立桌面43项；真实IME不由CDP替代 | 部分已验 |
| E1 | Cherry / CodeMirror source、split、live | 正文/高亮/行号字形已接SVG；composition原生字形、光标/选区、搜索/当前行、live widgets 的HTML/CSS仍待做 | [性能复验](vector-ui-editor-performance.md)：完整164项，100k p95 33.2ms，1MiB虚拟化/滚动、独立桌面18项通过；250k批量输入仍未达标 | 字形部分已验/其他待实现 |
| E2 | nativeMarkdownInput / NativeMarkdownPaint | 同一兼容 textarea 的源码/活动段落字形、选区、光标和预编辑下划线接SVG；底色/滚动条见S2/F1 | [专项](vector-ui-native-body.md)：完整240项/隔离40项，100k p95 33.1ms；1MiB单段首开1273ms/输入p95 112.9ms；原实例/高度/撤销、CDP组合/像素负例；真实系统IME待验 | 字形/选区部分已验 |
| E3 | MarkdownPreviewContent / MermaidDiagram | 段落等原DOM字形已接SVG显示；列表标记、数学/图形完整适配、底板/边框仍待做 | 349项原功能回归通过；新增复杂排版/图形逐项像素验收仍缺，不能登记全绘制已验 | 部分实现 |
| E4 | RichTextEditor / ProseMirror | 原EditorContent正文接SVG字形；composition原生字形、列表/光标/选择/装饰仍待做 | 原JSON/实例/输入/撤销、CDP组合与像素对照已验；旧格式独立桌面及完整绘制待验 | 部分实现 |
| L1 | NoteHistoryPanel / NoteHistoryPreview | 精确源码、删除/新增差异和历史预览接VectorDocument | 共用显示层1MiB/原文复制/滚动/负例通过；原恢复/CAS专项和复杂排版仍待验 | 部分实现 |
| L2 | AnalysisReviewPanel / Timeline evidence | 证据pre/blockquote接VectorDocument，原mark保留 | 共用显示层精确选择/原mark焦点已验；各证据实际来源流程及标记底板SVG仍待验 | 部分实现 |
| L3 | DraftRecoveryPanel / BackupPanel / FileDialogs / ConnectionsPanel / mindmap dialogs | 恢复、JSON、固定导出快照和剪贴板pre接VectorDocument | 共用显示层已验；各实际恢复/导出流程与复杂排版仍待验，不截断原文 | 部分实现 |
| S1 | styles/*.css / ui/vector*.css | 应用：按钮及72处容器接SVG纯色底板/可用边框/阴影；其余元数据、弹窗、历史和summary等仍待做 | [覆盖表](vector-ui-container-coverage.md)与[像素证据](vector-ui-surfaces.md)；裁剪容器外框/阴影、复杂边框/渐变仍待适配 | 部分实现 |
| S2 | editor/cherry/*.css / markdown*.css | 应用：背景图片/模糊蒙版、阅读底板/halo、编辑器和预览结构装饰 | 图片是文档内容；底板/蒙版/装饰使用 SVG，保护统一阅读增强规则与标题连续背景 | 待实现 |
| M1 | mindmap/*.css / ReactFlow | 画布底色/可见框选接SVG；原零尺寸透明handle不绘制，不增无效图元；outline/inspector/status/对话框和关系装饰仍待做 | [ReactFlow专项](vector-ui-flow.md)及原布局/拖放/关系/历史；完整大图桌面性能待复验 | 部分实现 |
| K1 | KnowledgeGraphView / Sigma | 图谱circle/path/text、网格及框选接SVG；复用固定Sigma Camera，宿主共享控件；其他检查器装饰见S1 | [图谱专项](vector-ui-graph.md)：200实体/199关系、相机/触摸/键盘/焦点、Repository关系/撤销和像素负例；独立Release通过 | 图谱后端已验 |
| K2 | CanvasView / ReactFlow | 原DOM节点字形/底板/边框/阴影、手柄/控件/框选接SVG，原网格/边继续SVG；progress和裁剪区焦点等仍待做 | [ReactFlow专项](vector-ui-flow.md)：真实连接/拖动/持久化、原选择/锁定、CSS回退与像素负例，隔离Release通过 | 部分已验 |
| W1 | whiteboard / Drawnix / Plait / Slate | 第三方+宿主：工具条/菜单/颜色控件、foreignObject 文本、HTML 文字编辑、CSS 面板 | 固定 0.4.0-0/MIT，现有 SVG 几何复用；不大改 vendor；原事务/撤销/受管图片/导出/SDK与隔离桌面 | 待实现 |
| OS1 | 系统窗口、IME 候选/系统输入辅助、文件/颜色/日历弹窗、select 展开列表 | 系统界面，非应用绘制；date 闭合/活动输入仍属 D1 | 明确入口与系统归属；自动化不冒充真人系统 IME/读屏 | 系统边界 |
| C1 | 用户 PNG/JPEG、背景原图、导出 PDF/PNG | 文档内容，不是 UI 冒充 SVG | 不截图替代 UI；保留资源识别/导出链 | 内容边界 |

现有 React/Lucide/SVG 实现继续复用，不增加领域 handler 或授权接口。本台账不将第三方内部未迁移项目登记为豁免。依赖固定版本及许可证以 lockfile、vendor 清单与 `scripts/editor-license-notices.mjs` 为准；若引入替代实现，须另记来源/版本/商用兼容。
