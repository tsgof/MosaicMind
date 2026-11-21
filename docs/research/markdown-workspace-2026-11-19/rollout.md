# 7 · 迁移、放行和回退

**本轮停止在研究边界。** 没有动产品 UI、建生产 feature flag、改数据库/权限/冻结信封或转换任何用户笔记。研究页刷新即重置。不开系统选图、不上传、不使用现用桌面应用。先做下面的小实验，不把认可方向当成立项全部通过。

| 阶段 / 验收人 | 做什么 | 进入／退出条件与失败时处理 |
|---|---|---|
| ① 研究负责人＋写作用户 | 在隔离 B/C 中做首次发现测试。各请至少 5 位未用过本原型的人（分别覆盖鼠标、纯键盘），不同组先做 B 或 C；只给任务，不说菜单名。然后再做熟练回合，换同构笔记；新手和重复使用分开报。经同意才录像，只记合成任务 | 预先定门槛：每组至少 4/5 首次无提示找到 H2 和图片；记录第一个点、错误目标、放弃、回退、完成时间及用户如何描述作用范围。B 不达而 C 达→改试 C；两者都不达→重做入口词和空间，不叠两套。零容忍错误写入、半次撤销和丢候选，不因达 4/5 豁免 |
| ② 编辑器＋交互负责人 | 先单独交付“返回写作起点”和新/旧对象异名的窄切片；按工作树逐个盘点原叶子。薄呈现层注入原控制器/typed handler，不 fork Cherry。`presentation=classic/catalog` 只决定本窗挂哪个呈现层；不以 `key` 换 editor、session 或 preview 所持草稿 | type/lint/宿主构建、两种输入、四种显示、跨/逆向范围、CRLF/BOM/Unicode、过期快照、130k+文本、代码/HTML/复杂表格回退；对照一次编辑一次 undo、正文逐字节相等、滚动/选区/不可变保存快照。任何源差异先禁新入口，不用 AST 重写“修复” |
| ③ 领域/安全负责人 | 逐项接动作册和全局命令别名到原授权边界；对象枚举复用 T/I/N 的有界查询。**新语义**“指定 URL 新建链接”如被批准，共用窄 typed planner：稳定文档/会话/版本＋有向 UTF-16 范围、expected 原片段、校验过的 HTTP(S)；返回预期局部 patch/版本或结构错误。AI/MCP 用独立版本描述符、read/draft_read/edit 明示授权、固定 operationId/原回执和原任务控制。不改变 F.link 模板语义 | 新工具先过成功/无授权/撤权/范围越界/取消/重复 ID/冲突/恢复、读写 UI 一致和 v1 正反黄金。不得用 DOM/私有 store 仿工具；未接入标 partial/missing。菜单焦点、查找起点、复用席为本机交互：UI 负责人在矩阵列替代授权查询/写法；若将来要远端导航或有多会话需求，重新审查，不用 edit 授外部 UI 控制 |
| ④ QA＋辅助技术、桌面负责人 | 先做单个 opt-in 隔离桌面构建和新 appId、合成库；验标准/兼容真实微软拼音、百度候选、候选窗遮挡，读屏 NVDA/系统高对比，纯键盘 Tab 焦点、触屏、125/150% 物理 DPI、宽/窄/双侧栏、暗色。表格暂存、受管图片替换/裁剪、原生文件/附件/导出仍要明确选择确认 | [验收索引](../../verification/README.md)：选择浮条、四模式/对象、双输入、表格、图片/资源、工作台专注/命令、保存/恢复、桌面专项各跑相应正负例；真实桌面前校验 PID/EXE/StartTime/appId/合成存储路径。不能在现用安装制造失败。测大文档 100k/1MiB 冷热、输入 p95、缩放后 anchor，按基线预算验。不能拿本轮浏览器结果顶替 |
| ⑤ 产品验收人 | 只有对象浏览/低频动作/历史/帮助均有稳定路径、上面门槛全绿，才默认 B。过渡是一轮受控内部试用，每个窗口任一时刻只挂一种入口，不同时暴露两套；别名留在同一命令表 | 完成两轮独立回归后、无红线且新手达标，移除 classic 呈现和试用开关；未达标到期恢复 classic，不延期双轨。README/STATUS/能力表仅在实现和专项验收后更新 |

### 回退不回滚正文

旧入口可在同一编辑器会话重新挂载；先等 compositionend，由用户处理未应用表格、资源、保存冲突；不关闭文档、不重播未决操作。取消未确认表单只撤临时 UI，已确认写入继续通过原 undo。后台保存仍用原固定快照、operationId/request/expectedRevision 和原回执；unknown/conflict/recoveryHold 保留草稿，不能以新 revision 覆盖。阅读偏好、正文宽度、缩进、Tab 模式、快捷键、旧 TipTap 均沿用；无需数据库迁移或迁回。外部工具与已受理任务的生命周期独立于入口回退。若本机呈现无法确认会话身份，保持原界面、告知用户，不刷新应用了事。

### 复跑与证据

在仓库根目录（已有项目依赖、仓库桌面浏览器验收所用 Playwright 与 Edge），执行：

```powershell
node docs/research/markdown-workspace-2026-11-19/lab/server.mjs
# 另一终端：独立运行比对；或 LAB_PORT 指向同一个已启动的研究服务
node docs/research/markdown-workspace-2026-11-19/lab/check.mjs
node node_modules/typescript/bin/tsc -p docs/research/markdown-workspace-2026-11-19/lab/tsconfig.json
```

服务仅绑定 loopback；不改生产 Vite 配置。默认 Playwright 查项目约定的 `docs/audit/browser-runtime/node_modules`，或设 `MOSAICMIND_BROWSER_NODE_MODULES`；`LAB_VARIANTS`、`LAB_CASES` 可选子集。每次自动化写独立时间戳目录，完整轮生成 `results.json`、全尺寸截图及 gallery.html。基线 T5、非零滚动 `roundtrip` 的**特定断言差异**仍在原始结果显示 FAIL，脚本接受这两个已知比较结果，其他失败返回非零。测试记录和生成 fixture 一律在忽略的 audit，不含真实库或源码测试副本。

本轮宿主补跑 `MarkdownInteractions.focus-and-modes`、`MarkdownInteractions.native-input`、`markdownCommands`、`v1ContractGolden`：[4 文件 68 个测试](../../audit/markdown-workspace-lab/reviewed/host-regression.log)，仅说明这些回归用例。未跑发布构建/原生事务/安装/升级、真实模型、真实系统 IME/读屏/物理 DPI 或原生资源确认：无生产变更，研究服务既无 Tauri 也无发布验收环境。**不要把“部分接入”改成完成。**
