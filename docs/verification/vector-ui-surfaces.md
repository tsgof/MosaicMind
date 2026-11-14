# SVG 容器与控件绘制续迁移

## 2026-11-14：原按钮边框、焦点与纯色背景

`VectorButton` 继续使用同一个真实 button/ref/事件。`useButtonVectorFrame` 从原 CSS 读取边框、焦点环和纯色背景，以 SVG rect/line 绘制；就绪后才关闭对应 CSS 绘制。主题、字体、强制颜色、按钮状态和尺寸变化重新采样，卸载清理观察器。原有 SVG 状态底层保留。无业务接口、依赖、正文或保存协议变化。

仅纯色背景且无 inset 阴影时迁移背景；CSS 渐变、内外阴影和复杂圆角/复合边框不在本批完成范围。边宽不同时沿四边 line 绘制。第三方原生 button 尚未接入，不能据此将 S1 或第三方项登记完成。

前端先前 **1206/1206、125文件**通过：`docs/audit/vector-button-surfaces-tests.log`。类型/lint/生产构建通过：`vector-button-surfaces-{typecheck,lint,build}.log`。最新生产 Edge **9项/错误0**：`docs/audit/vector-ui-1794645074923/`，覆盖真实键盘焦点、Enter 设置动作、边框与纯色底板像素、高对比。隐藏框层负例被 `hiding SVG button frame removes focus pixels without native CSS fallback` 拒绝：`vector-button-frame-negative.log`。强制颜色截图发现主题底色残留，已以系统 ButtonFace/Highlight/HighlightText 修正。

复验发现原CSS背景/边框的160ms过渡在测量时读到趋近透明的中间值。现在原按钮只过渡文字颜色/transform，SVG负责填充/描边颜色过渡。像素测试改选无遮挡且无不透明状态覆盖的实际“新建文件夹”按钮，避免误选已被状态层盖住的底色。中间失败保留在 `vector-button-{background-diagnostic,surfaces-neutral,surfaces-ready,surfaces-system-colors}.log`。一次前端与浏览器并发的复跑组织分页5秒超时（1205通过/1失败），原日志 `vector-button-surfaces-final-tests.log` 保留，最终检查单独运行，不扩大超时。

最终前端独立全量 **1206/1206、125文件**：`vector-button-surfaces-isolated-tests.log`。最终类型/lint/构建：`vector-button-final-{typecheck,lint,build}.log`；最终隐藏层负例：`vector-button-final-negative.log`。已查看最终高对比截图，活动/主要按钮采用系统高亮及对比文字/图标色。未修改正文、Worker、数据库或原生协议，本批不替代它们的专项。

`node scripts/inventory-vector-css.mjs` 使用既有固定 PostCSS 8.5.29（MIT、lockfile），输出逐文件/选择器/声明/条件索引到忽略目录。首轮 `docs/audit/vector-css-1794577485765/` 有26文件、447候选选择器；其中含 SVG 样式源、透明布局及未激活状态，**不是剩余绘制数**。需要逐项对照实际页面与像素，不以静态数量估算完成比例。

完整正文输入性能仍见 [续实施](vector-ui-continuation.md)，未用按钮专项结果替代正文或全项目验收。系统 IME/读屏未由本轮自动化验收。
