# 思维导图商业接入选型

核查日期：2026-11-12（Asia/Shanghai）。参考 [编辑器目录](OPEN_SOURCE_EDITOR_CATALOG_2026-11-09.md)，重新搜索 GitHub，并读取官方仓库的 LICENSE、版本、类型与关键操作源码；同时核对 npm 元数据和项目当前实现。本文为选型建议，未决定替换、未安装候选、未执行集成或性能验收。

## 建议

- **当前落地：保留已有 React Flow 独立导图，新增 Markmap 的 Markdown 结构投影。** 两者解决不同文档模型的问题，改动范围最可控。
- **若要引入专用脑图编辑器：优先验证 Mind Elixir。** 它已有节点编辑、关系线、概要和大纲等能力，但本轮源码显示单根模型与操作拦截缺口，不能直接无损替换现有导图。
- **若目标是导图、流程图、自由画共用白板：优先验证 Drawnix。** 可嵌 React，Plait 底层支持画板元素模型；新增白板比迁移旧导图更合适。
- SimpleMindMap 留作布局、外框和格式适配的参考；jsMind、KityMinder 不作为本项目升级首选。

筛选按“允许商业分发，并优先兼容闭源产品且无需另购核心授权”处理。MIT/BSD 项须保留相应版权、许可和免责声明；第三方插件、图标、字体与依赖按实际发行闭包分别核查，不能用核心许可证替代。GPL 项并非不能商用，但不满足这里的低义务闭源集成偏好。

## 项目已有能力决定了迁移成本

| 当前事实 | 对选型的影响 |
| --- | --- |
| React 19.3.0；锁定 `@xyflow/react` 12.12.0，`Canvas.tsx` 已使用 React Flow | 已在复用开源画布；换库必须有超过重做适配的收益。 |
| `domain.ts` 有 `main/topic/free`、独立自由根、左右/双向/自由布局、关系线及样式继承 | 单根树编辑器不等价；隐藏一个虚拟根会改变自由主题语义，不能作为无损迁移。 |
| Workspace 已持有会话、撤销、保存、原回执、恢复、搜索、历史与备份链 | 第三方 undo、浏览器自动保存不能接管宿主数据权威。 |
| 当前严格 schema 无节点图片、概要、外框字段 | 库里有按钮不代表可在本项目保存；新增语义需显式设计、持久化与版本化接口。 |
| 4800 节点已有桌面实测；多关系拖动和自然内存增长仍有待解决项 | 不能以候选 README 的“大图流畅”宣称替换后已解决。 |
| Markdown 结构导图仍待开发，要求原文区间与同一正文撤销栈 | Markmap 与当前增量需求更匹配；独立脑图 JSON 不能成为第二正文。 |

事实入口：[模型](../../src/mindmap/domain.ts)、[画布](../../src/mindmap/Canvas.tsx)、[会话](../../src/mindmap/workspace.ts)、[已有 AI 命令](../../src/application/mindmapCommands.ts)、[产品边界](../PRODUCT.md#markdown-结构导图待开发)、[保存约束](../CONTRACTS.md)、[导图验证](../verification/mindmap.md)。

## 候选比较

版本是本轮实际读取的 npm `latest`，除明确标注的源码版本外；不把 GitHub Release、根工作区版本和 npm 包版本混用。

| 候选与核心许可 | 核实版本 | 可复用能力 | 本项目判断 |
| --- | --- | --- | --- |
| [Mind Elixir](https://github.com/SSShooter/mind-elixir-core)，MIT | `mind-elixir` 6.0.0 | 节点/拖放、多选、关系线、概要、主题、大纲；TS 接口，核心 npm 元数据无运行依赖 | **专用编辑器首选验证对象**；单根与事务适配未过关，不建议直接替换。 |
| [Markmap](https://github.com/markmap/markmap)，MIT | `@markmap/parse` / `@markmap/view` 1.1.0 | 标题/列表投影、折叠缩放、主题、SVG/Canvas 渲染及 SVG/PNG 导出 | **Markdown 结构视图首选**；首期只读投影和定位，结构回写另验。 |
| [Drawnix](https://github.com/plait-board/drawnix)，MIT | npm `@drawnix/drawnix` 0.4.0-0；所读源码子包为 0.4.0 | 成品导图/流程/自由画 UI，React 组件与变更回调 | **新增综合白板首选**；npm latest 是预发布版本，不能假定与 develop 等价。 |
| [Plait](https://github.com/worktile/plait)，MIT | `@plait/mind` 0.94.1 | 导图、绘图、布局及画板插件底座 | Drawnix 底层；只要成品编辑器时先评估 Drawnix，不从底层重造整套面板。 |
| [SimpleMindMap](https://github.com/wanglin2/mind-map)，MIT 开源库/Web | `simple-mind-map` 0.14.0-fix.3 | 多结构布局、富文本/图片、概要/外框、关联线、格式导入导出 | 能力范围广，但开源版低维护且明确不做多根自由节点；不作为整体替换首选。 |
| [jsMind](https://github.com/hizzgdev/jsmind)，BSD-3-Clause | `jsmind` 0.9.1 | 轻量主题树、节点编辑、主题与序列化 | 适合简单嵌入，难覆盖现有复杂导图与新增概要等需求，收益有限。 |
| [KityMinder Core](https://github.com/fex-team/kityminder-core)，BSD-3-Clause | 所读源码 1.4.50；dev head 提交为 2018-09-20 | 脑图核心、主题和布局 | 维护与旧工具链成本偏高；完整 [Editor](https://github.com/fex-team/kityminder-editor) 是 GPL-2.0，不能套用 Core 许可。 |

SimpleMindMap 的 GitHub 最新 Release 标识为 0.20.0，但库包仍为 0.14.0-fix.3。官方首页同时介绍闭源客户端；其中“自由节点”等客户端能力不能计入开源库。Drawnix 根 `package.json` 的 0.0.2 也不是编辑器子包的可用版本。

额外搜索还发现 [TeamMapper](https://github.com/b310-digital/teammapper)、[Mindmapp](https://github.com/cedoor/mindmapp) 和 [OpenFlowKit](https://github.com/openflowkit/openflowkit)：TeamMapper 偏团队协作应用，官方部署包含 WebSocket 与 PostgreSQL，不适合为当前本地导图引入整套服务；Mindmapp 已归档且 README 明确停止维护；OpenFlowKit 偏架构/流程画布，可留到通用图示选型，暂未核对其导图模型与依赖闭包。这三项仅完成官方元数据和 README 初筛，不作为已完成发行许可审计的候选。

## 三种接入方案

### A：现有独立导图 + Markmap（推荐当前实施）

技术：保留 `src/mindmap`，在 Markdown 文档内增量挂载本地打包的 `@markmap/parse` / `@markmap/view`，先提供标题/列表导图、折叠缩放与双向定位。

**适合原因：** 补齐已经明确的产品缺口，同时复用现有会话与文件链。Markmap 1.1 的类型已含 `position.start/end`，可作为定位输入；但节点 ID 由父路径和内容派生，不能等同于宿主要求的跨改名/移动稳定 ID。需要宿主维护版本绑定及范围映射。[README](https://github.com/markmap/markmap/blob/1b3e86c3ae0f36db94085e839363345ffd5270a7/README.md)、[节点类型](https://github.com/markmap/markmap/blob/1b3e86c3ae0f36db94085e839363345ffd5270a7/packages/core/src/types.ts)。

难度/维护：只读投影为中低；可靠结构回写为高。需要处理与 Cherry 语法差异、重复标题、CRLF/Unicode 范围、稳定 ID 和过期解析；不整篇 stringify，不随输入重复跑整份昂贵渲染。结构编辑沿原 CodeMirror transaction/undo，真实 composition 期间拒绝写入。

地区/运维：运行资源本地打包后可离线使用，不需新增服务器或密钥；构建仍需取得 npm 包。不采用 README 的远程 CDN 自动加载示例；图片和链接沿宿主管理规则。React 19/WebView2 与大文档性能仍须实测。

### B：Mind Elixir 专用脑图编辑器

技术：封装命令式 DOM 编辑器，固定 `mind-elixir` 6.0.0，在受支持的独立导图快照上评估交互与数据映射。无需引入另一个前端框架；不复制其桌面客户端或自动安装仓库附带 AI 技能。

**适合原因：** 专用节点交互、关系线、概要与大纲可减少 UI 自研，提供 operation 事件、节点 before hook 和 destroy 生命周期，较适合包装为宿主视图。[README](https://github.com/SSShooter/mind-elixir-core/blob/73de5c6a617a95fe649cd8e0df7d8ca44b446f61/readme.md)、[MIT](https://github.com/SSShooter/mind-elixir-core/blob/73de5c6a617a95fe649cd8e0df7d8ca44b446f61/LICENSE)。

必须先解决的三个缺口：

1. **自由根：** `MindElixirData.nodeData` 是一棵单根树，未见现有多根自由主题的等价字段。只有普通单根图可作为起始样本；含自由主题的旧图继续保留原视图，不能静默丢弃或自动挂到中心节点下。[数据类型](https://github.com/SSShooter/mind-elixir-core/blob/73de5c6a617a95fe649cd8e0df7d8ca44b446f61/src/types/index.ts)。
2. **写入拦截：** `methods.ts` 的 before 包装仅针对 `nodeOperation`，arrow/summary 直接混入；仅注册 before hook 不能覆盖全部修改。必须逐动作建立“意图→宿主校验/领域命令→快照回显”，必要时适配上游或维护窄 fork；宿主拒绝时编辑器不得残留已生效变更。[方法实现](https://github.com/SSShooter/mind-elixir-core/blob/73de5c6a617a95fe649cd8e0df7d8ca44b446f61/src/methods.ts)。
3. **撤销和新增语义：** 内建 history 与宿主历史要收敛为同一用户动作；不能保留两套互相偏离的 undo。关系方向/走线、样式继承、锁定、备注、折叠等须逐字段往返；图片、概要等需先扩宿主模型及对应 AI/MCP 版本。

难度/维护：单根试验为中；覆盖现有完整独立导图为高。核心无运行依赖不代表导出插件、体积、性能或兼容已验收。地区/运维：本地打包可作为离线路线，无需新服务器或密钥；额外导出插件和节点资源独立核对。

### C：Drawnix + Plait 新增综合白板

技术：优先使用 Drawnix React 组件和 `value/onChange/onValueChange/afterInit` 等入口；仅在确认成品组件存在具体缺口后再下沉 Plait。当前源码根依赖已用 React 19，但不等于本项目 React 19.3/WebView2 验证通过。[组件](https://github.com/plait-board/drawnix/blob/b138ff867943ddff6c4c79560e10ab6ee3b5600e/packages/drawnix/src/drawnix.tsx)、[依赖](https://github.com/plait-board/drawnix/blob/b138ff867943ddff6c4c79560e10ab6ee3b5600e/package.json)。

**适合原因：** 产品若需要导图与流程、自由画同画板，这条路线覆盖范围更直接。Drawnix 接受 `PlaitElement[]`，Plait 的根导图带独立 points，模型能容纳多个顶层导图元素；这是多根候选依据，尚不能证明与 MosaicMind 自由根、跨树关系完全等价。[Plait 类型](https://github.com/worktile/plait/blob/e0d76b0942c5c1e2f62af6ca8098ea7e86bdc841/packages/mind/src/interfaces/element.ts)。

难度/维护：新增独立白板为中高，整体替换为高。上游 Web App 使用 localforage 自动保存，不能直接保留为宿主第二写入链；组件内部文件、清空、快捷键与 history 也需逐入口审查。若新增白板，必须定义明确文档格式、存储/恢复链与版本化 handler，不能把任意 Plait JSON 塞入现有严格导图 schema。[上游存储入口](https://github.com/plait-board/drawnix/blob/b138ff867943ddff6c4c79560e10ab6ee3b5600e/apps/web/src/app/app.tsx)。

地区/运维：核心本地打包可走离线桌面路线，不需部署 SaaS 后端；自行维护组件适配与升级。插件、转换器及文件入口按选定发行物核对；npm 0.4.0-0 和本轮 develop 源码分别验证。

## 推荐后的验证顺序（本轮未执行）

1. 固定 tag/commit、包 integrity、依赖闭包及 LICENSE/NOTICE。Mind Elixir 本轮 npm 为 6.0.0；Markmap 两个入口为 1.1.0。采用 Drawnix 时显式选择 npm 预发布包或固定源码构建，不混用功能承诺。
2. 用合成数据验证核心适配：旧 MosaicMap 往返、自由根、关系方向/走线/样式、宿主拒绝、切图过期结果、一次撤销、保存冲突与 unknown 不丢草稿。只做 Markmap 时对应验证 Markdown 范围与视图状态。
3. 独立 appId/WebView2 验证中文 IME、Tab 焦点、主题、小窗、卸载释放及真实资源；沿项目原口径测 4800 节点与 100k/1 MiB Markdown。候选测试文件存在不代表本项目测试通过。
4. UI、内部 AI、MCP 复用类型化领域 handler；新增语义独立版本，旧 v1 冻结。验证权限、异常、冲突、取消、幂等和界面一致性，不能把第三方事件或它自带 MCP 当作宿主接入完成。

若仅按当前项目交付收益排序：**A → B 的适配验证 → 有综合白板需求时的 C**。若需求改为“从零新建普通单根脑图产品”，Mind Elixir 可升为首选；若必须多根混合白板，Drawnix/Plait 优先进入对照验证。

## 来源与可复核快照

GitHub REST Search 用于发现候选，判断以官方源码/许可为准；GitHub 仓库/Release API 与 npm registry 分别取证，不以搜索摘要判定版本。`pushed_at` 不作为功能维护日期：KityMinder Core 仓库 push 为 2024 年，而本轮 dev head 的提交日期为 2018 年。

| 项目 | 本轮默认分支完整 SHA | 官方许可 |
| --- | --- | --- |
| Mind Elixir | `73de5c6a617a95fe649cd8e0df7d8ca44b446f61` | [MIT](https://github.com/SSShooter/mind-elixir-core/blob/73de5c6a617a95fe649cd8e0df7d8ca44b446f61/LICENSE) |
| Markmap | `1b3e86c3ae0f36db94085e839363345ffd5270a7` | [MIT](https://github.com/markmap/markmap/blob/1b3e86c3ae0f36db94085e839363345ffd5270a7/LICENSE) |
| Drawnix | `b138ff867943ddff6c4c79560e10ab6ee3b5600e` | [MIT](https://github.com/plait-board/drawnix/blob/b138ff867943ddff6c4c79560e10ab6ee3b5600e/LICENSE) |
| Plait | `e0d76b0942c5c1e2f62af6ca8098ea7e86bdc841` | [MIT](https://github.com/worktile/plait/blob/e0d76b0942c5c1e2f62af6ca8098ea7e86bdc841/LICENSE) |
| SimpleMindMap | `e8e5ef9c41bc13ca7b13084e078123adff002242` | [MIT](https://github.com/wanglin2/mind-map/blob/e8e5ef9c41bc13ca7b13084e078123adff002242/LICENSE)、[开源功能限制](https://github.com/wanglin2/mind-map/blob/e8e5ef9c41bc13ca7b13084e078123adff002242/README_MORE_ZH.md) |
| jsMind | `2aeca49716c549e4957535632602bf0cece198b8` | [BSD-3-Clause 实际文本](https://github.com/hizzgdev/jsmind/blob/2aeca49716c549e4957535632602bf0cece198b8/LICENSE) |
| KityMinder Core | `7aabc8d7fc115d31e6f1616fae8c4d8b8d167ee3` | [BSD-3-Clause](https://github.com/fex-team/kityminder-core/blob/7aabc8d7fc115d31e6f1616fae8c4d8b8d167ee3/LICENSE) |
| KityMinder Editor | `75aa71469b1a783ce50fbc37eed962fb6753b168` | [GPL-2.0](https://github.com/fex-team/kityminder-editor/blob/75aa71469b1a783ce50fbc37eed962fb6753b168/LICENSE) |

原始 API、npm、README、LICENSE、关键源码及查询脚本在已忽略的 `docs/audit/mindmap-selection-2026-11-12/`。记录的是元数据与源码审阅，不是 tarball 全依赖许可审计、运行验证或性能结论；未修改产品代码、依赖和已有未提交工作。
