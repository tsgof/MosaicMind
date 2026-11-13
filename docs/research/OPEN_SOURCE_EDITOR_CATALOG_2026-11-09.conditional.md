# 编辑器选型：conditional

[返回目录](OPEN_SOURCE_EDITOR_CATALOG_2026-11-09.md)

**条件候选（11 项）**

| 项目与许可 | 形态 / 取用入口 | 可直接复用的能力 | 对 MosaicMind 的适配判断与限制 |
| --- | --- | --- | --- |
| [draw.io / diagrams.net](https://github.com/jgraph/drawio)；[代码 Apache-2.0；资源另有条款](https://raw.githubusercontent.com/jgraph/drawio/dev/LICENSE) | 完整通用图示 Web 应用；本地构建/嵌入协议 | 流程、架构、网络、ER、泳道、UML 等成熟绘图 UI | 当前 README 将此仓库称为测试版并提到付费生产版；图标/模板禁止未授权用于 Atlassian 生态。Apache 代码权利与商业发行包/资源条款分开核对，暂不列无条件免费即用首选。 |
| [KityMinder Editor](https://github.com/fex-team/kityminder-editor)；[GPL-2.0](https://raw.githubusercontent.com/fex-team/kityminder-editor/master/LICENSE) | 完整脑图 Web 编辑器；旧 AngularJS | 带菜单、热盒、样式等的完整脑图界面 | 可商用，但分发衍生/组合软件须评估 GPL 义务；不能将核心 BSD 许可套到完整 editor。旧 Bower/Grunt/AngularJS 栈成本高。 |
| [Freeplane](https://github.com/freeplane/freeplane)；[GPL-2.0（及随附组件许可）](https://raw.githubusercontent.com/freeplane/freeplane/1.13.x/license.txt) | 完整 Java 桌面脑图应用 | 成熟离线脑图编辑与文件工作流 | 适合直接独立使用或开源再发行；不是可直接嵌 React 的组件。闭源集成需评估分发/组合边界。 |
| [drawDB](https://github.com/drawdb-io/drawdb)；[AGPL-3.0](https://raw.githubusercontent.com/drawdb-io/drawdb/main/LICENSE) | 完整 Web 数据库关系图编辑器 | 表/列/关系可视编辑、ER 图及 SQL 工作流 | ER 成品能力强，但不能当作无开源义务的闭源嵌入库；修改服务和分发的对应源码义务须落实。 |
| [ChartDB](https://github.com/chartdb/chartdb)；[AGPL-3.0](https://raw.githubusercontent.com/chartdb/chartdb/main/LICENSE) | 完整 Web 数据库图示应用 | 数据库结构导入、ER 可视化与编辑 | 适合独立部署/遵循 AGPL 的方案；数据库连接、导入和可能的云端能力按选定版本审查，不自动授予本项目数据库访问权。 |
| [tldraw](https://github.com/tldraw/tldraw)；[自定义 tldraw license](https://raw.githubusercontent.com/tldraw/tldraw/main/LICENSE.md) | 画板 SDK；tldraw | 完整白板交互与形状体系 | 当前默认许可只允许开发环境，禁止无单独许可的生产使用；源码可见不等于免费开源商用 SDK，排除出零授权费生产首选。 |
| [Penpot](https://github.com/penpot/penpot)；[MPL-2.0](https://raw.githubusercontent.com/penpot/penpot/develop/LICENSE) | 完整自托管设计协作平台 | 矢量设计、布局、原型和协作 | 可商用并履行 MPL 义务；偏设计平台而非轻量图表组件。后端/服务运维和架构改造成本高，不建议为流程图引入整套平台。 |
| [AFFiNE](https://github.com/toeverything/AFFiNE)；[目录混合许可；大部分 MIT，后端/原生目录另行许可](https://raw.githubusercontent.com/toeverything/AFFiNE/canary/LICENSE) | 完整知识库/文档/白板产品 | 块文档、白板和工作空间 | 根 LICENSE 将 backend、common/native 指向另一个许可文件；不可概括为全仓库 MIT。若只取某个子包，须先核该目录与依赖闭包。 |
| [AppFlowy](https://github.com/AppFlowy-IO/AppFlowy)；[AGPL-3.0（核目录例外）](https://raw.githubusercontent.com/AppFlowy-IO/AppFlowy/main/LICENSE) | 完整 Flutter 知识工作台 | 文档和工作空间组织 | 适合独立产品参考/遵循 AGPL 的使用；不是 React 编辑组件，搬入现有项目成本高。 |
| [Joplin](https://github.com/laurent22/joplin)；[默认 AGPL-3.0-or-later，子目录可例外](https://raw.githubusercontent.com/laurent22/joplin/dev/LICENSE) | 完整跨平台 Markdown 笔记应用 | Markdown 笔记、资源、组织及同步工作流 | 适合独立使用/架构参考。根许可明确目录例外，标志图标另有限制；不能按历史 MIT 印象直接闭源复制当前版本。 |
| [Zettlr](https://github.com/Zettlr/Zettlr)；[GPL-3.0](https://raw.githubusercontent.com/Zettlr/Zettlr/develop/LICENSE) | 完整 Electron Markdown 写作应用 | 长文写作、Markdown 文件组织和学术写作工作流 | 适合直接使用或满足 GPL 的再发行；不是可直接嵌入 React 的组件，独立应用用途与代码集成需分开。 |
