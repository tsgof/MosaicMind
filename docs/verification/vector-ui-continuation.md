# SVG 后续实施证据（2026-11-13）

完整剩余项与完成条件见 [台账](vector-ui-remaining.md)。未全部验收前不得称全项目完成。原有证据见 [前七批](vector-ui.md)。

## 时间线容器绘制

工具栏、创建表单、滚动区背景纵线、来源分隔与证据底板改用 SVG rect/line，沿用原组件事件与 Repository；日期活动分段和正文仍未迁移。背景层位于滚动容器外，避免轴线随内容截断；日期工具函数按职责拆分，TimelineView 保持 20,000 字节以内。没有新增依赖、业务 handler 或 AI/MCP 动作。

真实生产 Edge **99项/错误0**：`docs/audit/vector-ui-1794570960376/`，新增工具栏/创建表单/背景/来源的透明 CSS 核查及隐藏 SVG 像素对照；原 Repository 日期保存/撤销/重做、来源、筛选、键盘/焦点、主题/高对比与窄屏缩放继续通过。`timeline-create-surfaces.png` 已看图。背景轴线负例 `vector-timeline-stage-negative.log` 按预期拒绝。

前端全量 **1203/1203、124文件**：`vector-timeline-surfaces-tests.log`；typecheck/lint 通过，生产构建单独复验通过（`vector-continuation-typecheck.log`、`vector-timeline-surfaces-lint.log`、`vector-timeline-surfaces-build-isolated.log`）。初次构建曾在尚未核实全量测试结束时启动，因此仅以后续独立构建作为隔离验证证据。无原生/Worker变动，不据此宣称正文/桌面/真人IME/读屏已验。

## 长文本显示

`VectorDocument` 复用原 DOM 排版、选择、来源 mark 和可访问性文字，只对可见行生成 SVG text；已接历史源码/差异、恢复、固定导出快照、JSON、证据和 Markdown 阅读预览。只读长字符串仅沿既有换行拆布局块，不改任何源码值；可编辑 DOM 不使用拆块。浏览器原生命中测试定位行端点，缺少该 API 时才回退到有界二分；没有逐字符扫描全文、截图或 foreignObject，也没有新领域写入/授权入口。

单个1MiB文本节点的原二分方案实测曾超过200ms，保留失败日志，不用于编辑态。换行分块后验证完整DOM文本、跨块精确选择、末尾滚动、制表符原生字形坐标、可见SVG数量、150%窄屏及高对比；最新聚焦15项通过：`docs/audit/vector-ui-1794572746429/`。缩放时以浮点CSS盒尺寸计算坐标，避免offsetWidth整数舍入引入水平滚动条；窄屏截图已看图。12次滚动时延原始样本保留在各次目录 `document-scroll-timings.json`，是输入到第二rAF的合成浏览器时延，不是屏幕扫描、全部大小实时性或编辑输入延迟。

完整SVG专项112项通过：`docs/audit/vector-ui-1794572539559/`（随后增加制表符专项）；隐藏长文SVG负例 `vector-document-negative-final.log` 被拒。Markdown真实Edge完整349项通过：`docs/audit/cherry-workbench-1794572269148/`。第一轮前端全量暴露部分jsdom用例提供Range但未提供ResizeObserver；生产代码已按现有适配模式处理可选观察器，未修改测试替身、断言或超时，复验另记。早期顶部滚动驱动、横向尺寸和性能失败均保留 `vector-document-*.log`。

当前只迁移上述字形显示；列表标记、各类CSS底板/边框/选区、阅读halo、数学和图表完整绘制、复杂双向排版、编辑态、隔离桌面及真人IME/读屏仍按台账待验，不能把现有功能回归通过写成这些项已完成。

修正观察器兼容后，独立前端全量 **1203/1203、124文件**：`vector-document-full-tests-fixed.log`，没有降低断言或增加超时。类型/最终lint/生产构建通过：`vector-document-typecheck-final.log`、`vector-document-lint-verified.log`、`vector-document-build-final.log`；构建在全量测试结束后运行，两个生产Worker检查另行执行。未改Rust/保存/恢复协议；隔离桌面和真人输入法不在这批自动化证据范围内。

## 正文编辑字形增量

CodeMirror 通过 ViewPlugin/requestMeasure 在原生 DOM 调整与虚拟视口稳定后采样可见字形，SVG 位于原 contenteditable 外；旧 TipTap 沿原 EditorContent 接入 VectorDocument。没有替换编辑器、拦截按键、重新分块可编辑 DOM、创建正文状态或修改保存/回执协议。未改变的 SVG 字形节点复用；完整可见的短单行直接取 Range 盒，避免反复原生命中测试。下划线/删除线属性保留，但复杂排版不据此登记全面验收。composition 时保留原生字形，提交后恢复 SVG，这部分绘制仍属未完成。

当前完整生产 Edge **134项/错误0**：`docs/audit/vector-ui-1794575008302/`。包含源码/阅读像素对照、同 EditorView 跨模式及撤销；全新 SQLite 迁移0001–0021和真实 SqliteNoteRepository 加载100k、1MiB及旧TipTap。100k首开186ms，12次捕获阶段 beforeinput 到第二rAF样本 p95 **48.3ms**；1MiB首开 **380ms**，16个CM行、41个SVG字形节点，完整原文未截断。Ctrl+S通过实际CAS保存精确源码，保存后原撤销与旧TipTap格式不变。CDP组合输入/提交/撤销验证两个编辑器原实例保持；**不等于真人系统IME验收**。隐藏编辑SVG的破坏负例 `vector-editor-negative-final.log` 被像素断言拒绝。源码、1MiB及旧TipTap截图已核对。

性能失败保留：约250k字符CDP单次批量输入，早期SVG版本耗时53/83秒，去掉新增插件的原生基线也超过原120秒runner上限；该路径未通过，不能称全量长文输入性能已验。完整流程后的100k输入也曾p95 65.3/61.9ms超50ms；未放宽门槛。CPU样本显示原生命中测试成本，复用字形并减少命中测试后上述完整流程通过。对照 `vector-ui-1794574282298/` 原生100k输入p95 35.2ms；profile和所有失败见`vector-editor-*.log`及对应目录。第一轮日期未完成断言早于rAF更新，驱动现等待原生空值及绘制状态就绪，原断言与负例不变。

独立前端 **1203/1203、124文件**：`vector-editor-full-tests-final.log`；lint通过`vector-editor-lint-final.log`。生产构建`vector-editor-build-fixed.log`通过，含tsc；首轮新增快路径的数组索引缺少收窄被tsc拒绝，已明确检查实际元素存在，未降低类型检查。两个生产Worker通过`vector-editor-{worker,mindmap-worker}.log`。

Markdown完整真实Edge专项 **349项**：`docs/audit/cherry-workbench-1794575192552/`、`vector-editor-cherry-full.log`，涵盖双输入/目录/表格/富粘贴/阅读增强及原图形功能回归，不把这些既有功能通过写成其全部绘制已SVG化。

独立Release/WebView2 **9项/错误0**：`docs/audit/vector-editors-desktop-20261113210729/`，appId `com.mosaicmind.releasesmoke.appearance20261113210729`。写入前核实PID/EXE/StartTime/原生appId及独立SQLite路径，通过真实UI创建/输入/保存，原生SQLite读取确认精确原文；隐藏SVG像素对照、CDP组合事件与撤销、跨模式保持原EditorView通过。`desktop-source-svg.png`、`desktop-reading-svg.png`已看图。复核身份后正常关闭，durable=true、forced=false。未运行现用安装、未推送/安装/发布。此桌面检查不覆盖1MiB性能、旧TipTap、真人IME及读屏。

兼容textarea、原生composition字形、光标/选区/行背景、列表标记/数学/图形和其他台账项目继续待做。用户已明确允许替换日期编辑会话以实现真实文本分段SVG，日期活动态转入下一批，不因本批通过标为已完成。
