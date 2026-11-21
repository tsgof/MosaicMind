# Cherry Markdown 自动目录

## 当前左侧合并入口（2026-11-16）

按最新交互要求，目录移入左侧短线导航：工具栏「目录」和左侧目录按钮展开标题列表，收起回到短线。右侧目录移除；仍复用 `MarkdownOutline` 和已有解析标题，沿共享 `navigationHandler` 的快照校验和定位入口，当前项与短线共用滚动/选区观察。阅读定位保持源码光标，分栏跟随最近操作侧。关闭短线外观设置后仍可从工具栏按需查看目录。无标题显示空目录提示，收起后继续段落导航。

当前回归：`node scripts/check-cherry-workbench.mjs --outline-only` 与 `src/editor/cherry/markdownToc.test.tsx`；不用正文 `[toc]`，验证无右侧目录、滚动/选区驱动当前项高亮、折叠和真实跳转。浏览器命令附加 `--outline-negative-control`，压窄目录后必须命中布局断言。[快速导航](quick-navigation.md)记录合并后的证据，下方为前期实现证据。

<a id="右侧悬浮目录2026-11-12-用户截图校正"></a>

## 历史：右侧悬浮目录（2026-11-12，已替换）

用户需求是 Cherry `src/toolbars/Toc.js` 的侧边悬浮目录。正文 `[toc]` 是另一个可选功能，不能作为本需求验收。当时改为默认展开的右侧纵向面板，带「目录」标题、收起/展开箭头、层级缩进及蓝色当前项标记。宽屏独立留出240px，编辑器容器≤900px时叠放于右侧，可收起成32px入口；正文滚动时面板位置保持。两种主题、键盘/焦点及高对比边框沿宿主样式。

复用现有 `deriveMarkdown`、预览快照/偏移和 `jump`，不会插入目录标记或正文事务。四种模式和标准/兼容输入均可点击定位，滚动正文或移动光标更新当前项；组合输入、旧快照、弹窗与关闭保护不变。兼容输入的程序定位可能将目标置于视口中间，当前项优先跟随这次选区；用户实际滚轮/指针/键盘意图后恢复滚动定位，避免程序滚动把当前项改回前一节。当前项超出目录列表可见范围时只滚动目录内部。

UI目录和既有 `markdown_toc_query_v1` 共用标题派生，可查询无 `[toc]` 草稿；原工具和v1描述符不变。开关/定位仍属于本地窗口操作，`note.outline` 不登记外部调用完成，沿原矩阵例外（替代为目录按钮/链接；验收人用户；复查条件为独立窗口导航授权与契约）。没有为了截图需求增设正文写入或导航授权。

新增入口 `MarkdownOutline.tsx` / `useMarkdownOutline.ts` / `markdownOutline.css`；浏览器 `node scripts/check-cherry-workbench.mjs --outline-only`。`--outline-negative-control` 把真实面板压成60px，实际几何检查已拒绝（退出1）。单位/交互检查覆盖无标记默认展开、两输入选区高亮、折叠不改原文/选区/实例、过期定位、编辑更新及撤销；真实Edge覆盖两输入×四模式、真实源码/预览滚动、面板固定、蓝色当前项实际颜色/竖线/字重、键盘焦点、深浅主题、窄屏和AI查询一致。

最终工程九项通过：前端 **1178/1178**（102文件）、集成 **129/129**、typecheck/lint/生产构建/两个Worker及设计/能力检查通过。证据 `docs/audit/checks-20261112-185706-648aecf2/`，生成能力矩阵额外复核通过，覆盖数仍418/117/37，不因侧边UI重复增加外部工具。纯renderer变更未重复原生测试，不冒称本轮Rust结果。

完整真实Edge工作台 **347项/错误0**：`docs/audit/cherry-workbench-1794480974483/`（`sidebar-outline-full-browser.log`）。追加实际蓝色标记断言后，最终目录专项 **34项/错误0**：`docs/audit/cherry-workbench-1794481171447/`（`sidebar-outline-final-browser.log`）。已检查宽屏浅色、深色及窄屏截图；首轮截图在主题颜色过渡中拍摄，最终截图等待200ms既有过渡稳定后生成。原失败与负例证据均保留在忽略目录。

中间证据：`sidebar-outline-browser.log` 首轮在兼容即时编辑定位后高亮被程序滚动覆盖；修正选区/用户滚动意图区分后 `sidebar-outline-browser-v2.log` 33项通过。原始证据保留，不将合成IME事件称为真人IME验收。本次纯renderer目录适配，未改原生代码；未安装发布。

## 正文内可选目录（上一轮交付）

2026-11-12。使用工具栏「插入 → 自动目录」，或在独立段落输入 `[toc]`；兼容 `[TOC]`、`[[toc]]`、`【【toc】】`。分栏与阅读预览按当前草稿中的 ATX/Setext 标题生成分层链接，编辑标题后自动更新；源码/即时编辑保留标记，既有「目录」侧栏继续可用。没有标题时明确显示空目录。每个标记都可生成目录，层级跳跃按最近的实际父标题嵌套。

插入发生于当前行之前，不替换选中文字；只改局部原文，共用 Cherry/CodeMirror 单次事务与撤销。保留 BOM/FEFF、CRLF、尾空格和未知语法。链接用当前快照标题的原始偏移生成锚点，同名标题分别定位；跳转不修改正文，不切换活动文档。组合输入、过期预览、关闭与原生弹窗期间不移动选区。阅读定位将焦点移到标题，普通编辑定位回正文；目录块参加现有滚动映射。

代码围栏、缩进代码、行内代码、转义、Front Matter、未知 directive 以及普通段落里的字面标记不生成目录。目录标签来自已解析标题的纯文本，禁止执行标题内 HTML 或链接。安全 HAST、预览、HTML/EPUB 与栅格导出共用目录；HTML 导出保留锚点。DOCX/其他基于 Markdown AST 的纯文本格式仍可能保留标记，不宣称生成 Word 原生目录域。

## 复用与边界

复用当前固定 Cherry 0.11.11（Apache-2.0）的目录标记约定，来源：`Tencent/cherry-markdown`，提交 `a1ac3ee9026f0ede92b8abc0897f68b1bd787a8c`，`packages/cherry-markdown/src/core/hooks/Toc.js`。沿项目现有 unified/remark、`deriveMarkdown` 和安全 HAST 生成目录，避免另引 Cherry HTML 解析/整篇 stringify 或第二套编辑正文。没有新增运行时依赖；上游默认只显示第一个目录，本宿主明确支持多个。该适配不代表 Cherry 完整 TOC 配置或自动编号均已接入。

## AI/MCP

- `markdown_toc_v1`：独立 v1 输入/输出，UI 与工具共用 `formatMarkdown` / `planMarkdownToc`，沿 `notes_patch` 的 edit、会话/version/revision、operationId、原回执及撤销；不保存。选区边界、代码和多选不符合要求时返回结构化失败。
- `markdown_toc_query_v1`：需 draft_read，只读当前活动固定草稿，最多 262144 UTF-16，每页 64 项，用 sourceOffset 分页。返回目录/标题的范围、快照 ID、层级、标签及标题锚点。修改、移动或删除标记用其范围加 `notes_patch`；任务控制沿 `operations_get/cancel/retry`。
- 原 v1 枚举、描述符与 `scope_get.actions` 不变。没有将本地定位包装成已完成的外部导航；`note.outline` 继续 missing，例外、替代入口和复查条件见能力矩阵。新工具仅部分接入，真实桌面跨进程/模型会话待验。

## 验证

入口：`src/editor/cherry/markdownToc.test.tsx`、`src/application/markdownTocTool.test.ts`（新描述符冻结）、`scripts/check-markdown-worker.mjs`（生产 Worker 中实际目录/锚点）、`node scripts/check-cherry-workbench.mjs --toc-only`。负例附加 `--toc-negative-control`，移除真正的目录渲染后必须失败。完整工作台会自动跑目录专项。

最终工程九项通过，前端 **1175/1175**、集成 **129/129**；原生 **107/107**。目录补充 IME/过期/Setext 后 **12/12**，新工具描述符冻结通过；旧v1黄金测试不变。生产 Markdown Worker 真实目录/重复标题锚点验证通过，导图 Worker 通过。最终工程证据：`docs/audit/checks-20261112-183107-feaab235/`；原生：`docs/audit/auto-toc-native.log`。

真实 Edge 目录最终 **32项/控制台错误0**，完整工作台 **314项/错误0**。最终目录专项截图 `docs/audit/cherry-workbench-1794479662791/`，完整工作台 `docs/audit/cherry-workbench-1794479420150/`；目录专项包含阅读跳转后标题焦点检查，结果见 `auto-toc-final-browser-v2.log`。完整工作台在追加该一项焦点断言前通过，焦点断言已在最终目录专项通过。禁用渲染负例退出1，确认目录检查能够拒绝真正的功能破坏。浏览器仅内存合成数据，进程清理前核对独立 profile、PID/EXE/创建时间。

中间问题如实保留：bundled Playwright 缺 playwright-core，改用忽略目录下独立固定版本 Playwright 1.59.1；初次浏览器检查发现插入位置在标题之后，已改为当前行之前；重跑时撤销后预览尚未更新，导航按约束拒绝，脚本改为等待当前预览后再验证键盘跳转。日志分别为 `auto-toc-browser.log`、`auto-toc-browser-final.log`、`auto-toc-browser-verified.log`。禁用渲染负例在 `auto-toc-negative.log` 被拒绝。

最终焦点复验也发现兼容通道重插目录后旧预览暂时仍可见，导航按约束拒绝；脚本同样等待当前版本预览后再跳转，首轮失败保留在 `auto-toc-final-browser.log`，修正等待后的结果见 `auto-toc-final-browser-v2.log`。

真实桌面 WebView2/跨进程 SDK、真人 IME/读屏未在本轮验证；合成 composition 事件不能代替真人候选窗。未安装、发布或解除既有发布阻断。
