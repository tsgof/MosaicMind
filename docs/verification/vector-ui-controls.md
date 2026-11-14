# 历史记录：SVG 宿主控件验收明细

> 本页保留当时实验结果与失败；其中全量SVG目标、待迁移/纯度条件已于2026-11-14取消。当前实现与验收以[绘制收敛](rendering-convergence.md)、[技术边界](vector-ui.md)为准，不以历史实现冒充当前通过。

原第三至七批实施和验证记录从索引按职责拆出；当前未完成项以[台账](vector-ui-remaining.md)为准。

## 第三批：范围与颜色输入

`VectorPaintInput` 接入15处控件，沿原 UI handler 和领域事务。浏览器新增真实画布取消选择、Home/End/方向键、原生拖动改变文档间距、颜色值改变节点文字、隐藏滑轨/色块的像素对照。最终 **32/32、错误0**：`docs/audit/vector-ui-1794564937587/`（`06-mindmap.png` 色块/节点、`07-vector-range.png` 滑块）。`--input-negative-control` 隐藏滑轨后以 `SVG range changes visible pixels without native fallback` 拒绝：`docs/audit/vector-ui-input-negative.log`。颜色通过浏览器填值验证；系统选色弹窗人工操作未验。

新增两项测试覆盖原生表单值/ref、非受控颜色重置、受控拒绝及属性/禁用更新；与导图工作台共36项通过。首轮全量1195通过/1失败，仍是组织分页5秒超时（`vector-ui-input-full-tests.log`）；稳定 `VectorText` 加入 React.memo 减少未变化标签的重复渲染后，原默认并发、原超时全量 **1196/1196、121文件**通过：`vector-ui-input-full-tests-memo.log`。未删改旧测试断言。

最终类型/lint/生产构建通过，日志 `vector-ui-input-{typecheck,lint,build}-final.log`；两个生产Worker检查通过（`vector-ui-input-markdown-worker.log`、`vector-ui-input-mindmap-worker.log`，导图5000节点）；本批未改原生协议与数据库，不重复原生验收。全产品性能、真人IME/读屏与尚未迁移边界仍保留。

## 第四批：单行文本输入

沿原生React/input/SVG/Range补显示适配，无新依赖、第二编辑器或AI/MCP动作。静态VectorText不管理原生选区，因此单行字段使用独立短行测量；值/焦点/滚动/样式未变时复用结果。IME组合期间主动保留原生绘制，浏览器CDP原生组合输入验证回退/恢复和字体刷新期间的内容保持，不能替代真人IME、系统候选窗或读屏验收。

生产Edge SVG专项 **40/40、错误0**：`docs/audit/vector-ui-1794566497822/`。新增真实标题输入/选区、原生撤销、长标题横向滚动、CDP原生组合输入/提交及150%缩放；`08-vector-title.png`、`09-vector-field-150-percent.png`已看图。组合期间暂停派生绘制状态更新，字体刷新不额外重渲染受控input；`08-composing-title.png`记录浏览器组合文本。隐藏SVG标题后以 `editable SVG title changes pixels without native glyph fallback` 拒绝：`vector-field-negative.log`。Markdown完整浏览器 **349/349、错误0**：`docs/audit/cherry-workbench-1794566055194/`，增加居中单元格实际SVG坐标检查，并覆盖原表格应用/撤销、标题图片背景与阅读增强。既有更多调节测试改为点击真实summary，不再定位不接收指针的SVG text；未使用force点击。

初轮浏览器发现native目标事件中的microtask可能先于React委托事件执行，引发受控标题回退；现合并到下一帧读值，保留真实事件默认行为。后续移除font简写与长写混用的React警告；窄屏缩放捕获根grid自动列的min-content溢出，改为minmax(0,1fr)，标题继续遵守原容器字号断点。SVG BBox允许1px子像素取整误差，视口宽度断言未放宽。早期Vite依赖优化重载导致正文等待超时，原日志保留：`vector-field-{browser-first,browser-v2,cherry-browser,cherry-browser-v2,browser-final,browser-v6,browser-v7}.log`。

新增两项原生控件身份/选区/表单、重置/受控拒绝/隐藏测试通过；既有组织、导图、表格50项通过。未修改原生事务或协议，未进行安装发布或真人输入法验收。

最终前端 **1198/1198、122文件通过**：`vector-field-full-tests-final.log`，保留原超时与断言。类型/lint/生产构建通过：`vector-field-typecheck-verified.log`、`vector-field-lint-last.log`、`vector-field-build-verified.log`；两个生产Worker通过：`vector-field-{markdown,mindmap}-worker.log`（导图5000节点）。工作区保留用户AGENTS.md修改，不纳入本批提交。

## 第五批：多行、密码、数字与文件入口

新增7处表单textarea、1处密码、3处数字及1处可见文件入口的SVG显示；共用原生事件、ref、约束、撤销及既有领域handler，不新增AI/MCP动作、依赖、正文权威或写入路径。多行镜像利用浏览器换行与Range，二分定位可见行，只有可见行进入SVG；65,536字符备注保留全文，未直接推广到Markdown正文。密码显示快照、测量缓存及shadow DOM只保留掩码，真实值仍由原生password管理。

生产Edge专项 **61/61、错误0**：`docs/audit/vector-ui-1794567583067/`。覆盖多行选择/原生撤销/滚动、长备注、150%缩放、真实鼠标调整textarea尺寸、CDP组合/提交和字体刷新；数字键盘及原生步进命中实际更新导图，未完成负号保留原生显示、表单reset恢复默认。真实主题编辑Enter提交，选图入口由键盘触发原生filechooser，再输入合成PNG，实际解码并应用背景及清空input。截图`11-vector-map-form.png`、`12-vector-multiline-150-percent.png`、`13-vector-topic-form.png`已核对；系统文件窗口人工交互、真人IME候选窗与读屏仍未验。

`--textarea-negative-control`隐藏多行SVG后，以`multiline SVG changes pixels without native fallback`预期拒绝：`vector-multiline-negative.log`。首轮合成表单标签被SVG子树文字影响定位，改为显式aria-label；后续导图断言改为读取真实styleOverrides，损坏PNG夹具改为浏览器生成有效PNG。失败日志`vector-multiline-browser-{first,v2,v3}.log`保留，最终结果不冒充首次通过。

新增两项密码掩码与多行会话/选区/表单/composition测试；前端单独全量 **1200/1200、123文件**：`vector-multiline-full-tests.log`。类型/lint/生产构建通过：`vector-multiline-{typecheck,lint,build}-final.log`；两个生产Worker通过：`vector-multiline-{markdown,mindmap}-worker.log`（导图5000节点）。未修改Rust/数据库/协议，本批未重复原生桌面验收，未安装发布；用户AGENTS.md修改保留且不提交。

Markdown完整Edge **349/349、错误0**：`docs/audit/cherry-workbench-1794567746470/`（`vector-multiline-cherry-browser.log`），覆盖图片数字输入对应流程、表格、正文/标题外观与阅读增强回归。

## 第六批：导图节点面板与形状

`TopicSurface`以原节点尺寸和样式解析结果绘制矩形、圆角、椭圆、胶囊和菱形；SVG filter负责原节点阴影，SVG状态环承接悬停、选择、拖放目标、关系端点/候选及搜索激活。移除对应CSS绘制规则；节点布局、文字/原生输入、拖放与领域命令不变。节点CSS按职责拆入`topicSurface.css`，原mindmap.css降至20,000字节以内。

浏览器先通过五形状真实修改、填充/边框及尺寸检查、隐藏SVG像素对照、选择/悬停与主动搜索导航；关闭搜索暴露旧焦点恢复对color input调用setSelectionRange的真实异常（`vector-topic-browser-verified.log`）。现仅对支持且保存了非空选区的输入恢复选区，其他控件继续恢复原焦点和值；新增color/number/text三项用例通过（`vector-topic-search-focus.log`）。早期搜索驱动误用textbox角色/未显式导航及无边框菱形的computed color断言失败，保留`vector-topic-browser-{first,v2,final}.log`；断言现同时核实边框透明或宽度0，仍要求真实SVG填充/边框、尺寸及可见像素。

最终生产Edge **72/72、错误0**：`docs/audit/vector-ui-1794568880127/`（`vector-topic-browser-final-high-contrast.log`）。五形状、真实填充/边框、选择/悬停、主动搜索导航、高对比与原输入流程均通过；节点绘制截图`topic-{rectangle,rounded,ellipse,pill,diamond,search-active,forced-colors}.png`已核对。高对比关闭节点的自动颜色强改并显式使用系统色，避免透明CSS边框被浏览器补画；表单字段同样使用系统色且只显示一层SVG字形，避免textarea原生文字重叠。`--topic-negative-control`隐藏节点底层后，以`topic SVG surface changes pixels without CSS fallback`拒绝（`vector-topic-negative.log`）。

前端独立全量 **1203/1203、124文件**（`vector-topic-full-tests.log`，原超时与断言）；类型与lint通过（`vector-topic-typecheck-final.log`、`vector-topic-lint-verified.log`），最终生产构建通过（`vector-topic-build-verified.log`）。最后仅补高对比CSS与浏览器断言，未新增领域逻辑；浏览器最终完整复验72项。前一批本轮Markdown349项及两个Worker证据仍有效，Worker源码/原生协议未改，不重复无关检查。大导图性能、真实系统IME/读屏、拖放/关系端点状态的完整桌面流程未在本批重复验收，仍保留原专项及待验边界。用户AGENTS.md未纳入提交，无推送、安装或发布。


## 第七批：日期与时间线卡片

4处时间线日期控件复用VectorField与原生date input；SVG负责静态日期（ISO格式）、占位、边框及日历图标。获得焦点时保留原生日期分段文字/选中态和未完成输入，实际日历选择器仍由浏览器绘制；本批未宣称活动日期编辑已全部SVG化。空日期禁止保存，并在保存入口拒绝空值，避免对空字符串生成时间戳；取消草稿保留原事件。TimelineCard/TimelineCluster以SVG绘制卡片底板、边框/选中环、簇连接线与圆点，移除对应CSS伪元素/阴影，布局与拖放handler沿用原实现。时间线背景纵线、工具栏/创建表单等其他CSS绘制仍待处理。

生产Edge完整SVG专项 **91/91、错误0**：`docs/audit/vector-ui-1794570446091/`（`vector-timeline-browser-themes.log`）。日期流程使用全新内存SQLite、迁移0001–0009与真实CoreRepository/ExplorerRepository，实际验证创建/关联来源、保存日期、共用历史撤销/重做、日期筛选、空值禁止提交/取消、闰日、原生分段方向键及未完成状态、原生约束/FormData/reset；沿用前72项回归。日历图标真实鼠标命中打开浏览器日历，Escape保留日期；`date-calendar-popup.png`已看图。`date-{timeline,forced-colors,narrow-zoom,native-segments}.png`记录静态绘制/高对比/150%窄屏/分段输入，已核对卡片与日期截图；尚未重复真人系统IME/读屏或桌面日期流程。

隐藏日期SVG文字的负例以`date SVG changes pixels without native idle glyph fallback`被拒：`vector-date-negative.log`。早期高对比断言误读WebKit内部伪元素的computed opacity，改为检查实际input字形透明与SVG可见；截图与隐藏SVG像素对照继续约束真实绘制。合成时间线先放在主工作台检查前，窄屏改变了宿主抽屉状态，现将独立流程移到主工作台完整流程后；原失败日志`vector-date-browser-{first,v2,v3}.log`保留。首次日期完整85项及卡片完整88项均有日志，最终90项包含空日期保护。


隐藏卡片SVG后以`timeline SVG card changes pixels without CSS surface fallback`被拒：`vector-timeline-negative.log`。截图复查发现日期未完成时SVG边框和原生回退边框重叠，现仅在data-ready时绘制SVG边框/外层焦点；原生回退承担其边框及焦点，组合输入仍保留SVG底板。最终90项复验同时断言日期未完成状态的SVG边框隐藏且外层无重复焦点，最新`date-native-segments.png`已核对。

前端独立全量 **1203/1203、124文件**：`vector-timeline-full-tests.log`（69.29秒，未改原断言/超时）。类型检查通过（`vector-timeline-typecheck.log`），最终生产构建内再次执行tsc；lint与生产构建通过：`vector-timeline-lint-final.log`、`vector-timeline-build-final.log`。最后仅修回退边框CSS并完整复验浏览器90项。未新增依赖、AI/MCP能力、正文写入路径、Rust或迁移；本批不重复Worker与原生桌面验证，既有原生/真人IME/读屏限制保留。用户AGENTS.md修改保留且不纳入提交，无推送、安装或发布。

最后补深浅主题切换与日期值保持，`date-dark-theme.png`已看图，完整专项由90增至91项。`--date-fallback-negative-control`重新显示未完成输入的SVG边框，以`incomplete native date segments remain editable and invalid`预期拒绝（`vector-date-fallback-negative.log`），避免重新引入双层边框。
