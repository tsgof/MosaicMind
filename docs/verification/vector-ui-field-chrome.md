# SVG 字段焦点环与光标（2026-11-14）

普通文本、搜索、URL、tel、密码及textarea沿原生input/textarea选区，以既有不可见镜像的collapsed Range定位SVG光标。空行/末尾换行借镜像零宽标记取行盒；不向原生字段赋值或改选区。密码仍只测掩码。SVG光标保留闪烁，位置变化重新起闪；blur/选择时移除。焦点环用SVG rect，继续响应原生focus-visible和系统高对比色。

数字及email不公开selectionStart，保留它们原生光标；当前应用没有email入口。数字badInput、组合字形/下划线、滚动条、textarea resize仍在F1，未登记完成。未新增业务/AI/MCP接口、依赖或保存路径；共享字段在原handler和真实控件上绘制。

前端单独全量 **1213/1213、125文件**：`docs/audit/vector-field-chrome-full-tests.log`；类型/lint/构建通过：`vector-field-chrome-{typecheck,lint-final,build}.log`。新增真实浏览器专项 **17项、错误0**：`vector-ui-1794648880239/`，方向键/选区、原生caret-color与outline关闭、隐藏光标/焦点像素、空内容后再输入、末尾空行、长内容实际滚动、主题/高对比/150%窄屏和blur通过。截图已查看。

扩展专项首轮暴露normalize删除空镜像Text，后续输入Range测量报错。修复为仅重建镜像的单Text，原生textarea不动；原失败 `vector-field-chrome-browser-expanded.log` 保留，修复后同用例通过。首轮类型检查拒绝optional caret显式undefined，改为只在有光标时提供该属性，未放宽类型。

独立Release/WebView2 **23项、错误0**：`docs/audit/vector-editors-desktop-20261114173942/`，appId尾号20261114173942。核实PID/EXE/StartTime/身份和合成SQLite路径后，以真实标题验证方向键、选择及SVG光标/焦点隐藏负例；原正文、字体、保存、日期流程也通过。核身份后正常关闭，`durable=true, forced=false`。上一轮日期未完成值立即检查失败，保留目录`vector-editors-desktop-20261114173720/`；现等待原生invalid及React按钮disabled就绪，仍要求原不完整值保持且不可提交，未放宽断言/超时。真人系统IME/读屏仍待人工验收。

完整流程在既有textarea原生resize后进入150%检查，原生Home保留约8.67px滚动量。驱动现等待原选区及SVG可见坐标更新，不要求原生scrollTop必须为0，不修改原生滚动或原像素容差。诊断值和截图在`vector-ui-1794649463388/`，其他中间失败见`vector-field-chrome-full-browser*.log`。

最终完整生产Edge **180项、错误0**：`docs/audit/vector-ui-1794649623819/`（`vector-field-chrome-full-browser-v5.log`）。保留原正文50ms性能门槛。日期主题检查的旧选择器匹配了新增焦点rect，现明确定位背景rect，不删除主题断言。

光标、焦点层分别预先隐藏的破坏负例被各自原像素断言拒绝：`vector-field-caret-negative.log`、`vector-field-focus-negative.log`。桌面标题及最终窄屏/高对比截图已看图。100k p95为33ms；1MiB首开176ms、16个CM行/41个SVG字形节点。未以本批结果替代F1其他绘制或全产品验收。

后续完整流程的间歇几何断言、同一原生input内原子查找和原门槛保留见[ReactFlow续验](vector-ui-flow.md)。
