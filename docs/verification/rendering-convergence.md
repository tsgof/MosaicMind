# 绘制技术收敛（2026-11-14）

本次用户指令替代“全应用绘制必须 SVG”。按内容安全、原生行为、性能、视觉与维护收益选择技术；混合绘制是正式架构，不是迁移欠账。起点 HEAD 为 `89af9753b43962f2cee167cdbcb16b5e3198824b`。用户的 `AGENTS.md` 修改保留且不提交。

## 决定与边界

| 范围 | 决定 | 原因与验收入口 |
|---|---|---|
| Markdown/CodeMirror | 撤掉正文 SVG 投影，保留真实 EditorView、虚拟化和现有 CM6Adapter | 无第二套字形、Range、选区、composition、装饰观察链；同原文、保存、撤销。`render-convergence-browser.mjs`、`check-cherry-workbench.mjs` |
| 兼容 textarea | 删除 NativeMarkdownPaint、镜像、滚轮接管和自绘滚动条 | 保留原 NativeMarkdownSession 与必要的活动段落定位/高度桥接，不误删输入兼容机制。真实 textarea 绘制、IME、选择、滚动；沿 CM 原文/历史 |
| 旧 TipTap | 原生 EditorContent 绘制，保留实例与 JSON | 不转换格式；列表、引用、代码、水平线和 composition 由 ProseMirror/浏览器负责 |
| 阅读预览/源码/历史差异/证据 | VectorDocument 简化为原语义元素 | 不切正文、不增加显示权威、不测量重画全文；可复制精确文本，证据 mark/定位保留 |
| 标题/多行/密码/数字/select | 一份原生会话与绘制 | 删除测量镜像、事件同步及隐藏原生字形。保留 ref、表单、约束、原生重置/步进、IME 与焦点 |
| 日期 | 恢复单个原生 date | 移除隐藏 oracle、第二 raw 状态、分段/规范值同步与日历按钮转接；原生分段、未完成值、校验和日历共享一个输入。时间线领域历史不变 |
| 普通标签/按钮/容器 | HTML 字形、CSS 状态与边框/阴影 | 删除逐字测量及通用 frame 观察适配；沿原有主题/类和可访问名称，不做视觉重设计 |
| ReactFlow | 原生 HTML 节点/控制条/选框，既有 SVG 边 | 删除节点镜像与容器 frame 观察器；保留真实连接、选择、锁定、拖动、稳定对象 ID 与 Repository |
| 图形 | 保留 Lucide、独立导图形状/状态环/连线、知识图谱 SVG、时间线图形、轻量面板底板、range/color/toggle 图形状态 | 有明确几何或状态价值；保留可见像素与隐藏层负例，不以 SVG 使用本身判定保留 |
| Mermaid | 撤回内联实验，保留既有 SVG data URL 图片 | 两者均为矢量；原图片隔离图表 CSS/DOM，不为“没有 img”增加注入面；既有消毒、源码错误回退和导出不变 |
| Drawnix/第三方内部 | 固定版本原绘制后端 | 不改 vendor，不添加纯度迁移任务；图像与系统 UI 按各自内容/原生边界处理 |

纯绘制调整不新建业务接口：UI/handler/AI/MCP 的授权与写入链不变。Markdown `content.source` 唯一权威；不做整篇 AST stringify；保存固定快照、operationId/request/expectedRevision/原始回执、恢复和未知结果规则继续按 [CONTRACTS](../CONTRACTS.md)。

## 起始实验逐项处置

起始 `git status` 共有 39 项（含用户 `AGENTS.md`），38 项实验均在下表。原始补丁/逐文件 `.txt` 快照为 `docs/audit/render-convergence-initial/{tracked.patch,status.json,snapshot/}`，没有把可执行测试副本加入搜索。初始验证状态统一为未验收（含未解决浏览器失败）；最终功能验证按上表入口及下方证据确认。没有 reset、整库回退或删除用户修改。

| 初始路径（同职责共享理由，逐文件登记） | 原实验解决的问题/新增层 | 处置 |
|---|---|---|
| scripts/check-cherry-workbench.mjs | 内联 Mermaid 的 SVG 结构断言 | 撤回该补丁，恢复真实图片功能断言 |
| scripts/check-vector-editors-desktop.mjs | SVG 正文/选区/字段桌面检查 | 改为原生正文及真实 SQLite/回执检查 |
| scripts/vector-composition-browser.mjs | 自绘预编辑/下划线/选择断言 | 删除，替换真实原生预编辑/提交/选择/撤销检查 |
| scripts/vector-editor-browser.mjs | 字形、装饰、选区 SVG 验收 | 删除，替换 `render-native-browser/session` |
| scripts/vector-editor-fixture.mjs | 旧富文本装饰合成数据 | 保留有价值的列表/引用/代码/水平线夹具 |
| scripts/vector-field-composition-browser.mjs | 字段 composition 的隐藏像素断言 | 删除，替换原生会话/像素检查 |
| scripts/vector-native-editor-browser.mjs | 兼容正文 SVG/滚动条检查 | 删除，替换原生操作与 A/B |
| scripts/vector-native-editor-desktop.mjs | 兼容正文 SVG 桌面检查 | 删除，合并至 `render-native-desktop`，保留保存/撤销/IME 自动化边界 |
| scripts/vector-persistent-editors-browser.mjs | SQLite 下 SVG 与旧格式检查 | 删除，替换共用 Repository A/B/原生功能检查 |
| src/editor/MermaidDiagram.test.tsx | 内联 SVG primitive 断言 | 撤回，保留成功/错误状态测试 |
| src/editor/MermaidDiagram.tsx | 将 SVG 图片改内联 | 撤回，理由见上表 |
| src/editor/nativeMarkdownPaint.css | 隐藏真实 textarea 绘制 | 删除整个无收益显示层 |
| src/editor/nativeMarkdownPaint.ts | 文本镜像、自绘选区/组合态/滚动条/滚轮 | 删除；保留原输入会话 |
| src/editor/vectorMarkdown.ts | 自绘光标/选区/composition/装饰 | 删除；沿原 CM 绘制 |
| src/styles/markdown-and-recovery.css | 内联 Mermaid 样式 | 撤回补丁 |
| src/ui/VectorFieldPaint.tsx | 自绘字段滚动条/字形 | 删除 |
| src/ui/VectorTextarea.tsx | 将字段滚动条交给投影 | 简化为原生 textarea + 原布局 |
| src/ui/attachVectorDocument.ts | 正文绘制/观察/选择/焦点/图形镜像 | 删除，所有长文本消费者原生显示 |
| src/ui/documentVectorBlocks.tsx | 只读文本切 span、短文本包装 | 删除，不再为测量切文本 |
| src/ui/documentVectorGeometry.ts | DOM 测量/font/shadow 适配 | 删除 |
| src/ui/documentVectorPaint.ts | SVG 字形、font 缓存、阴影投影 | 删除 |
| src/ui/shortDocumentVectorLines.ts | Range 行分割与字体缓存 | 删除 |
| src/ui/useVectorField.ts | 字段选区/组合态/滚动条镜像 | 删除 |
| src/ui/vectorDocument.css | 原文透明、光标/选区/组合态隐藏 | 删除 |
| src/ui/vectorField.css | composition 隐藏原生 input | 改为原生布局/焦点，无隐藏字形 |
| scripts/vector-body-decoration-browser.mjs | 自绘装饰验收 | 删除；既有 Markdown 全专项和旧格式真实可见检查替代 |
| scripts/vector-body-selection-browser.mjs | 自绘选区验收 | 删除；真实键盘选择/剪贴板/撤销替代 |
| scripts/vector-legacy-decoration-browser.mjs | 旧格式 SVG 装饰检查 | 删除；旧格式结构/像素/原 JSON 检查替代 |
| scripts/vector-scrollbar-browser.mjs | 自绘滚轮/滚动条验收 | 删除；原生滚动/缩放/长文操作检查替代 |
| src/editor/vectorMarkdownSelection.ts | CM 选区转 SVG 几何 | 删除 |
| src/ui/documentVectorComposition.ts | DOM composition 范围与路径 | 删除 |
| src/ui/documentVectorDecorations.ts | 搜索/活动行/列表装饰投影 | 删除 |
| src/ui/documentVectorFocus.ts | 焦点框投影 | 删除，恢复 CSS/编辑器焦点 |
| src/ui/documentVectorGraphics.ts | 正文图形再复制绘制 | 删除，原 DOM/图形直接显示 |
| src/ui/documentVectorSelection.ts | 原生选择转 SVG marks | 删除 |
| src/ui/vectorScrollbar.css | 隐藏原生滚动条 | 删除 |
| src/ui/vectorScrollbar.ts | 滚动条绘制与轮事件适配 | 删除 |
| src/ui/vectorTextShadow.ts | 文字阴影 filter 镜像 | 删除，恢复主题 CSS text-shadow |

同时评估已提交实现：删除通用 document/field/frame/label 测量辅助、日期第二会话、ReactFlow 投影；保留上表图形。旧 `Vector*` 名称仅保留调用兼容，不再暗示所有输出都是 SVG。没有新依赖、升级或许可证变更；继续复用锁定 CodeMirror、TipTap、Cherry、ReactFlow、Drawnix、Lucide 与既有许可清单。

## 受控对比与证据

数据、口径与限制见 [A/B 结果](rendering-performance.md)。保留初始失败和测试脚本修正日志，不用复跑结果抹去失败。原始日志/截图/夹具仅位于忽略的 `docs/audit/`。

隔离桌面暴露了既有兼容桥接的撤销缺陷：整个缓冲组合输入误标成 `input.type.compose`，被 CM 无条件并入前一历史组。单个完整提交改用 `input.type.compose.start`，沿原历史，不另建状态。新增真实输入/组合/键盘撤销/重做回归；修复前失败、修复后通过，见 `render-composition-regression-{before,after}.log`。两次桌面失败和各自正常关闭回执保留；其中首次误判为注入间隔问题，增加间隔后仍失败，再由该回归定位并修复，没有加长超时或降低断言。

| 最终验证 | 实际结果与审计位置（相对 `docs/audit/`） |
|---|---|
| `scripts/run-checks.ps1` | 9项命令全部退出0；1215前端测试/126文件、131集成测试/10文件；类型/lint/构建/Markdown与导图生产Worker通过。`checks-20261114-230153-acc41ae8/` |
| 生产Edge功能 | 123项，console错误0；真实原生字形、选择、系统剪贴板、撤销/保存、双输入/四模式、旧TipTap JSON与装饰、表单/日期、图谱/画布/导图。`render-convergence-native/functional-copy-final.json` |
| 正文原专项 | 350项通过；图片/表格/目录、原文保护、阅读增强、背景与文字等。`cherry-workbench-1794669196061/`、`render-convergence-cherry-final.log` |
| 正负例 | 原生字形、SVG图谱和SVG边3个负例按对应像素断言失败；flow正例19项。`render-negative-summary.json`。目录宽度/标记隐藏负例均拒绝，`render-outline-negative-settled.json`；冻结动画后目录正例35项通过，`render-outline-positive-final.log` |
| 隔离Release桌面 | 最终32项、console错误0；真实100k正文/SQLite保存与operation回执、同会话composition/复制/选区/跨模式撤销、高对比；`render-convergence-desktop-20261114232210/`，核对PID/EXE/StartTime/appId/存储后正常关闭，无强杀 |
| A/B | 同机同浏览器生产包、顺序测量、完整样本/P50/P95及撤销补测见[A/B](rendering-performance.md)；保留100k/1MiB热打开/200实体门槛 |

查看截图后修复了150% CSS zoom时顶部视图标签挤压其他控件的问题：只让现有导航容器局部滚动，保留键盘焦点可达性，功能检查逐项核实命中。已实际查看 `render-convergence-native/` 的标准明暗、兼容高对比/窄屏、旧格式、日期、画布/导图及桌面源码/阅读/高对比截图。

浏览器复验还暴露脚本时序问题，原失败不覆盖：ProseMirror选择同步与系统剪贴板交接是异步的；现在先等原选择调度、写唯一剪贴板哨兵，再真实Ctrl+C并在原超时内核对精确文本，避免误读旧剪贴板。目录标记负例最初因边框颜色渐变未结束而误通过；固定原元素并冻结正负图中的该动画，确认负例失败且正例仍通过，没有降低功能断言。

真实系统 IME（微软拼音/百度候选窗）、读屏、浏览器菜单页缩放、物理 DPI 及既有正式发布阻断仍待人工验收；CDP composition、CSS zoom 和测试通过不替代这些项目。
