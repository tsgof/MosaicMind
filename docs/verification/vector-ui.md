# SVG 界面迁移（2026-11-13，进行中）

目标是面板、文字、按钮均由 SVG 绘制；当前已接入宿主显示控件、范围/颜色、单行与表单多行输入绘制，尚未达到全产品、全部绘制层迁移。不改变正文权威、保存、权限或 AI/MCP 领域接口。

剩余项见[可核验台账](vector-ui-remaining.md)，正文/日期证据见[后续实施](vector-ui-continuation.md)，按钮/容器证据见[绘制续迁移](vector-ui-surfaces.md)。以下批次记录按当时范围阅读；当前正文已部分接SVG但性能未稳定，日期已改为用户授权的真实文本会话。

## 当前实现

- `VectorSurface` 用 rect/line 绘制宿主五个面板底层；`VectorDialog` 保留原生 dialog 的模态、焦点和取消语义，加入 SVG 底板。
- 手写 React 按钮统一使用 `VectorButton`，保留真实 button 的事件、ref、disabled、表单与键盘语义，SVG 绘制状态及普通标签；原 Lucide SVG 图标继续复用。
- `VectorText` / `VectorCopy` 绘制按钮、标题、说明、表单标签与状态文字。多行文字借用浏览器透明排版和 Range 测量，再用 SVG text 绘制各行；占位位于 aria-hidden shadow DOM，不显示第二份文字。字体、主题和尺寸变化会重新测量，共用一个主题/字体观察器。
- `VectorSelect` 用 SVG 绘制底板、当前值与箭头，保留真实 select 的键盘、选项、表单值与焦点。`VectorToggle` 用 SVG 绘制复选/单选的框、选中和混合状态，真实 input 管理状态、标签及事件。下拉展开列表由浏览器/系统绘制。
- `VectorPaintInput` 用 SVG 绘制滑轨、填充、滑块与色块，接入 15 处范围/颜色输入。透明真实 input 保留原事件、范围约束、ref、表单值、焦点和系统选色入口；主题及禁用/高对比状态沿宿主变量。受控拒绝、属性更新和表单重置与原生值同步。
- `VectorField` 接入27处单行标题、搜索、命名、连接范围及表格单元格输入。SVG绘制背景/边框、字形、占位和选区；真实input继续管理值、ref、表单、焦点、光标、滚动和原生撤销。短行镜像借用Range的排版/选区矩形，不写输入值或选区。
- `VectorTextarea` 接入7处项目说明、建议JSON、连接配置、导图文字/备注及节点编辑。复用原生textarea会话；浏览器镜像负责换行，二分查找可见行后由SVG绘制，不逐字符扫描全文。
- `VectorField` 增加1处密码和3处数字输入；密码的镜像、SVG和测量缓存只含掩码。数字保留原生步进、约束及中间无效值的原生显示。`VectorFileInput` 绘制可见背景选图入口，保留真实file input、原解码/会话守卫和清空处理。
- 接入文件与项目窗口、导入导出、资源、备份、恢复、历史、AI 连接/审核、Markdown 外观/表格/图片工具、独立导图、白板宿主及知识视图。导图显示节点文字也已迁移，编辑中的textarea也由SVG显示，仍沿原生输入会话。
- `VectorField`接入4处日期输入，静态值以ISO日期显示，保留真实date input的分段编辑、约束、表单及系统日历。`TimelineCard`/`TimelineCluster`绘制事件卡片、选中环、时间簇连接线与圆点，原拖放/来源选择/历史入口保留。
- `TopicSurface`用SVG rect/ellipse/polygon绘制独立导图五种节点形状、填充/边框/阴影，以及悬停、选中、拖放目标、关系端点和搜索状态环；颜色/宽度/形状仍取原样式解析器，不新建状态或命令。
- 超限组件按职责拆分为历史预览、导图布局与工作台、知识视图、画布状态/加载/保存/操作等模块，不压缩功能绕过 20,000 字节限制。

本层沿现有 React、浏览器 SVG、Lucide 组件适配，无新增依赖、复制外部实现或 foreignObject；不是界面截图。HTML 仍负责布局和交互语义。新增能力为显示实现，不新增 AI/MCP 动作或写入路径。

## 尚未迁移与限制

- 4处日期输入的静态显示、边框与日历图标已迁移；编辑期间仍使用原生年/月/日分段及选中态，日历展开面板由浏览器绘制。表单字段IME组合期间保留原生字形/组合标记，结束后恢复SVG；光标、滚动条、textarea调整手柄、数字无效中间值和系统输入辅助仍由真实控件绘制。隐藏文件input无显示绘制，系统文件/颜色选择器展开面板继续由浏览器/系统绘制。
- Markdown/旧 TipTap 正文、预览、可复制源码及历史差异，保留原文和原编辑会话；不将整篇正文改成不可编辑图片。
- Drawnix/ReactFlow/Sigma 等第三方内部控件与绘制后端，含 WebGL 图谱、部分 HTML 节点标签。
- 宿主其他 CSS 背景、边框、阴影和列表标记尚有保留；SVG 状态层并不等于所有 CSS 绘制已替换。
- 系统窗口、输入候选和文件选择器由操作系统绘制；用户图片和导出栅格页属于文档内容。
- Range 多行测量面向宿主标签和表单，未完成复杂双向排版、真实读屏及全产品性能验收，不能直接推广到整篇正文。

## 验证与复现

`node scripts/check-vector-ui.mjs` 使用生产构建、独立 Edge profile 和内存合成仓储，不接触真实数据库。核实 PID、EXE、创建时间和 profile 后才清理测试浏览器。覆盖 SVG 字形与可见像素、主题、弹窗焦点、菜单、键盘、下拉/复选、新建笔记、真实源码格式与撤销、可视表格、真实导图布局、跨视图草稿保留，以及窄屏 150% 缩放和弹窗边界。截图和原始结果在忽略目录 `docs/audit/vector-ui-*`。

第二批最终浏览器 **26/26、错误 0**：`docs/audit/vector-ui-1794563888441/`，包含检视器下拉框整行布局。隐藏 SVG 文字的负例被可见像素对照拒绝：`docs/audit/vector-ui-negative-phase2.log`。

全量前端在静态文字迁移后曾 1194/1194 通过，随后控件迁移使知识画布原有加载循环稳定复现，首次 1188/1194。根因是活动画布改变历史回调身份，项目初始化 effect 依赖加载回调，导致重复清空/初始化；现将项目初始化里的加载调用放入 useEffectEvent，项目/仓储变化仍重新加载，事件操作继续沿原回调。画布 10/10 通过。之后与构建/浏览器并发的全量为 1193/1194，组织分页用例达到既有 5 秒超时；该文件单跑 11/11，未提高超时或删减断言。最终单独全量 **1194/1194、120 文件通过**：`docs/audit/vector-ui-tests-final-isolated.log`；未扩大超时。最终标签递归与布局适配后，应用组织/导图工作台/知识画布/预览 **70/70** 通过：`docs/audit/vector-ui-final-targeted.log`。

最终类型、lint、生产构建通过（`vector-ui-{typecheck,lint,build}-verified.log`），两个生产 Worker 检查通过（Markdown 保留来源/偏移，导图 5000 节点）。原生 Rust 未修改，本轮未重复原生桌面验收；真人 IME/读屏和既有发布阻断保留。

首批已提交 `7a8f1b0`，第二批已提交 `23dcfd5`；没有推送、安装或发布。首批知识画布间歇失败、早期浏览器驱动/断言失败及中间日志继续保存在 audit，不将复跑结果冒充首次通过。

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
