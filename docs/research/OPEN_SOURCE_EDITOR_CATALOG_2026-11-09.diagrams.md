# 编辑器选型：diagrams

[返回目录](OPEN_SOURCE_EDITOR_CATALOG_2026-11-09.md)

**通用图示（8 项）**

| 项目与许可 | 形态 / 取用入口 | 可直接复用的能力 | 对 MosaicMind 的适配判断与限制 |
| --- | --- | --- | --- |
| [Drawnix](https://github.com/plait-board/drawnix)；[MIT](https://raw.githubusercontent.com/plait-board/drawnix/develop/LICENSE) | 完整 Web 白板 + React 源码包 | 思维导图、流程图、自由画、图片、主题、撤销、PNG/JSON | 适合快速补独立白板；支持 Markdown→脑图、Mermaid→流程图，但不能宣称无损双向转换。浏览器缓存自动保存须替换为宿主保存桥接。 |
| [React Flow](https://github.com/xyflow/xyflow)；[MIT（核心）](https://raw.githubusercontent.com/xyflow/xyflow/main/LICENSE) | React 编辑画布；@xyflow/react | 自定义节点/连线、选择、拖拽、视口和交互 | 项目已经使用，架构/流程编辑优先复用。需补图形库、属性面板、布局和领域约束；Pro 示例/支持与免费核心区分。 |
| [LogicFlow](https://github.com/didi/LogicFlow)；[Apache-2.0](https://raw.githubusercontent.com/didi/LogicFlow/master/LICENSE) | 流程编辑框架；@logicflow/core、@logicflow/extension | 节点/边定制、插件、流程数据和格式适配 | 业务流程候选；泳道/BPMN 按实际插件版本核验。图编辑不等于合格的 BPMN 执行引擎；UI、权限和保存仍归宿主管理。 |
| [AntV X6](https://github.com/antvis/X6)；[MIT](https://raw.githubusercontent.com/antvis/X6/master/LICENSE) | 图编辑引擎；@antv/x6 | SVG/HTML 节点、端口/连线、框选、对齐、缩略图等扩展 | 适合精细架构图、ER 图和数据流。专业编辑能力比重新搭基础工具省事；引入后仍须维护一套专用文档语义。 |
| [Excalidraw](https://github.com/excalidraw/excalidraw)；[MIT](https://raw.githubusercontent.com/excalidraw/excalidraw/master/LICENSE) | React 编辑器；@excalidraw/excalidraw | 无限白板、手绘形状、文字、连线、图片、撤销、PNG/SVG/JSON | 可嵌入性高，适合草图和视觉总结。npm 编辑器不自动包含官网实时协作、分享与持久化；字体/图形库资源许可另核。 |
| [React Diagrams](https://github.com/projectstorm/react-diagrams)；[MIT](https://raw.githubusercontent.com/projectstorm/react-diagrams/master/LICENSE) | React 节点编辑框架；@projectstorm/react-diagrams | 节点、端口、连线和可扩展模型 | 可做架构/数据流；相比已用 React Flow 无明显统一栈收益，最近 push 较旧，列备选。 |
| [Rete.js](https://github.com/retejs/rete)；[MIT（核心）](https://raw.githubusercontent.com/retejs/rete/main/LICENSE) | 可视化节点框架；rete 及选定插件 | 节点式编辑、数据流/控制流和渲染插件 | 适合后续可视化处理链或 AI 工作流，普通文档流程图未必首选。需区分图形编辑和真正执行任务、权限、取消等领域逻辑。 |
| [SVG-Edit](https://github.com/SVG-Edit/svgedit)；MIT | 完整 SVG 编辑器；或 @svgedit/svgcanvas | 矢量形状、路径、文字、样式和 SVG 源数据 | 适合自由矢量图和图标编辑，不提供流程/泳道语义。本项目现有附件禁 SVG，引入前需另行定义安全图示文档与导出边界。 |

**专用图表（6 项）**

| 项目与许可 | 形态 / 取用入口 | 可直接复用的能力 | 对 MosaicMind 的适配判断与限制 |
| --- | --- | --- | --- |
| [bpmn-js](https://github.com/bpmn-io/bpmn-js)；[bpmn.io 自定义许可（须保留水印）](https://raw.githubusercontent.com/bpmn-io/bpmn-js/develop/LICENSE) | BPMN 建模编辑器；bpmn-js | BPMN 2.0、池/泳道、事件、任务、网关、XML 和 SVG | 标准业务流程/泳道优先。可以免费商用，必须保留可见 bpmn.io 水印；只提供建模，不等于带后端流程执行服务。 |
| [dmn-js](https://github.com/bpmn-io/dmn-js)；[bpmn.io 自定义许可（须保留水印）](https://raw.githubusercontent.com/bpmn-io/dmn-js/develop/LICENSE) | 决策建模编辑器；dmn-js | 决策表、决策依赖图与 DMN 文件 | 适合规则/决策表专项，优先级取决于真实需求。水印义务与 bpmn-js 同类，不能直接标 MIT。 |
| [Frappe Gantt](https://github.com/frappe/gantt)；[MIT](https://raw.githubusercontent.com/frappe/gantt/master/license.txt) | 交互甘特组件；frappe-gantt | 任务日期/进度编辑、依赖线、时间尺度和只读控制 | 适合独立计划/甘特图。任务表单、冲突检查、里程碑规则、导出分页和可靠保存需宿主实现。 |
| [vis-timeline](https://github.com/visjs/vis-timeline)；[Apache-2.0 OR MIT](https://raw.githubusercontent.com/visjs/vis-timeline/master/LICENSE.md) | 交互时间线组件；vis-timeline | 事件/时间段、分组、缩放、创建/编辑/删除 | 适合独立叙事/项目时间线。现有知识时间线不必直接替换；需要保留来源关系并处理时区、无时间事件和撤销。 |
| [AntV Infographic](https://github.com/antvis/Infographic)；[MIT](https://raw.githubusercontent.com/antvis/Infographic/main/LICENSE) | 信息图引擎，含编辑能力；@antv/infographic | 模板、声明式数据、主题、SVG 和 editable 模式 | 与“视觉化总结”目标高度匹配。内置编辑范围不同于通用白板；AI 配置须 schema 验证、来源绑定、预览后应用，不直接覆盖笔记。 |
| [Vega Editor](https://github.com/vega/editor)；[BSD-3-Clause](https://raw.githubusercontent.com/vega/editor/master/LICENSE) | 完整 Web 图表规格编辑器；源码 | 编辑 Vega/Vega-Lite 规格、实时预览与图表探索 | 适合统计图的源码编辑工作台，界面非原生 React。默认表达式执行与严格 CSP 的兼容须按 Vega 官方解释器路径验证。 |

**文本图示（5 项）**

| 项目与许可 | 形态 / 取用入口 | 可直接复用的能力 | 对 MosaicMind 的适配判断与限制 |
| --- | --- | --- | --- |
| [Mermaid](https://github.com/mermaid-js/mermaid)；[MIT](https://raw.githubusercontent.com/mermaid-js/mermaid/develop/LICENSE) | 渲染引擎；mermaid | 流程、时序、类图、状态、ER、甘特、导图等文本图示 | 项目已经集成，近期最省改造。作为 fenced code block 保留文本权威；渲染器本身不等于完整拖拽式编辑器。 |
| [Mermaid Live Editor](https://github.com/mermaid-js/mermaid-live-editor)；[MIT](https://raw.githubusercontent.com/mermaid-js/mermaid-live-editor/develop/LICENSE) | 完整 SvelteKit Web 编辑器；源码/自建镜像 | 文本编辑、实时图示预览、SVG 和共享链接 | 适合直接自部署或借鉴侧栏编辑体验。默认构建包含外部 renderer/Kroki 链接，纯本地版需在构建时关闭并核对全部外发入口。 |
| [PlantUML](https://github.com/plantuml/plantuml)；[多构建许可：GPL/LGPL/Apache/MIT 等，依构建](https://raw.githubusercontent.com/plantuml/plantuml/master/LICENSE) | 文本图示工具；选定 JAR 或当前浏览器构建 | UML、活动/泳道、用例、部署、ER、甘特等 | 不要仅凭仓库 API 的 LGPL 标签判断整包许可。官方提供不同许可证构建，功能/依赖不同；本地 Java/JS 构建、Graphviz、字体和打包体积均需核验。 |
| [D2](https://github.com/d2lang/d2)；[MPL-2.0（核心）](https://raw.githubusercontent.com/d2lang/d2/master/LICENSE.txt) | 文本图示编译器；d2lang/d2 的 CLI/源码 | 架构、容器分组、连线、主题和布局 | 适合本地生成架构图；已迁移到 d2lang/d2。分发需履行 MPL 覆盖源码义务，各布局/字体/附带组件独立核验；无此处已实测的 Tauri 集成。 |
| [nomnoml](https://github.com/skanaar/nomnoml)；[MIT](https://raw.githubusercontent.com/skanaar/nomnoml/master/LICENSE) | 文本 UML 渲染库 + Web 编辑入口；nomnoml | 简洁类图/关联结构、布局与 SVG | 适合轻量 UML 源码预览。不是完整 UML 套件，也不是所见即所得建模平台。 |

**基础引擎（7 项）**

| 项目与许可 | 形态 / 取用入口 | 可直接复用的能力 | 对 MosaicMind 的适配判断与限制 |
| --- | --- | --- | --- |
| [Plait](https://github.com/worktile/plait)；[MIT](https://raw.githubusercontent.com/worktile/plait/develop/LICENSE) | 插件式画板框架；@plait/* | 白板、导图/绘图插件及多框架适配基础 | Drawnix 底层；想快速落地优先评估 Drawnix，想定制底层再研究 Plait。不要误取已重定向到 x-plait 的旧 plait-board/plait 仓库。 |
| [AntV G6](https://github.com/antvis/G6)；[MIT](https://raw.githubusercontent.com/antvis/G6/v5/LICENSE) | 图可视化引擎；@antv/g6 | 关系图、布局、交互、图分析显示 | 适合知识关系展示，具备交互不等于成品图表编辑器；项目已有 Sigma/Graphology，新增应有明确收益。 |
| [Cytoscape.js](https://github.com/cytoscape/cytoscape.js)；[MIT](https://raw.githubusercontent.com/cytoscape/cytoscape.js/unstable/LICENSE) | 关系网络引擎；cytoscape | 图数据、布局、样式、交互和图算法 | 适合复杂网络探索；流程编辑面板、标准文件和事务仍需自建，各布局扩展单独核许可。 |
| [Apache ECharts](https://github.com/apache/echarts)；[Apache-2.0](https://raw.githubusercontent.com/apache/echarts/master/LICENSE) | 统计可视化引擎；echarts | 柱线饼、关系、树、桑基、热力等图表 | 适合统计图渲染；不是现成拖拽图表编辑器，需自行做数据/配置 UI。地图底图和第三方资源另核。 |
| [Vega-Lite](https://github.com/vega/vega-lite)；[BSD-3-Clause](https://raw.githubusercontent.com/vega/vega-lite/main/LICENSE) | 声明式统计图语言/编译器；vega-lite | 用 JSON 描述图表、编码、变换和交互 | 适合 AI 结构输出生成统计图；需要配 Vega/View 或编辑器。严格 CSP 需走官方表达式解释器等兼容配置并实际测试。 |
| [ELK.js](https://github.com/kieler/elkjs)；[EPL-2.0（实际 LICENSE）](https://raw.githubusercontent.com/kieler/elkjs/master/LICENSE.md) | 自动布局；elkjs | 分层图布局、端口、层次结构与边路由 | 只做几何布局，无编辑 UI；可以置于可取消 Worker。EPL 覆盖部分源码和通知义务需单独处理，不能归入 MIT。 |
| [Dagre](https://github.com/dagrejs/dagre)；[MIT](https://raw.githubusercontent.com/dagrejs/dagre/master/LICENSE) | 有向图自动布局；@dagrejs/dagre | 分层节点排布和连线布局 | 轻量布局备选；不是编辑器。需保护手动锁定位置，布局结果预览后单次应用，不能成为第二条保存路径。 |
