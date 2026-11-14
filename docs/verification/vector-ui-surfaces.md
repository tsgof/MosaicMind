# 历史记录：SVG 容器与控件绘制续迁移

> 本页保留当时实验结果与失败；其中全量SVG目标、待迁移/纯度条件已于2026-11-14取消。当前实现与验收以[绘制收敛](rendering-convergence.md)、[技术边界](vector-ui.md)为准，不以历史实现冒充当前通过。

## 2026-11-14：原按钮边框、焦点与纯色背景

`VectorButton` 继续使用同一个真实 button/ref/事件。`useButtonVectorFrame` 从原 CSS 读取边框、焦点环和纯色背景，以 SVG rect/line 绘制；就绪后才关闭对应 CSS 绘制。主题、字体、强制颜色、按钮状态和尺寸变化重新采样，卸载清理观察器。原有 SVG 状态底层保留。无业务接口、依赖、正文或保存协议变化。

仅纯色背景且无 inset 阴影时迁移背景；CSS 渐变、内外阴影和复杂圆角/复合边框不在本批完成范围。边宽不同时沿四边 line 绘制。第三方原生 button 尚未接入，不能据此将 S1 或第三方项登记完成。

前端先前 **1206/1206、125文件**通过：`docs/audit/vector-button-surfaces-tests.log`。类型/lint/生产构建通过：`vector-button-surfaces-{typecheck,lint,build}.log`。最新生产 Edge **9项/错误0**：`docs/audit/vector-ui-1794645074923/`，覆盖真实键盘焦点、Enter 设置动作、边框与纯色底板像素、高对比。隐藏框层负例被 `hiding SVG button frame removes focus pixels without native CSS fallback` 拒绝：`vector-button-frame-negative.log`。强制颜色截图发现主题底色残留，已以系统 ButtonFace/Highlight/HighlightText 修正。

复验发现原CSS背景/边框的160ms过渡在测量时读到趋近透明的中间值。现在原按钮只过渡文字颜色/transform，SVG负责填充/描边颜色过渡。像素测试改选无遮挡且无不透明状态覆盖的实际“新建文件夹”按钮，避免误选已被状态层盖住的底色。中间失败保留在 `vector-button-{background-diagnostic,surfaces-neutral,surfaces-ready,surfaces-system-colors}.log`。一次前端与浏览器并发的复跑组织分页5秒超时（1205通过/1失败），原日志 `vector-button-surfaces-final-tests.log` 保留，最终检查单独运行，不扩大超时。

最终前端独立全量 **1206/1206、125文件**：`vector-button-surfaces-isolated-tests.log`。最终类型/lint/构建：`vector-button-final-{typecheck,lint,build}.log`；最终隐藏层负例：`vector-button-final-negative.log`。已查看最终高对比截图，活动/主要按钮采用系统高亮及对比文字/图标色。未修改正文、Worker、数据库或原生协议，本批不替代它们的专项。

`node scripts/inventory-vector-css.mjs` 使用既有固定 PostCSS 8.5.29（MIT、lockfile），输出逐文件/选择器/声明/条件索引到忽略目录。首轮 `docs/audit/vector-css-1794577485765/` 有26文件、447候选选择器；其中含 SVG 样式源、透明布局及未激活状态，**不是剩余绘制数**。需要逐项对照实际页面与像素，不以静态数量估算完成比例。

完整正文输入性能仍见 [续实施](vector-ui-continuation.md)，未用按钮专项结果替代正文或全项目验收。系统 IME/读屏未由本轮自动化验收。

## 2026-11-14：容器与SVG阴影

新增 `VectorBox`，原按钮hook提取为 `useVectorFrame`，原标签、子节点、事件、ref与领域接口保留；72处入口与未迁移边界见[覆盖表](vector-ui-container-coverage.md)。SVG滤镜绘制可解析的CSS内外阴影（多阴影、spread/blur/offset/颜色）；overflow裁剪容器保留CSS外边框/外阴影，不把被裁掉的SVG当完成。滚动背景锚定实际scrollTop/Left，限制在原滚动口，避免引入横向溢出。原CSS仍是样式源，不复制主题状态。

生产Edge最新 **16项/错误0**：`docs/audit/vector-ui-1794646316075/`，覆盖原搜索值、SVG背景/边框/焦点阴影像素、真实文件菜单/Home/End/滚动、主题/高对比/150%窄屏，截图已查看。最初截图暴露菜单被工作区遮挡，DOM/焦点检查未能发现；补充真实elementFromPoint断言并确认修复前失败（`vector-box-menu-occlusion-negative.log`），再提升顶栏层级恢复指针可达。SVG边框按真实border-box对齐，避免边角露缝。中间定位/主题名称脚本错误及首轮截图均保留。

初次前端独立全量 **1206/1206、125文件**：`vector-box-full-tests.log`；随后滚动口/菜单修复另行复验，最终结果单独记录。未修改正文协议、原生事务、AI/MCP/Worker代码，本批不替代其原有专项或正文性能门槛。

最终前端独立全量仍为 **1206/1206、125文件**（`vector-box-final-tests.log`），类型/lint/生产构建通过（`vector-box-final-{typecheck,lint,build}.log`）。隐藏背景负例按原像素断言拒绝（`vector-box-negative-final.log`）。完整SVG套件最终在E1性能门槛失败：`vector-box-full-browser-ordered.log`，`docs/audit/vector-ui-1794646736564/editor-repository-performance.json` 100k首开302ms、12次输入p95 **70ms**；50ms断言未改。其前的容器/字段/格式/导图流程已运行，不登记完整套件通过。中间驱动因窄屏折叠状态未复原导致默认检查失败，已按实际UI恢复主导航/检视器，并把窄屏容器检查移至既有导图流程之后，保留各原断言。
