# 历史记录：SVG 字段焦点环与光标（2026-11-14）

> 本页保留当时实验结果与失败；其中全量SVG目标、待迁移/纯度条件已于2026-11-14取消。当前实现与验收以[绘制收敛](rendering-convergence.md)、[技术边界](vector-ui.md)为准，不以历史实现冒充当前通过。

普通文本、搜索、URL、tel、密码及textarea沿原生input/textarea选区，以既有不可见镜像的collapsed Range定位SVG光标。空行/末尾换行借镜像零宽标记取行盒；不向原生字段赋值或改选区。密码仍只测掩码。SVG光标保留闪烁，位置变化重新起闪；blur/选择时移除。焦点环用SVG rect，继续响应原生focus-visible和系统高对比色。

数字及email不公开selectionStart，保留它们原生光标；当前应用没有email入口。数字badInput、滚动条、textarea resize及浏览器密码揭示图标仍在F1，未登记完成。组合态续迁移见下文。未新增业务/AI/MCP接口、依赖或保存路径；共享字段在原handler和真实控件上绘制。

前端单独全量 **1213/1213、125文件**：`docs/audit/vector-field-chrome-full-tests.log`；类型/lint/构建通过：`vector-field-chrome-{typecheck,lint-final,build}.log`。新增真实浏览器专项 **17项、错误0**：`vector-ui-1794648880239/`，方向键/选区、原生caret-color与outline关闭、隐藏光标/焦点像素、空内容后再输入、末尾空行、长内容实际滚动、主题/高对比/150%窄屏和blur通过。截图已查看。

扩展专项首轮暴露normalize删除空镜像Text，后续输入Range测量报错。修复为仅重建镜像的单Text，原生textarea不动；原失败 `vector-field-chrome-browser-expanded.log` 保留，修复后同用例通过。首轮类型检查拒绝optional caret显式undefined，改为只在有光标时提供该属性，未放宽类型。

独立Release/WebView2 **23项、错误0**：`docs/audit/vector-editors-desktop-20261114173942/`，appId尾号20261114173942。核实PID/EXE/StartTime/身份和合成SQLite路径后，以真实标题验证方向键、选择及SVG光标/焦点隐藏负例；原正文、字体、保存、日期流程也通过。核身份后正常关闭，`durable=true, forced=false`。上一轮日期未完成值立即检查失败，保留目录`vector-editors-desktop-20261114173720/`；现等待原生invalid及React按钮disabled就绪，仍要求原不完整值保持且不可提交，未放宽断言/超时。真人系统IME/读屏仍待人工验收。

完整流程在既有textarea原生resize后进入150%检查，原生Home保留约8.67px滚动量。驱动现等待原选区及SVG可见坐标更新，不要求原生scrollTop必须为0，不修改原生滚动或原像素容差。诊断值和截图在`vector-ui-1794649463388/`，其他中间失败见`vector-field-chrome-full-browser*.log`。

最终完整生产Edge **180项、错误0**：`docs/audit/vector-ui-1794649623819/`（`vector-field-chrome-full-browser-v5.log`）。保留原正文50ms性能门槛。日期主题检查的旧选择器匹配了新增焦点rect，现明确定位背景rect，不删除主题断言。

光标、焦点层分别预先隐藏的破坏负例被各自原像素断言拒绝：`vector-field-caret-negative.log`、`vector-field-focus-negative.log`。桌面标题及最终窄屏/高对比截图已看图。100k p95为33ms；1MiB首开176ms、16个CM行/41个SVG字形节点。未以本批结果替代F1其他绘制或全产品验收。

后续完整流程的间歇几何断言、同一原生input内原子查找和原门槛保留见[ReactFlow续验](vector-ui-flow.md)。

## 字段组合态续迁移

原先composition期间暂停SVG、恢复HTML字形的路径已替换：同一个input/textarea的原生transient value、原生选区和已缓存样式继续测量；SVG绘制预编辑字形、选择、光标和组合下划线。布局镜像不可编辑，既不写值也不接管键盘。连续新composition开始时取消旧结束帧，避免旧帧清掉新会话状态。密码仍只将掩码写入SVG、镜像和显示缓存，组合范围仅记录UTF-16起点/长度。

`vector-field-composition-browser.mjs` 使用CDP原生组合输入，覆盖密码、多行和高对比，以及原生提交/撤销/同一实例和隐藏绘制层像素负例；另接入真实Repository笔记标题和隔离桌面。专项 `docs/audit/vector-ui-1794657530808/` **10项、错误0**，三个组合截图已查看。`vector-field-composition-negative.log` 在密码组合像素断言正确拒绝预先隐藏SVG的破坏负例。自动化输入不替代真人系统IME/读屏。

本批最终单独全量前端 **1215/1215、126文件**（`vector-field-final-tests.log`），类型/lint/构建及两个生产Worker通过。独立Release **43项、错误0**：`docs/audit/vector-editors-desktop-20261114202734/`，核实PID37140、EXE/StartTime/appId及合成SQLite后验证，正常关闭`durable=true, forced=false`；标题组合截图已查看。数字无效中间值等仍须后续迁移，不归为系统边界。

完整流程首次仍要求HTML组合字形的旧断言失败，现保留原生值、字体事件及原handler条件，改为额外要求SVG字形/下划线可见且原生字形透明，并未删除检查。新增真实标题组合流程让长预览先显示，继而暴露100k输入延迟：`vector-field-composition-full-browser-v2.log`、`vector-field-composition-editor-profile.log` 的p95达200.8/233ms。profile主要在CM原生选区及布局测量。`contain: layout style`不足（209.5ms），对父布局已分配尺寸的两窗格补`size`隔离后，同场景专项 `vector-ui-1794658391350/` 16项通过，p95 37.2ms、1MiB首开218ms。原50ms门槛、原测试顺序及标题组合检查全部保留，未将新增操作挪到性能测量之后。

正文原功能专项 **350项**：`docs/audit/cherry-workbench-1794658749746/`。截图发现目录文字已更新、SVG当前项线仍停留旧行，补充共享frame的`aria-current`观察；专项改查实际SVG线的颜色/宽度，增加隐藏该线的像素负例。原目录布局破坏负例和新增marker破坏负例均被对应断言拒绝（`vector-field-outline{,-marker}-negative.log`），未放宽颜色/功能要求。完整SVG流程曾在隔离原生编译并行时被1MiB滚动200ms门槛拒绝（`vector-field-final-browser.log`），保留原门槛并另作空闲环境复验。

最终单独完整生产Edge **252项、错误0**：`docs/audit/vector-ui-1794659368753/`（`vector-field-final-browser-isolated.log`）。未扩大超时、未放宽性能断言。字段/正文/目录截图已查看；未将本批结果扩大为全产品绘制完成。
