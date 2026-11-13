# SVG 界面迁移（2026-11-13，进行中）

目标是面板、文字、按钮均由 SVG 绘制；当前完成宿主外壳、显示控件及范围/颜色输入绘制，尚未达到全产品、全部绘制层迁移。不改变正文权威、保存、权限或 AI/MCP 领域接口。

## 当前实现

- `VectorSurface` 用 rect/line 绘制宿主五个面板底层；`VectorDialog` 保留原生 dialog 的模态、焦点和取消语义，加入 SVG 底板。
- 手写 React 按钮统一使用 `VectorButton`，保留真实 button 的事件、ref、disabled、表单与键盘语义，SVG 绘制状态及普通标签；原 Lucide SVG 图标继续复用。
- `VectorText` / `VectorCopy` 绘制按钮、标题、说明、表单标签与状态文字。多行文字借用浏览器透明排版和 Range 测量，再用 SVG text 绘制各行；占位位于 aria-hidden shadow DOM，不显示第二份文字。字体、主题和尺寸变化会重新测量，共用一个主题/字体观察器。
- `VectorSelect` 用 SVG 绘制底板、当前值与箭头，保留真实 select 的键盘、选项、表单值与焦点。`VectorToggle` 用 SVG 绘制复选/单选的框、选中和混合状态，真实 input 管理状态、标签及事件。下拉展开列表由浏览器/系统绘制。
- `VectorPaintInput` 用 SVG 绘制滑轨、填充、滑块与色块，接入 15 处范围/颜色输入。透明真实 input 保留原事件、范围约束、ref、表单值、焦点和系统选色入口；主题及禁用/高对比状态沿宿主变量。受控拒绝、属性更新和表单重置与原生值同步。
- 接入文件与项目窗口、导入导出、资源、备份、恢复、历史、AI 连接/审核、Markdown 外观/表格/图片工具、独立导图、白板宿主及知识视图。导图显示节点文字也已迁移，编辑中的 textarea 保留原生输入。
- 超限组件按职责拆分为历史预览、导图布局与工作台、知识视图、画布状态/加载/保存/操作等模块，不压缩功能绕过 20,000 字节限制。

本层沿现有 React、浏览器 SVG、Lucide 组件适配，无新增依赖、复制外部实现或 foreignObject；不是界面截图。HTML 仍负责布局和交互语义。新增能力为显示实现，不新增 AI/MCP 动作或写入路径。

## 尚未迁移与限制

- 文本/数字/文件输入，以及原生文本输入的 IME、选区、光标和输入辅助通道。颜色选择器展开面板继续由浏览器/系统绘制。
- Markdown/旧 TipTap 正文、预览、可复制源码及历史差异，保留原文和原编辑会话；不将整篇正文改成不可编辑图片。
- Drawnix/ReactFlow/Sigma 等第三方内部控件与绘制后端，含 WebGL 图谱、部分 HTML 节点标签。
- 宿主其他 CSS 背景、边框、阴影和列表标记尚有保留；SVG 状态层并不等于所有 CSS 绘制已替换。
- 系统窗口、输入候选和文件选择器由操作系统绘制；用户图片和导出栅格页属于文档内容。
- Range 多行测量面向宿主显示标签，未完成复杂双向排版、真实读屏及全产品性能验收，不能直接推广到整篇正文。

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
