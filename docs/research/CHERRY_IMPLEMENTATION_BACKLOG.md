# Cherry Markdown 交互差距：MosaicMind 待实现清单

2026-11-20 · 源码调研与候选需求，不代表已排期、已实现或通过发布验收。当前功能以工作树代码和专项为准；[11 月 18 日对照](CHERRY_FEATURE_GAP_2026-11-18.md)保留当时的建议与实施进展，本页不重复登记已落地能力。

## 从哪里开始

| 建议顺序 | 交付目标 | 详情 |
|---|---|---|
| 1 · 已接入 | **直接在分栏表格上增删行列、设置对齐**：不先打开面板，复用现有规则 | [T01](CHERRY_BACKLOG_TABLES.md#t01-表格行列就地菜单) |
| 2 · 已接入 | **手动移动行列**：分栏拖动／行列菜单与工具；不同于排序 | [T02](CHERRY_BACKLOG_TABLES.md#t02-手工移动行或列) |
| 独立阶段 · 已接入 | **图片点开看大图**：分栏和阅读均支持，不写正文 | [R01](CHERRY_BACKLOG_READING.md#r01-正文图片查看器) |
| 可并行立项 | **贴完再选格式、选中全部查找匹配**。独立于表格写入，可单独验收和发布 | [W01/W02](CHERRY_BACKLOG_WRITING.md) |
| 下一批 | 单元格原位输入、插表尺寸网格、普通列表项就地改字、长代码块折叠、脚注卡、富文本复制 | [表格与列表](CHERRY_BACKLOG_TABLES.md)、[写作与剪贴板](CHERRY_BACKLOG_WRITING.md)、[阅读与互操作](CHERRY_BACKLOG_READING.md) |
| 需求触发 | 新格式、文档布局写入、外部文件编辑和附加渲染器，先定格式、权限、导出和恢复边界 | [后续候选](CHERRY_BACKLOG_READING.md#后续候选与非目标) |

优先级是建议，不以 Cherry 的功能数量为目标。各子页用「**已有但绕路**」「**缺失**」「**边界待定**」「**按需**」描述差距；编号只用于需求追踪，不占开发任务或 MCP ID。各项当前实现和验收状态以子页及专项为准；未标接入的仍为候选。

## 对照口径与复核范围

- 比较快照是 Tencent/cherry-markdown [`3a5868d51ce28634cafbf4259e4ff6e3eb36fb57`](https://github.com/Tencent/cherry-markdown/tree/3a5868d51ce28634cafbf4259e4ff6e3eb36fb57)：基础库 **0.11.13**、桌面端 **0.5.3**、独立 Milkdown 包 **0.0.2**。子页用 `C/` 指上游 `packages/cherry-markdown/src/`，`D/` 指 `packages/client/src/`，`M/` 指 `packages/milkdown/src/`。没有把桌面端、第三方插件或可选配置都算成基础库默认能力。
- 本项目固定 [Cherry Editor/CM6Adapter 0.11.11 子集](../../vendor/cherry-editor/README.md)，上游源码出现在 vendor 不等于被宿主注册；判断缺口优先查生产入口 [`CherryEditorPanel`](../../src/editor/cherry/CherryEditorPanel.tsx)、[`useCherryEditorLifecycle`](../../src/editor/cherry/useCherryEditorLifecycle.ts) 和 [`MarkdownPreviewContent`](../../src/editor/MarkdownPreviewContent.tsx)。旧 TipTap、独立导图和白板不被视作 Markdown 模式，也不改造它们来填缺口。
- 基础库：复查 `Cherry.config.js`、`Editor.js`、`Previewer.js`、`toolbars/HookCenter.js`、`PreviewerBubble.js` 的注册、配置和分派，并追到剪贴板、查找、表格、列表、代码、脚注、图片、公式及图示 handler。桌面端：对照文件操作、灯箱、历史、Milkdown 适配；独立 Milkdown：检查表格、图表和链接相关实现与测试入口。不为未运行过的配置组合声称已经实测。
- VS Code 本轮查到 `packages/vscodePlugin/src/extension.ts` 的预览事件、文档编辑队列、上传分离和 `textEdit.ts` 局部替换；小程序 `packages/miniProgram/src/renderer/index.js` 是数据型流式渲染。二者用于识别宿主差异，**不**作为 MosaicMind 本轮对标功能，也未逐项跑插件、微信运行时或所有 Cherry 插件组合。此清单涵盖已确认项目，不宣称枚举上游能力全集。

## 复用与实现边界

1. **直接复用独立逻辑，适配其余部分。** 候选包括插表网格计算、拖动落点反馈、菜单定义与逐行 diff；优先用已有 React 控件和本项目 handler。上游对预览 DOM 的命令式注入、按内容猜源码位置、内部 CodeMirror 写回、逐键提交，均不作为新的写入路径。直接引入源码前逐文件核对许可证、第三方 NOTICE、依赖闭包，记录版本、提交、来源和本地修改；上游基础库和 Milkdown 包标为 Apache-2.0，不假设第三方依赖、客户端素材和服务同许可。
2. **同一会话、一个正文权威。** `content.source` 唯一权威；以对象位置、文档/会话、版本、原始片段固定意图，重验后走原有局部补丁和编辑器事务。拖动、对话或候选不写正文；一次显式动作一次撤销。过期不猜测重定位，不丢暂存内容。不新增保存权威，不跳过固定操作、回执和草稿恢复协议。见 [CONTRACTS](../CONTRACTS.md)。
3. **UI、AI、MCP 共用领域语义。** T01/T04 等复用已有动作，不为 UI 入口另造协议；新增写动作从有效范围、只读、过期、权限、取消、幂等到同步 UI 有明确结果，新接口独立版本，不扩冻结 v1。快捷键、拖动、系统剪贴板、临时视图属于宿主交互，不向外部暴露任意 UI 操作或剪贴板；可机器复用的部分用类型化查询、调用者显式内容、生成产物和现有资源批准替代。在每项落地时登记覆盖清单中适用入口；例外须记理由、替代入口、验收人和复查条件，不能提前标完成。见 [R1-A](../ai/R1A_SPEC.md) 和 [MCP 覆盖清单](../mcp/capabilities.csv)。
4. **先跑真实任务，再谈视觉。** 新增入口按[验收索引](../verification/README.md#markdown-与工作台)跑正负例。编辑相关须验双输入、真实 IME、过期和冲突；适用时验浅深色、高对比、减少动效、窄窗口、键盘、读屏和焦点返回。涉及系统剪贴板、文件、资源或保存时，用独立 appId 与合成数据做桌面验收。未运行项写原因；不能拿快照或通用测试代替专项。

## 已有能力：不要重复立项

四种 Markdown 模式、两种输入链、源码选区浮条、阅读查找与标题编号、代码块复制和行号、链接就地操作、正文目录/左侧目录/书签/分栏同步、Word/网页富粘贴、GFM Alerts、任务状态就地勾选、顶层可视表格增删/对齐/排序/多格粘贴、表格生成独立 Mermaid 图表快照、Mermaid 放大和返回源码、受管图片宽度/对齐/分栏拖宽/引用替换/裁剪、历史预览与恢复、多格式导出（含已接入的 Windows 可检索 PDF）、Windows 打开后的显式预检导入。已有项的范围和已知限制见 [STATUS](../STATUS.md) 与[专项索引](../verification/README.md)，不等于发布已验完。

## 清单形成时的调研证据

- 固定上游源码已检出并复核提交，原始检出留在忽略的 `docs/audit/cherry-source-gap-2026-11-20/upstream/`；无需提交整包快照。
- 本项目表格、预览、富粘贴和查找基线：8 个测试文件、57 项通过。本轮重跑 `node scripts/check-cherry-workbench.mjs --tables-only`（`MOSAICMIND_BROWSER_NODE_MODULES` 指向隔离 Playwright 目录），使用独立 Edge profile 与合成数据，42 项通过。截图和结果在 `docs/audit/cherry-workbench-1795165910251/`；这是已有功能基线，不是待实现项的验证。
- 形成清单时只改研究文档；未在上游浏览器逐项复测，未为待实现项跑新 UI、真实 IME、隔离 Tauri 或正式发布验收。
