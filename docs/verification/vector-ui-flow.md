# 历史记录：ReactFlow 绘制适配（2026-11-14）

> 本页保留当时实验结果与失败；其中全量SVG目标、待迁移/纯度条件已于2026-11-14取消。当前实现与验收以[绘制收敛](rendering-convergence.md)、[技术边界](vector-ui.md)为准，不以历史实现冒充当前通过。

复用已安装锁定 **@xyflow/react 12.12.0/MIT**，版本/许可证已核对package.json与lockfile。节点、连接手柄、控件、相机、布局和键盘仍是原ReactFlow；没有替换编辑器、复制业务、升级依赖或修改vendor。背景网格/边线原本就是SVG，继续复用。

共享`attachVectorFrame`、`attachVectorDocument`从原组件提取，原VectorBox/VectorDocument调用同一实现。`useVectorFlowChrome`在原DOM上挂非交互SVG：默认知识画布节点的原生字形布局投影、底板/边框/阴影、连接手柄、四个原控件和原框选矩形。相机缩放/节点移动会刷新原布局坐标；监听器/observer和移除的图元随卸载清理。SVG不接管命中或领域事件。

知识画布/独立导图的背景底色接VectorBox，知识画布来源列表的容器也接原共享SVG底板。深色控件使用原主题色，工具栏在窄容器换行。独立导图的原Handle是opacity:0、零尺寸、禁用连接的布局锚点，本来不画像素；不为4800节点分配无效SVG与observer。可见框选仍适配。

发现并修复的实际问题：

- 原CanvasView内联选区回调随每次渲染改变；ReactFlow选区effect再调用它，引发React185更新循环。改用稳定回调，仍更新原选区状态。
- ReactFlow在选择/拖动/锁定后重写className，曾移除适配类使CSS底板恢复。现在恢复缺失的适配类，并以稳定data属性关闭原绘制，覆盖observer处理前的间隙；立即移除适配类的同步检查验证没有原生闪回。
- 12.12.0节点拖动取受控nodesDraggable，原Controls只改内部store，显式传入true会令锁图标关闭但节点仍可拖。通过原公开onInteractiveChange同步视图级interactive，再传给原拖动/连接/选择参数；无新增领域或AI/MCP动作。

## 验证与范围

聚焦生产Edge **19项/错误0**：`docs/audit/vector-ui-1794654189455/`；后续增加class重写即时检查。真实迁移SQLite/Repository创建画布、三个来源、连接按钮和实际手柄拖连、原回调打开来源、键盘焦点、真实拖动并保存manual坐标、原锁定、三节点框选、主题/高对比/150%窄屏、原生CSS透明和隐藏SVG像素检查通过。来源明确用实体ID，首轮按选项索引误选关系的驱动失败已保留。

完整生产Edge **222项/错误0**：`docs/audit/vector-ui-1794654333756/`、`vector-flow-full-browser-final.log`。包含原正文100k/1MiB及全部图谱专项，未放宽原门槛。`flow-svg-{canvas,contrast,narrow}.png`已查看；实际坐标/事务不由截图断言代替。

图元/外框预隐藏负例分别被原像素断言拒绝：`vector-flow-glyph-negative.log`、`vector-flow-frame-negative.log`。原锁定失败在`vector-flow-lock-browser.log`与`vector-editors-desktop-20261114185742/`保留，该隔离应用已核身份正常关闭（durable=true、forced=false）。最新全量/构建/桌面结果继续补记。

本项不是整个M1/K2完成：自动布局原生progress、画布裁剪区焦点环及更广的CSS装饰仍按S1/F1逐项处理；独立导图检查器/对话框/装饰，以及白板W1不因复用此适配器而登记完成。没有将应用内第三方绘制列为系统豁免，真人IME/读屏仍待人工。


最终前端独立全量 **1213/1213、125文件**：`docs/audit/vector-flow-full-tests-verified.log`；类型/lint/生产构建通过，日志`vector-flow-{typecheck-final,lint-final,build-verified}.log`。两个生产Worker通过（`vector-flow-{markdown,mindmap}-worker.log`）；后续仅主UI样式/适配变化，未改Worker，产物内容哈希不变。正文100k p95 **33.5ms**，原50ms门槛保留。

最终生产聚焦 **20项/错误0**：`docs/audit/vector-ui-1794654644301/`（`vector-flow-browser-verified.log`）。同步删除适配class仍无原生底板；主动再删除稳定属性的破坏负例被同断言拒绝：`vector-flow-native-fallback-negative.log`。高对比边线补为系统CanvasText，原主题/来源颜色不改，最新截图已查看。

最新隔离Release **33项/错误0**：`docs/audit/vector-editors-desktop-20261114190832/`，appId尾号20261114190832、PID10052。已核PID/EXE/StartTime/应用身份和合成存储；真实UI创建画布/来源节点后读原生SQLite，验证SVG字形负例、原键盘选择/打开来源、真实拖动坐标/manual持久化及原控件锁定。普通/高对比截图已查看。正常关闭durable=true、forced=false，未安装、推送或发布。


最新完整生产Edge **224项/错误0**：`docs/audit/vector-ui-1794655109669/`、`vector-flow-latest-full-browser.log`。补验深色主题与forced-colors组合：边线取系统CanvasText并覆盖原内联色，SVG按钮/容器/选择框底板取系统色；框选区域保持透明，避免实色遮住来源节点。高对比状态再做隐藏字形像素负例，确保节点可见。最新截图已查看；之前深色底板/不透明选区的失败截图保留。

两次完整流程在既有字段检查中偶发失败（`vector-flow-contrast-full-browser.log`、`vector-flow-final-complete-browser.log`）。捕获截图时实际光标1.5px宽、32px高且位于input内，见`vector-ui-1794655004343/field-chrome-failure.json`。检查改为从稳定textarea在同一浏览器调用查找当前光标，防止locator保留已替换的keyed rect，并保留原选区、尺寸、视口和输入内部条件；未增超时或降低阈值。最新完整流程通过，不把原失败日志覆盖为成功。

STATUS和SVG索引已按职责拆出旧轮次明细，保留链接，避免接近20,000字节后反复追加；不改写原轮次统计或未验边界。


最新CSS修正版隔离Release再次 **33项/错误0**：`docs/audit/vector-editors-desktop-20261114192048/`，正常关闭回执仍durable=true、forced=false。构建`vector-flow-final-build.log`通过；最终完整正文100k p95 **33.2ms**、图谱200实体p95 **17.4ms**。深色高对比专项21项通过（`vector-ui-1794654964936/`），其后补入透明框选遮挡像素断言并由完整224项通过，最终图已看。
