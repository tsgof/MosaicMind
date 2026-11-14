# 历史记录：SVG 正文视口与性能复验（2026-11-14）

> 本页保留当时实验结果与失败；其中全量SVG目标、待迁移/纯度条件已于2026-11-14取消。当前实现与验收以[绘制收敛](rendering-convergence.md)、[技术边界](vector-ui.md)为准，不以历史实现冒充当前通过。

`content.source`、同一个 CodeMirror/TipTap 实例、输入事件和原生撤销保持原路径。没有新增正文状态、业务接口或保存协议。继续使用固定 Lezer/CodeMirror 依赖及既有许可证；未改 vendor 或升级依赖。

长纯文本的 Lezer 快路径现允许软换行，仍排除语法标记、CR 与两个空格的硬换行。黄金测试逐个比较原解析器语法节点及 UTF-16 位置，并验证增量插入/移除语法、硬换行。块语法及原文仍归原解析器。

短 DOM 文本（小于4096 UTF-16单元）以局部 Range 二分定位可见换行，制表符后各段锚定真实原生坐标。CM缓存以实际Text为弱键，校验行DOM、尺寸、可见区、缩放、字体及样式；坐标相对原行，虚拟化节点移除后可释放。长节点仍走原视口命中路径，不逐字符扫描全文，不把表单测量照搬到整篇正文。

## 验收证据

- 单独全量前端 **1213/1213、125文件**：`docs/audit/vector-editor-optimized-tests-final.log`。类型/lint和生产构建通过；日志 `vector-editor-optimized-{typecheck-final,lint-final,build}.log`。两个生产Worker通过：`vector-editor-optimized-{markdown,mindmap}-worker.log`。
- 完整生产Edge **164项、错误0**：`docs/audit/vector-ui-1794648433609/`、`vector-editor-optimized-full-browser-final.log`。100k首开187ms，12次真实输入到第二rAF p95 **33.2ms**，原50ms断言未改。此前完整161项也通过，p95为32ms（`vector-ui-1794647488142/`）。1MiB首开、虚拟化、滚动、精确原文、Repository/CAS保存和原撤销另有逐项结果。
- 新增坐标检查覆盖真实制表符/换行、通过原设置handler切换衬线28px并恢复字体。1MiB首开173ms，16个CM行/41个SVG字形节点。`editor-font-cache.png`、`editor-repository-1m.png`已看图。隐藏编辑字形负例被原像素断言拒绝（`vector-editor-optimized-negative-final.log`）。主题/高对比/150%窄屏沿完整套件；不据此登记复杂双向排版或所有正文绘制完成。
- 独立Release/WebView2 **18项、错误0**：`docs/audit/vector-editors-desktop-20261114172446/`，独立appId尾号20261114172446。写入前核实PID/EXE/StartTime、原生appId和合成SQLite路径；SVG隐藏像素、字体坐标、CDP组合/撤销、原EditorView、实际SQLite精确保存、日期活动/历史通过。核身份后正常关闭，`durable=true, forced=false`。已查看字体及正文截图。

首轮桌面失败目录 `vector-editors-desktop-20261114171826/` 与诊断目录 `vector-editors-desktop-20261114172241/`保留。窄桌面28px字体把检查标记`SVG source`换成两行，驱动误判缺少整串；现定位唯一单词`source`，原1px/2px坐标容差和30秒超时未放宽。失败时记录原生/SVG坐标和截图。两个失败应用均正常关闭。

此前原生/SVG100k门槛失败和CPU取样日志保留，不能用当前样本抹去。250k一次性批量输入仍未验收；1MiB编辑/完整预览、真人系统IME/读屏、复杂双向排版也未由本批完成。兼容textarea、composition绘制、光标/选区和其他台账项继续实施；本页不宣称全产品SVG完成。
