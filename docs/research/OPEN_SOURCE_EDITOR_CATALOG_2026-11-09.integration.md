# 编辑器选型：integration

[返回目录](OPEN_SOURCE_EDITOR_CATALOG_2026-11-09.md)

**必须单列的许可与维护结论**

1. **SimpleMindMap**：免费 MIT 开源库/Web 与闭源客户端/插件是两组内容。开源 README 已标低维护；开源详细说明明确排除多个根节点和概要节点继续分叉。本项目已有自由主题，因此直接替换会有功能回退风险。许可声明与注明来源应随发行保留。[开源功能/限制](https://github.com/wanglin2/mind-map/blob/main/README_MORE_ZH.md)。
2. **KityMinder**：core 的 BSD-3-Clause 与 editor 的 GPL-2.0 不可互相替代。要低义务复用只能核对取用的核心代码和其依赖，完整编辑器不能因为 core 是 BSD 就按 BSD 分发。
3. **bpmn-js / dmn-js**：许可证包含持续显示 bpmn.io 水印的明确条款；不能用 CSS 遮挡或删源码去除，也不能标成标准 MIT。需要去标识应另行取得相应授权。
4. **draw.io**：源码 Apache-2.0 仍赋予按条款复用代码的权利；当前 README 又将该仓库称为测试版本、提供付费生产版本，并为图标/模板增加 Atlassian 生态用途限制。本轮没有把这些不同层面的条款合并成“商用必须付费”，也没有把整套发行包承诺成无条件免费；选定提交、发行物、资源包与嵌入/部署方式后再定案。[当前 README](https://github.com/jgraph/drawio#readme)、[嵌入说明](https://www.drawio.com/doc/faq/embed-mode)。
5. **tldraw**：本轮实际默认许可证排除生产使用；开发可用不代表生产免费。不借旧版本的 MIT 印象判断当前 SDK。[当前许可](https://github.com/tldraw/tldraw/blob/main/LICENSE.md)。
6. **TOAST UI Editor**：2026-09-02 归档。CodeMirror 的 GitHub 中央仓库也已归档，但 README 明确是迁移到作者自托管站，两者不能做同样的停更结论。[CodeMirror 当前中央仓库](https://code.haverbeke.berlin/codemirror/dev)、[官网](https://codemirror.net/)。
7. **PlantUML**：官方提供不同许可证构建，功能与依赖并不完全相同。本轮仓库 API 检测为 LGPL，但读取的根许可包含 GPL 文本，足以说明不能只依据 GitHub 自动标签判断所下载 JAR。按实际发行构建逐件核验。[官方许可说明](https://plantuml.com/license)。
8. **D2 / Penpot / ELK.js**：可商用，但 MPL/EPL 与 MIT 不同；涉及分发和修改时要提供相应覆盖源码和通知。D2 各布局的当前归属以选定版本为准，不沿用“所有 TALA 永远收费”等旧印象。[MPL 官方 FAQ](https://www.mozilla.org/en-US/MPL/2.0/FAQ/)。
9. **AFFiNE / Joplin**：都是需要读目录许可的项目。AFFiNE 不可统一概括全仓 MIT；Joplin 根默认是 AGPL 且有子目录与商标/图标例外。独立使用完整应用与复制部分代码是不同场景。

**怎样用到 MosaicMind：四种落地方式**

| 方式 | 适合候选 | 仍需完成的宿主工作 |
| --- | --- | --- |
| 挂载现成 React/DOM 编辑器 | Excalidraw、Mind Elixir、Vditor、X6、Frappe、vis-timeline | 固定生命周期、事件到领域命令、稳定 ID、快照、主题、焦点及资源管理 |
| 将完整 Web 应用本地打包为独立视图 | Drawnix、SVG-Edit、Mermaid Live Editor；draw.io 先核发行边界 | 本地资源、明确消息 schema、可信会话与文档绑定、外发入口、原生导入导出和关闭 flush |
| 仅借用渲染/布局 | Markmap、Mermaid、Infographic、Dagre、ELK.js | 版本化投影或明确的新文档模型、Worker 取消/过期拒绝、应用前预览和单次撤销 |
| 独立安装/自部署产品 | MarkText、Freeplane、Penpot、Joplin 等 | 不属于本轮代码集成；若以后再发行/二次开发，按实际发行物履行对应许可 |

依项目约定，编辑器不能直接读写 SQLite、建立第二套自动保存或绕过领域 handler。新独立图示可用自己的明确格式（如 JSON/XML/图示源码），但须接宿主固定快照、operationId、expectedRevision、原回执与恢复协议；编辑器自带 undo/浏览器缓存不自动提供这些保障。

Markdown 派生导图仍以 content.source 为唯一权威，结构操作保留源码范围、同一 CodeMirror transaction/undo，并保护 composition、选区与滚动。从 Markdown/Mermaid 导入到第三方图示默认按“新建可审阅副本”理解，未经样本回读不得承诺无损双向转换。

新能力也应沿已有类型化 handler 补 UI/内部 AI/MCP 接口，明确查询、创建、修改、删除、导出与长任务控制。第三方库的事件 API、官网自带 AI 或名字里带 MCP，不代表已满足本项目授权、幂等、取消、冲突、可核验结果和人工批准约定。不要执行仓库附带技能/插件安装命令来代替正式领域接口。

**候选验证的最小范围（未执行）**

- 固定具体 tag/commit、npm 版本和依赖闭包，核 LICENSE/NOTICE、目录例外、字体/图标、付费插件与外发默认项。当前主分支 README 不能证明某个已发布 npm 版本已含全部功能。
- 在合成文档和独立 appId 中检查 React 19/WebView2、离线加载与严格 CSP；尤其 Vega 的表达式默认代码生成，按 [Vega 官方 CSP 兼容解释器](https://vega.github.io/vega/usage/interpreter/) 配置验证，不以放开 unsafe-eval 解决。
- 验证中文 IME、Tab/Shift+Tab、焦点返回、主题、小窗、销毁、undo、切文档、失败重试和旧回执；既有 100k/1 MiB 正文和 4800 节点导图门槛按本项目原口径验证，不能沿用第三方宣传数据。
- 用真实格式样本检查导入损失、二次打开、中文字体、资源引用、SVG 清洗与 PDF 分页。第三方 SVG 支持不能隐式放开本项目已有 SVG/HTML 资源禁用规则。

**查证口径与维护快照**

下表来自 GitHub REST 仓库元数据的 pushed_at，已换算为上海日期。它表示仓库最近 push，不是稳定版本发布日期、默认分支最后有效功能提交、npm 发布日，也不保证项目持续维护。未取到元数据的条目明确留空；不填猜测的版本或 Star 数。GitHub 自动 license=NOASSERTION 的 Cherry/jsMind/vis/ELK 等已回读实际 LICENSE，未据自动标签排除。

| 项目 | 最近 push（上海日期） | 本轮维护状态 / 仓库迁移 |
| --- | --- | --- |
| CodeMirror 6 | 2026-04-15 | 已归档；开发迁移自托管站 |
| Tiptap | 2026-11-09 | 未归档（不等于积极维护） |
| Vditor | 2026-11-09 | 未归档（不等于积极维护） |
| Cherry Markdown | 2026-11-09 | 未归档（不等于积极维护） |
| Milkdown / Crepe | 2026-11-08 | 未归档（不等于积极维护） |
| MDXEditor | 2026-11-02 | 未归档（不等于积极维护） |
| React MD Editor | 2026-11-03 | 未归档（不等于积极维护） |
| ByteMD v1 | 2025-02-12 | 未归档（不等于积极维护）；现仓库 pd4d10/bytemd |
| EasyMDE | 2026-08-12 | 未归档（不等于积极维护） |
| MarkText | 2026-11-06 | 未归档（不等于积极维护） |
| TOAST UI Editor | 2024-08-01 | 已归档 |
| HashMD | 2024-06-15 | 未归档（不等于积极维护） |
| Mind Elixir | 2026-11-04 | 未归档（不等于积极维护） |
| SimpleMindMap / 思绪 | 2026-08-02 | 未归档（不等于积极维护）；作者明确低维护 |
| jsMind | 2026-05-18 | 未归档（不等于积极维护） |
| Markmap | 2026-11-09 | 未归档（不等于积极维护） |
| KityMinder Core | 2024-03-04 | 未归档（不等于积极维护） |
| Drawnix | 2026-09-08 | 未归档（不等于积极维护） |
| React Flow | 2026-11-08 | 未归档（不等于积极维护） |
| LogicFlow | 2026-10-24 | 未归档（不等于积极维护） |
| AntV X6 | 2026-10-23 | 未归档（不等于积极维护） |
| Excalidraw | 2026-11-08 | 未归档（不等于积极维护） |
| React Diagrams | 2025-04-04 | 未归档（不等于积极维护） |
| Rete.js | 2026-10-25 | 未归档（不等于积极维护） |
| SVG-Edit | 2026-08-06 | 未归档（不等于积极维护） |
| bpmn-js | 2026-11-09 | 未归档（不等于积极维护） |
| dmn-js | 2026-11-09 | 未归档（不等于积极维护） |
| Frappe Gantt | 2026-06-18 | 未归档（不等于积极维护） |
| vis-timeline | 2026-11-09 | 未归档（不等于积极维护） |
| AntV Infographic | 2026-10-20 | 未归档（不等于积极维护） |
| Vega Editor | 2026-11-03 | 未归档（不等于积极维护） |
| Mermaid | 2026-11-09 | 未归档（不等于积极维护） |
| Mermaid Live Editor | 未取到元数据 | README/许可已核；未取元数据 |
| PlantUML | 2026-11-09 | 未归档（不等于积极维护） |
| D2 | 2026-10-12 | 未归档（不等于积极维护）；现仓库 d2lang/d2 |
| nomnoml | 2026-08-20 | 未归档（不等于积极维护） |
| Plait | 2026-09-23 | 未归档（不等于积极维护） |
| AntV G6 | 2026-10-27 | 未归档（不等于积极维护） |
| Cytoscape.js | 2026-11-06 | 未归档（不等于积极维护） |
| Apache ECharts | 2026-10-13 | 未归档（不等于积极维护） |
| Vega-Lite | 2026-11-07 | 未归档（不等于积极维护） |
| ELK.js | 2026-10-28 | 未归档（不等于积极维护） |
| Dagre | 2026-10-25 | 未归档（不等于积极维护） |
| draw.io / diagrams.net | 2026-11-05 | 未归档（不等于积极维护） |
| KityMinder Editor | 2023-09-12 | 未归档（不等于积极维护） |
| Freeplane | 2026-11-09 | 未归档（不等于积极维护） |
| drawDB | 2026-11-08 | 未归档（不等于积极维护） |
| ChartDB | 2026-11-01 | 未归档（不等于积极维护） |
| tldraw | 2026-11-08 | 未归档（不等于积极维护） |
| Penpot | 2026-11-09 | 未归档（不等于积极维护） |
| AFFiNE | 2026-11-09 | 未归档（不等于积极维护） |
| AppFlowy | 2026-11-03 | 未归档（不等于积极维护） |
| Joplin | 2026-11-09 | 未归档（不等于积极维护） |
| Zettlr | 2026-11-08 | 未归档（不等于积极维护） |

本目录共 54 项，其中 11 项单列条件候选。原始元数据、README、LICENSE 和调研脚本保存在已忽略的 docs/audit/editor-catalog-2026-11-09/；本文件为可保留的选型结论。未修改产品代码、依赖或现有未提交文件；未安装第三方候选，未运行产品测试。
