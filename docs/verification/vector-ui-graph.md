# 历史记录：知识图谱 SVG 后端（2026-11-14）

> 本页保留当时实验结果与失败；其中全量SVG目标、待迁移/纯度条件已于2026-11-14取消。当前实现与验收以[绘制收敛](rendering-convergence.md)、[技术边界](vector-ui.md)为准，不以历史实现冒充当前通过。

`KnowledgeGraphView`沿同一Graphology图、节点布局、筛选、领域选择回调、Repository关系事务及知识历史。`SvgGraphRenderer`仅替换绘制与屏幕命中层，使用真实SVG circle/path/text；独立SVG背景在空图/加载/列表状态仍绘制网格，框选也是SVG rect。没有Canvas/WebGL上下文、位图、foreignObject或第二份领域模型。

复用现有固定 **Sigma 4.0.1/MIT** 的公开Camera、归一化、相机矩阵和坐标工具，以及 **Graphology 0.26.0/MIT**。版本/许可已核对安装包package.json及lockfile；不升级、不安装、不改vendor。Sigma现有WebGL绘制后端不满足目标，公开API没有SVG后端；因此以窄应用适配器绘制SVG并桥接原事件，替代引入另一个完整图库。标签避让使用SVG真实字形盒和小型空间网格；不复刻未公开的Canvas/SDF标签内核，不重写图布局/业务。

相机按钮仍调用同一Sigma Camera的zoom/reset动画；原生pointer、wheel及双指缩放/旋转适配到该相机。SVG原生命中和键盘Enter/Space沿原onEntitySelect/onRelationSelect和store.focus。邻域加载重建绘制层时，按稳定节点/关系ID恢复原图内键盘焦点；用户已转去搜索框/其他控件时不抢焦点。CSS缩放下框选转换到实际client坐标，保留真实PointerCapture。

仅可见区域创建SVG节点，按稳定ID复用；相机移出视口后释放图元，重新适应画布恢复节点。关系标签在边线之上、节点之下绘制，避免后续边线覆盖文字；原生SVG字形度量缓存以Text元素为弱键，字体/主题变化清理。标签避让不修改实体名或图坐标，完整可访问名称仍在SVG button语义上。

## 验收与边界

聚焦生产Edge **22项、错误0**：`docs/audit/vector-ui-1794651555171/`、`vector-graph-focus-browser.log`。真实SQLite/ExplorerRepository合成项目验证实体/关系、原选择、相机按钮/滚轮/平移/CDP双指、框选创建关系及原撤销、150%框选、主题/高对比、窄屏和空图；SVG背景/图元隐藏后无CSS/WebGL后备。实际知识历史和领域回执沿原实现，没有新增AI/MCP接口。

通过实际分页按钮四次加载 **200实体/199关系**；含Repository种子和分页耗时1492ms。12次真实pointermove到第二rAF p95 **17.6ms**，新增50ms响应门槛通过；全部200节点/199边保留。原生字形盒无重叠断言通过。`graph-svg-200.png`、窄屏和高对比图已看图；不将此样本称作所有规模性能验收。

前端单独全量 **1213/1213、125文件**：`docs/audit/vector-graph-full-tests-final.log`。类型/lint/生产构建通过：`vector-graph-typecheck-final.log`、`vector-graph-lint-verified.log`、`vector-graph-build-focus.log`（含tsc）。正文/Worker未改，本批不替代其原专项或真人系统IME/读屏。

中间失败与截图在`vector-graph-*.log`及对应audit目录：首轮测试选中的是叶节点，只出现两点；现合成根名称排序固定，以原初始化查询进入真实四点邻域。放大后合法视口裁剪改变DOM顺序，检查改按稳定ID追踪和复位；未修改相机/响应门槛。标签可见区域最初有指针空隙，改为SVG bounding-box命中。聚类后框选区域曾包含第三节点，驱动现选择同簇两点并等真实按钮状态，不删精确两节点条件。

首轮独立桌面`vector-editors-desktop-20261114181525/`发现键盘打开节点后焦点落到body；按稳定ID恢复后补入浏览器正例及外部搜索焦点保护。该应用已核身份后正常关闭，`durable=true, forced=false`。最终复验见下；不把聚焦检查当全产品完成。


最终完整生产Edge **203项、错误0**：`docs/audit/vector-ui-1794652599579/`、`vector-graph-history-full-browser.log`。图谱200实体/199关系分页1226ms，pointermove到第二rAF p95 **17.6ms**；正文100k p95 **32.5ms**，原门槛未变。两个SVG图元/背景破坏负例分别被拒，见`vector-graph-{glyph,background}-negative.log`。全量前端再次1213/1213，type/lint/生产构建及两个Worker通过，日志`vector-graph-history-*.log`。

最新隔离Release **28项、错误0**：`docs/audit/vector-editors-desktop-20261114183801/`。原生Repository创建根实体并查询SQLite、SVG无Canvas/foreignObject、键盘焦点、隐藏图层像素负例和工具栏实际边界通过；已看普通/高对比图和日期未完成值截图。核身份后正常关闭，原始回执见该目录`normal-close.log`。前一版工具栏在中等宽度面板裁剪，现允许换行并加真实边界断言。

日期桌面间歇失败`vector-editors-desktop-20261114182525/`、`183044/`（完整目录后缀20261114183044）捕获未完成字串被清空；新增事件轨迹为空表明输入节点已更换。原撤销/重做未在Repository历史刷新/列表reload期间锁定日期会话，驱动只等数据库新值就继续输入。现整个原操作标记pending，等查询完成才开放输入；并把查询/选择状态拆为`useTimelineData`，函数式刷新选择消除选中快照反复安排查询。新增可控延迟发生在真实applyHistory前，验证日期/重复历史按钮被禁用，释放后仍运行原Repository事务、撤销/重做、保留未完成值及取消。没有增加超时、删除断言或用固定睡眠掩盖竞态。
