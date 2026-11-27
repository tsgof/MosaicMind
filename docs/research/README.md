# 选型与研究入口

## 已接入：以仓库固定产物为准

| 模块 | 来源、版本和限制 |
|---|---|
| Markdown | Apache-2.0 Cherry Editor / CM6Adapter：[固定发行物](../../vendor/cherry-editor/README.md)、[宿主适配与许可](../verification/cherry-document-subsystem.md#来源与商业分发)。不整套接入上游商业客户端能力。 |
| 图示白板 | MIT Drawnix + Plait：[固定发行物](../../vendor/drawnix/README.md)、[宿主适配与许可](../verification/whiteboards.md)。React Flow 独立导图仍由 [MosaicMap](../verification/mindmap.md) 维护，不做自动迁移。 |
| 图片/主题自动配色 | [产品接入与限制](../verification/image-theme-integration.md)、[算法来源与研究](IMAGE_THEME_COLOR_SCHEME.md)。研究覆盖不计入产品验收。 |

## 产品创新

- [产品创新研究总览](PRODUCT_INNOVATION.md)：按写作交接、证据驱动、判断资产三条线对读；共用流程、实验排序和停止条件集中查阅，不是开发排期。

## Markdown 对标与设计

- [Cherry Markdown 对标与实施索引](CHERRY_IMPLEMENTATION_BACKLOG.md)：对标约束、已接入和待验边界；分册覆盖[表格与列表](CHERRY_BACKLOG_TABLES.md)、[写作与阅读](CHERRY_BACKLOG_EDITOR.md)。当前续办入口：[2026-11-26 差距复核](CHERRY_FEATURE_GAPS_2026-11-26.md)；[2026-11-18 差距评估](CHERRY_FEATURE_GAP_2026-11-18.md)是历史基线。
- [Markdown 写作界面设计规范](MARKDOWN_WRITING_UI_DESIGN.md)：写作栏、表格与图示入口、对象编辑和验收门槛；同页保留早期正文工具栏对照。
- [Cherry 文字与整篇底板外观提案](CHERRY_THEME_AND_PLATE_UI.md)：应用主题、整篇文字底板与文字衬底的分层，8 个 Cherry 预设与对比度守卫；配套[可交互原型](cherry-theme-plate-prototype.html)。

## 项目文档库原型

- [侧栏文档库 v2](sidebar-library-v2/README.md)：项目文档和本地文件夹的分工、可运行样稿与复验入口；[专项验收](../verification/sidebar-library-v2-acceptance.md)单独记录。

## 待实际需求触发：图示候选速查

以下来自 2026-11-09 选型，非当前依赖或排期。优先复用已有 Drawnix/React Flow；仅在专用语义或交换格式存在实际缺口时重新评估。届时以拟锁定的 tag/commit 和发行物核对许可证、依赖闭包、资源和 NOTICE；验证脱网构建、真实样本回读、数据/撤销/恢复边界。专用能力见 [PRODUCT](../PRODUCT.md#多元文档能力范围)。

| 项目与当时核对的许可 | 入口 | 可复用范围 | 限制 |
|---|---|---|---|
| [LogicFlow](https://github.com/didi/LogicFlow)；[Apache-2.0](https://raw.githubusercontent.com/didi/LogicFlow/master/LICENSE) | 流程编辑框架；@logicflow/core、@logicflow/extension | 节点/边定制、插件、流程数据和格式适配 | 业务流程候选；泳道/BPMN 按实际插件版本核验。图编辑不等于合格的 BPMN 执行引擎；UI、权限和保存仍归宿主管理。 |
| [AntV X6](https://github.com/antvis/X6)；[MIT](https://raw.githubusercontent.com/antvis/X6/master/LICENSE) | 图编辑引擎；@antv/x6 | SVG/HTML 节点、端口/连线、框选、对齐、缩略图等扩展 | 适合精细架构图、ER 图和数据流。专业编辑能力比重新搭基础工具省事；引入后仍须维护一套专用文档语义。 |
| [bpmn-js](https://github.com/bpmn-io/bpmn-js)；[bpmn.io 自定义许可（须保留水印）](https://raw.githubusercontent.com/bpmn-io/bpmn-js/develop/LICENSE) | BPMN 建模编辑器；bpmn-js | BPMN 2.0、池/泳道、事件、任务、网关、XML 和 SVG | 标准业务流程/泳道优先。可以免费商用，必须保留可见 bpmn.io 水印；只提供建模，不等于带后端流程执行服务。 |
| [Frappe Gantt](https://github.com/frappe/gantt)；[MIT](https://raw.githubusercontent.com/frappe/gantt/master/license.txt) | 交互甘特组件；frappe-gantt | 任务日期/进度编辑、依赖线、时间尺度和只读控制 | 适合独立计划/甘特图。任务表单、冲突检查、里程碑规则、导出分页和可靠保存需宿主实现。 |
| [vis-timeline](https://github.com/visjs/vis-timeline)；[Apache-2.0 OR MIT](https://raw.githubusercontent.com/visjs/vis-timeline/master/LICENSE.md) | 交互时间线组件；vis-timeline | 事件/时间段、分组、缩放、创建/编辑/删除 | 适合独立叙事/项目时间线。现有知识时间线不必直接替换；需要保留来源关系并处理时区、无时间事件和撤销。 |

原轮次的完整候选、版本与比较见[维护记录](../verification/maintenance.md#2026-11-18-整合)。
