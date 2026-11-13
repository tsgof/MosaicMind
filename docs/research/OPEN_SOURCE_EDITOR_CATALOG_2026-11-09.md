# MosaicMind 可商用开源编辑器选型目录

核查日期：2026-11-09（Asia/Shanghai）。范围：Markdown、思维导图、流程/架构/泳道、白板、ER/UML、时间线/甘特、统计图与视觉化总结。

本目录以 GitHub 仓库、实际 LICENSE、README 和官方文档为依据。已读取本项目 README、STATUS、PRODUCT、CONTRACTS 和 package.json。适配优先级是结合当前代码栈的工程判断；未安装、构建或实测第三方候选，不表示其已通过 React 19、Tauri/WebView2、严格 CSP、中文 IME、大文档或本项目可靠性验收。

“可直接拿来”分为：①完整应用，可独立运行/部署；②可嵌入编辑器，能复用交互 UI；③编辑框架，需要补工具栏和业务语义；④渲染/布局引擎，仅补局部能力。几种形态不能混为同样的交付成熟度。

商业筛选以“未来可能收费、闭源发布的桌面产品”为较严格假设，并非认定本项目已经决定闭源。MIT/BSD/Apache 核心通常是优先项，仍须保留许可和相应通知。GPL/AGPL 也允许商用，列入条件候选是因为其分发、衍生或网络服务源码义务需要匹配产品方案；不能解读成禁止商用。MPL/EPL 有各自覆盖范围的源码和通知义务，也不能一概称完全无开源义务。

**对当前项目的优先建议**

| 目标 | 建议优先评估 | 原因与实际工作量 |
| --- | --- | --- |
| Markdown 正文 | 保留 CodeMirror 6，参考 Cherry / Vditor 的交互 | 已有 source、会话、撤销和恢复约束；主编辑器整体替换成本高 |
| 新增轻量 Markdown 输入框 | React MD Editor；其次 Vditor | 可直接复用 UI；只接小字段，无须承担主正文迁移 |
| Markdown 结构导图 | Markmap 只读投影原型 | 与标题/列表结构匹配；可编辑回写必须做源码区间适配 |
| 独立脑图引擎对比 | Mind Elixir；SimpleMindMap 作功能对照 | 前者可嵌入，后者功能广但已低维护且无多根自由节点 |
| 架构/流程图 | 先复用 React Flow；专业绘图比较 X6 / LogicFlow | 已有同栈画布；是否新增引擎取决于端口、路由、插件等真实缺口 |
| 新增成品白板 | Excalidraw 或 Drawnix，选择一个 | 前者手绘草图，后者导图/流程/自由画整合，均有现成交互 |
| 标准泳道/BPMN | bpmn-js，接受并保留水印 | 有 BPMN 语义；普通白板分组不是等价的泳道建模 |
| 独立时间线/甘特 | vis-timeline / Frappe Gantt | 带可编辑交互，可对接宿主领域模型 |
| 视觉化总结 | AntV Infographic | 有模板、SVG 和内置编辑能力，与产品目标贴合 |
| Markdown 内图示 | 先扩现有 Mermaid；需要完整界面可参考 Live Editor | 复用现有文本权威与导出链，避免新增独立内容源 |

**分类目录**

表内“适配判断”描述的是候选适用性和必要边界，不是已经完成的集成。许可证链接指向本轮读取的原始文件；仓库入口会随上游变动。

**Markdown（12 项）**

| 项目与许可 | 形态 / 取用入口 | 可直接复用的能力 | 对 MosaicMind 的适配判断与限制 |
| --- | --- | --- | --- |
| [CodeMirror 6](https://github.com/codemirror/dev)；[MIT（各发布包分别核对）](https://raw.githubusercontent.com/codemirror/dev/main/LICENSE) | 编辑内核；现有 @codemirror/* | 源码编辑、语法扩展、选区、transaction、撤销 | 现有主编辑器应继续增量扩展。GitHub 中央仓库已归档并迁移到作者自托管站，不能把 GitHub 归档误判为整个项目停更。 |
| [Tiptap](https://github.com/ueberdosis/tiptap)；[MIT（开源核心）](https://raw.githubusercontent.com/ueberdosis/tiptap/main/LICENSE.md) | 富文本框架；@tiptap/react | 富文本节点、扩展、编辑命令；现有旧文档适配 | 保留现有旧富文本读写。商业服务、部分高级扩展不等于 MIT 核心；不能用整篇 Markdown 序列化替换原文。 |
| [Vditor](https://github.com/Vanessa219/vditor)；[MIT](https://raw.githubusercontent.com/Vanessa219/vditor/master/LICENSE) | 可嵌入编辑器；vditor | 分栏、所见即所得、即时渲染；数学和图示扩展 | 完整 Markdown UI 候选；React 容器封装成本中。须验证 Lute 转换、模式切换和原文保真；字体、主题和渲染依赖需本地化。 |
| [Cherry Markdown](https://github.com/Tencent/cherry-markdown)；[Apache-2.0，附第三方许可](https://raw.githubusercontent.com/Tencent/cherry-markdown/dev/LICENSE) | 可嵌入编辑器；cherry-markdown | 源码/预览、表格和图片可视编辑、Mermaid、数学、导出 | 中文资料丰富；当前 README 还提供 Tauri 客户端入口。可借鉴或单独试验，替换本项目正文编辑器成本高。 |
| [Milkdown / Crepe](https://github.com/Milkdown/milkdown)；[MIT](https://raw.githubusercontent.com/Milkdown/milkdown/main/LICENSE) | 可嵌入编辑器；@milkdown/crepe | 基于 ProseMirror 的 Markdown 富文本、插件、工具栏 | 适合新建富文本交互，不自动满足原文逐字符保留；现有文档主编辑器替换需重新验证源码、IME 和撤销。 |
| [MDXEditor](https://github.com/mdx-editor/editor)；[MIT](https://raw.githubusercontent.com/mdx-editor/editor/main/LICENSE) | React 组件；@mdxeditor/editor | 自然编辑 Markdown、表格、代码块、图片和 JSX/MDX | React 集成便利。导入导出属于结构化转换边界；未知 MD/MDX 不得静默丢失，外部文档中的 JSX 不可直接作为可信代码执行。 |
| [React MD Editor](https://github.com/uiwjs/react-md-editor)；[MIT](https://raw.githubusercontent.com/uiwjs/react-md-editor/master/LICENSE) | React 组件；@uiw/react-md-editor | textarea 编辑、语法高亮、分栏预览、工具栏、深色主题 | 适合备注、说明等短文本字段。不是现有 CodeMirror 会话的无成本替代；清洗预览和 Tab 行为须接项目约定。 |
| [ByteMD v1](https://github.com/pd4d10/bytemd)；[MIT](https://raw.githubusercontent.com/pd4d10/bytemd/main/LICENSE) | 跨框架组件；@bytemd/react | 编辑/预览、插件、GFM、数学、Mermaid | 仓库已转到 pd4d10/bytemd；README 指向另一个 v2 开发仓库。v1 最近 push 较旧，长期维护和 React 19 适配需评估。 |
| [EasyMDE](https://github.com/Ionaru/easy-markdown-editor)；[MIT](https://raw.githubusercontent.com/Ionaru/easy-markdown-editor/master/LICENSE) | 成品组件；easymde | 工具栏、源码编辑、预览、常见 Markdown 快捷操作 | 用于轻量说明面板。不能把其内部编辑历史与现有正文历史当成同一条；大正文替换收益有限。 |
| [MarkText](https://github.com/marktext/marktext)；[MIT](https://raw.githubusercontent.com/marktext/marktext/develop/LICENSE) | 完整 Electron 桌面应用；源码/发行包 | 桌面 Markdown 写作、即时编辑及文件工作流 | 想独立使用可以直接看发行包；想嵌入 Tauri 则需拆编辑内核，不能把 Electron 整机当 React npm 组件。最近 push 不等于稳定安装包已更新。 |
| [TOAST UI Editor](https://github.com/nhn/tui.editor)；[MIT](https://raw.githubusercontent.com/nhn/tui.editor/master/LICENSE) | 成品组件；@toast-ui/editor | Markdown/WYSIWYG、表格、插件、React 包装 | 2026-09-02 已归档。免费许可仍有效，但新主编辑器选型降级；须自行承担维护和验证，不以历史 Star 数作为活跃依据。 |
| [HashMD](https://github.com/pd4d10/hashmd)；[MIT](https://raw.githubusercontent.com/pd4d10/hashmd/main/LICENSE) | ByteMD v2 开发仓库；源码 | 后续 Markdown 编辑器方向 | README 明示开发中，最近 push 为 2024 年；只列观察，不作为今天可直接上线的成熟替代。 |

**思维导图（5 项）**

| 项目与许可 | 形态 / 取用入口 | 可直接复用的能力 | 对 MosaicMind 的适配判断与限制 |
| --- | --- | --- | --- |
| [Mind Elixir](https://github.com/SSShooter/mind-elixir-core)；[MIT](https://raw.githubusercontent.com/SSShooter/mind-elixir-core/master/LICENSE) | 可嵌入编辑器；mind-elixir | 节点编辑/拖放、关系线、概要、撤销、主题、SVG/PNG/HTML | 独立导图编辑候选优先。需对接本项目主题 ID、关系、保存和历史；README 的性能描述不能替代本项目 4800 节点实测。 |
| [SimpleMindMap / 思绪](https://github.com/wanglin2/mind-map)；[MIT（开源库/Web）](https://raw.githubusercontent.com/wanglin2/mind-map/main/LICENSE) | JS 库 simple-mind-map；另有 Vue 2 示例 | 多结构布局、富文本节点、关联线、概要、外框和格式转换 | 开源库/Web 已低维护，客户端/插件闭源。开源文档明确不做多根自由节点；本项目已有自由主题，不能直接等价替换。按源码实际插件核对免费范围。 |
| [jsMind](https://github.com/hizzgdev/jsmind)；[BSD-3-Clause（实际文本）](https://raw.githubusercontent.com/hizzgdev/jsmind/master/LICENSE) | 轻量 JS 编辑库；jsmind | 树形导图、节点操作、编辑、主题和数据格式 | 轻量候选，适合简单导图。复杂关系、自由主题、属性面板、恢复与完整导出仍需产品层实现；API 的 NOASSERTION 不代表无许可证。 |
| [Markmap](https://github.com/markmap/markmap)；[MIT](https://raw.githubusercontent.com/markmap/markmap/master/LICENSE) | Markdown 投影；当前 README 使用 @markmap/parse、@markmap/view | 标题/列表转交互导图、折叠缩放、SVG/PNG | 适合待开发 Markdown 结构导图的只读原型。拖拽回写、稳定源码区间和单次 undo 必须自建适配；不能整篇 stringify 回写。旧教程包名不一定适用于当前主分支。 |
| [KityMinder Core](https://github.com/fex-team/kityminder-core)；[BSD-3-Clause](https://raw.githubusercontent.com/fex-team/kityminder-core/dev/LICENSE) | 核心库；kityminder-core | 树/图可视化、基础脑图编辑、主题与布局 | 只取核心需自行做 UI；和 GPL 的 kityminder-editor 必须分开。2024 年后无本轮可见新 push，旧工具链与维护成本较高。 |


后续分类与适配记录：

- [图示与基础引擎](OPEN_SOURCE_EDITOR_CATALOG_2026-11-09.diagrams.md)
- [条件候选](OPEN_SOURCE_EDITOR_CATALOG_2026-11-09.conditional.md)
- [许可、适配与查证](OPEN_SOURCE_EDITOR_CATALOG_2026-11-09.integration.md)
