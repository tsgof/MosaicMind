# Markdown 左侧快速导航

2026-11-16。仅 Markdown；旧 TipTap 不显示入口、不转换。目录已合并到左侧快速导航，右侧目录移除。按用户要求分阶段提交并构建本地 EXE，未发布或操作用户真实数据库。

## 行为与边界

- 编辑区内部预留36px窄栏：目录/书签贴正文顶部，短线靠左且固定左端只向右延长，侧栏滑条2px；全文段落连续滚动，取消分页。默认线长12px，悬停中心26px，邻近三项22/18/15px；线宽按全文数量限定1.25–2.75px，行高10–22px，展开32px、触屏36px。当前位置跟随正文滚动或选区，仅在超出侧栏可见范围时滚入；手动滚动侧栏不移动正文。无标题也可导航，分栏跟随最近操作侧。紧凑状态的消息保留读屏播报，错误进入正文通知；未决操作展开后提供原操作重试。
- 悬停或聚焦只展开一个摘要卡片，复用已有 Markdown AST 派生的纯文本（最多 320 码点），不请求 AI、不改正文或选区。卡片使用已有 Floating UI 进行窗口边界约束，移入卡片保持展开，离开后 200ms 关闭。键盘右方向键进入操作按钮，Esc 关闭；窄窗由单入口展开列表。支持主题、可见焦点和减少动态效果。
- 明确定位才滚动并闪示目标；源码沿原编辑器选区/滚动入口，阅读或分栏预览侧保留源码选区。CM 使用行装饰，textarea 复用原生镜像坐标只照亮目标文字行，保留原背景。不重建编辑器、不切文档/模式、不写正文或清除撤销历史。组合输入、模态窗口及过期快照拒绝定位。
- 外观设置中的“左侧快速导航”沿原设置仓储持久化。隐藏界面后，共享领域入口仍可用于已授权查询/定位。
- 书签支持创建、取消、查看、定位、改名、删除及显式“绑定当前段落”。书签元数据独立保存，具有稳定 UUID 和 CAS 版本；添加/取消立即同步卡片、导航和 MCP。每文档最多 256 个有效书签，单目标原文最多 8192 UTF-16 单元。
- 位置绑定 noteId/sessionId/localVersion/revision/sourceHash；原文片段及前后文用于再次校验。相同快照也核对原片段；不同快照禁止直接使用旧偏移。CRLF 原文偏移与 CodeMirror LF 通过现有行/列映射转换，保留 UTF-16/代理对边界。目标删除、文本改变或匹配不唯一时显示失效，须用户重新绑定；不能可靠证明位置时宁可拒绝定位。
- 原文唯一权威仍为 `content.source`。摘要只在解析阶段为标题/段落派生，卡片按需创建；不整篇 stringify、不重复解析全文。

## 导航栏背景（2026-11-17）

2026-11-17 最新方案：收起细条栏改高通透玻璃，展开页保留实色，详见[页面与玻璃验证](navigation-pages.md)。取代此前整栏不透图要求；正文背景坐标、大小与材质不变，不新增设置或领域动作。

旧实色方案42项证据保留于`docs/audit/adaptive-glass-browser-1794919682165/`；不作为新玻璃验收。当前同名入口改验收收起透图、展开遮图及真实模糊，负例恢复实色或移除模糊须失败，详见上述页面验证。

## 存储、备份与接口

追加迁移 **0022**，原生 `BEGIN IMMEDIATE` 内完成作用域/已保存 revision/书签版本检查、元数据写入及原回执持久化。回收站保留元数据，恢复后重新校验；真正删除文档时 FK 级联删除书签。原操作回执永久保留，不自动清理不确定请求；每文档最多 1024 个书签记录（含墓碑），每窗口最多 256 个待核对操作记录，核验持久回执后释放相应内存记录。未知结果以原 ID/原参数重试，不能换 ID 重放；连续 260 次已提交修改后仍可读取首次原回执。

备份升级为 **v5 / MMBK0005**：包含书签元数据（可能含草稿定位片段、上下文和快照哈希），不包含完整未提交草稿会话。预检和恢复显示书签数量；恢复为副本时重映射书签及所属文档 ID，保留原片段再核验，资源 URL 改写无法核验时失效。v1–v4 仍可读，界面明确提示旧包没有书签；原环境操作回执不随包恢复。

UI、内部消费者和外部 MCP 共用 `navigationHandler` / `createNavigationTool`。独立 `markdown_navigation_v1` 描述符与版本信封提供 query/locate/create/update/delete，不扩充冻结旧 v1 Action 枚举。查询需要当前文档范围 read + draft_read，定位及元数据修改另需 edit；异步边界复核授权、活动会话和原生文档归属。返回明确的权限、冲突、容量、取消、失效与未知结果以及可核验原回执。只操作当前活动文档；不自动打开其他文档或覆盖草稿。

覆盖矩阵新增 6 项：query（含书签查询）、locate、create/update/delete 五行部分接入；visibility 显示设置仍登记 UI 入口及待接入原因、验收人和复查条件。SDK 通过不代表真实模型会话通过，严格完成计数保持 0。

复用已有 `@floating-ui/react` **0.26.28 / MIT**（floating-ui/floating-ui）、CodeMirror 和本项目派生/滚动映射，无新增生产依赖。验收用 Playwright **1.65.1 / Apache-2.0**（microsoft/playwright），仅安装到忽略的审计目录。

## 验证入口与证据

```powershell
npm run typecheck
npm run lint
npm test -- --maxWorkers=2
npm run build
cargo test --lib --manifest-path src-tauri/Cargo.toml
python scripts/mcp-capabilities.py --check
$env:MOSAICMIND_BROWSER_NODE_MODULES=(Resolve-Path docs/audit/navigation-browser-runtime/node_modules).Path
node scripts/check-quick-navigation.mjs
node scripts/check-quick-navigation.mjs --locate-negative-control
node scripts/check-quick-navigation.mjs --validation-negative-control
node scripts/check-cherry-workbench.mjs --outline-only
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/run-quick-navigation-desktop.ps1
```

两个负例命令必须非零退出，分别破坏真实定位和锚点校验。桌面脚本要求先构建前端；为每轮生成独立 appId、EXE 副本及全新合成存储，操作及正常关闭前核验 PID/EXE/StartTime/appId/数据库路径，绝不使用默认应用或真实库。

本轮结果和最终证据目录在下方登记；原始截图、日志、合成夹具均只在忽略的 `docs/audit/`。

- 浏览器：末两轮各 79 项通过，`quick-navigation-1794819097834/results.json`、`quick-navigation-1794819190821/results.json`。四模式 × 两输入、原始 CRLF/代理对、130 段长文分组、无标题和重复段落、真实源码/预览滚动定位、卡片移入、正文插入后书签跟踪、删除重复目标不误认剩余段落、同步图标、模式切换保留实例/撤销、窄窗键盘/卡片边界、深浅主题、外观开关与右侧目录。三个兼容输入模式另以实际截图像素验证目标行变化、相邻行不变；取样前移出摘要卡片，避免采到卡片遮盖区域。截图见同目录 `standard-分栏.png`、`compatible-源码.png`、`narrow-keyboard.png`；桌面截图见下方目录。
- 桌面：最终构建 `quick-navigation-desktop-20261116165308`，创建 7 项、重启 9 项、真实 SDK 16 项通过。含原生事务/持久原回执、设置恢复、原文精确恢复、跨新会话定位、SDK 拒绝未授权读取、同参数幂等/异参拒绝、CAS 冲突、定位和 UI 同步。进程均已正常关闭。早期 `quick-navigation-desktop-20261116163819` 的即时回执计数断言失败；独立复查见两条请求/回执与元数据一致，最终驱动显式等待持久结果再核验，未确定归因，失败及复查日志保留。
- 工程：typecheck、lint、build 通过；前端 129 文件 / 1229 项通过（`quick-navigation-tests-confirmed.log`），原生 111 项通过（`quick-navigation-native-final.log`）。并发构建时曾出现一项既有 MCP 5 秒超时，独立及全量复跑通过，未扩大阈值；原始失败日志保留。备份工具末次描述变更后另跑 16 项通过。
- 负例：禁用真实定位后，在真实选区/滚动断言失败（`quick-navigation-locate-negative-final.log`）；破坏锚点解析后，取消书签按钮未同步，验收失败（`quick-navigation-validation-negative-final.log`）。未将“样式仍正确”视为通过。右侧目录独立专项 35 项通过，`cherry-workbench-1794817005524`；其布局负例也按预期拒绝（`quick-navigation-outline-negative.log`）。
- 驱动时序：早期快速连续切换滚动区时曾出现滚轮命中源码但实际未滚动、标记等待超时（如 `quick-navigation-1794817784319/failure.json`，wheel 未被 preventDefault）。脚本现以 600ms 分隔独立滚轮手势，并同时等待真实滚动位置和标记变化，末两轮通过；没有接管生产滚轮或放宽断言，早期失败证据保留，浏览器内部原因未作确定归因。
- 位置与领域单测覆盖原文纯文本、CRLF/代理对、失效和重复匹配、过期会话、权限撤销、取消、原操作重试及响应丢失后读取原回执。原生测试覆盖事务回滚、重开库、回收站、级联删除、保留原回执、v5 实际归档回读/恢复及旧版兼容。

真实微软/百度 IME、读屏、物理 DPI、多显示器及真实模型会话尚未验收；浏览器 composition 事件只验证保护条件，不能替代真人输入。桌面使用 WebView2 合成库，不代表干净安装或升级验收。原发布阻断保持。

## 悬停与紧凑布局调整（2026-11-16）

鼠标移入或键盘聚焦时短线加深并从 16px 拉长到 24px、行底色反馈；使用 transform，不改变行高或挤动相邻项。移到另一项更新摘要并恢复前项，移入卡片保持对应项反馈，离开后延迟收起。正文当前位置以圆点区分；统一默认线长和缩小行间距，摘要内边距从 16px 收为 12px。沿已有查询/定位/书签 handler，不新增领域动作或依赖。

类型检查、lint、生产构建通过；导航/handler/目录 3 文件 23 项测试通过。真实 Edge 浏览器 92 项通过，含四模式/双输入原回归及新增深浅主题悬停、卡片连续移动、真实选区/滚动不变、键盘焦点与减少动态效果。证据：`docs/audit/quick-navigation-1794820723829/`，截图 `feedback-light-hover.png`、`feedback-dark-card.png`。`--feedback-negative-control` 禁用短线反馈后，在可见加深断言失败；原始日志 `quick-navigation-feedback-negative.log`。减少动态效果按项目全局规则允许至多 0.01ms 过渡；驱动等待真实关闭和过渡完成，避免定时取样竞态。本次未重跑桌面 EXE/真人 IME，触屏尺寸仅 CSS 分支，尚未用实体触屏验收。

随后按反馈进一步收紧为 14px 行高，并增加悬停拉长。lint、含类型检查的生产构建通过，浏览器完整复跑 **94 项通过**，证据 `docs/audit/quick-navigation-1794821273155/`；`--stretch-negative-control` 禁用拉长后在实际宽度变化断言失败，日志 `quick-navigation-dense-negative.log`。首轮 `quick-navigation-1794821189546` 的既有源码滚轮等待超时，保留失败记录；未改生产滚动逻辑或放宽断言，完整复跑通过。

滚动条调整：复用固定 Cherry Markdown 0.11.11 / Apache-2.0 的 `base.scss` 设计（上游 commit `a1ac3ee9026f0ede92b8abc0897f68b1bd787a8c`），统一源码/兼容输入/预览/目录/导航为 7px 透明轨道、圆角滑块，去掉箭头，适配深色与强制色彩。保留原生滚动，不新增依赖或领域动作。浏览器 **97 项通过**，含实际 7px gutter、无箭头及真实鼠标拖动滑块后正文滚动；截图 `docs/audit/quick-navigation-1794822107058/cherry-scrollbar-drag.png`。`--scrollbar-negative-control` 强制 18px 后被实际宽度断言拒绝。lint 通过；首轮新增拖动检查后键盘断言沿用了鼠标输入模态，驱动改为先发送真实 Tab 再聚焦，生产焦点逻辑未变。实体触屏、真人 IME 和安装后人工验收仍未验证。

本次 Windows Release 主程序和 NSIS 安装包构建成功，含类型检查和前端生产构建；日志 `docs/audit/cherry-scrollbar-exe-20261116174209.log`，产物哈希 `cherry-scrollbar-exe-artifacts.json`。未安装或启动默认应用。

## 目录合并与邻近反馈（2026-11-16）

当前目录从右侧移入左侧导航，默认收起；左侧目录按钮展开复用的 `MarkdownOutline` 标题列表，收起返回短线。无标题有明确提示；关闭左侧快速导航后可从「外观 → 展开文档目录」临时打开。标题与段落共用一个滚动/选区观察器，目录点击经已有 `navigationHandler` 定位，阅读保留源码选区，分栏跟随操作侧；UI/AI/MCP 查询与权限/快照契约不变，不新增工具或依赖。短线悬停中心倍率 1.5，向两侧各三项递减为 1.32/1.16/1.06，并向主题 accent 渐变；按全文导航项数取对数调整粗细，限制 1.25–2.75px，不按当前分页长度忽粗忽细。

最终：类型检查、lint、生产构建、Release 主程序和 NSIS 通过；3 文件 23 项单测通过（`merged-navigation-tests-verified.log`），导航浏览器 **103 项**（`quick-navigation-1794823832108`）、合并目录 **33 项**（`cherry-workbench-1794823911427`）通过。验证实际相邻线宽/颜色递减、稀疏/密集文档粗细边界、四模式/两输入、真实源码/预览定位、当前章节跟随、窄窗、书签、撤销、关闭短线后的目录入口及 AI 标题查询一致。截图 `feedback-dark-card.png`、`outline-left-light.png`；浅色悬停首图出现截图分块异常，未用作交付图，深色卡片和目录截图已人工查看。邻近拉长、目录宽度和真实定位三个负例分别在真实几何/选区断言失败（`merged-neighbor-negative.log`、`merged-outline-negative.log`、`merged-locate-negative.log`）。构建日志 `merged-navigation-exe-20261116181230.log`，哈希 `merged-navigation-exe-artifacts.json`。

过程修正：嵌入左侧的通用按钮样式曾覆盖目录当前标记边框，已提高对应组件选择器精度，并通过像素负例确认。多轮源码滚轮检查在切换输入通道后超时，轨迹显示正文命中 wheel 未被 preventDefault，却未产生相应滚动；原因未确定。最终驱动明确点击输入并在滚动容器内侧开始独立手势，真实滚动及标记断言通过，未改生产滚轮或将样式值当滚动结果。失败日志（`merged-navigation-browser*.log`）保留，该序列下直接在文字中央开始手势的边界不宣称已解决。未重新执行桌面重启/真人 IME/读屏或实体触屏，沿前期验证及待验边界。

右侧检视器按用户允许的「给替代建议」处理，本轮保留功能：建议去掉常驻栏，改成按需「文档详情」弹层；保存状态放底栏，历史/附件从已有菜单进入，实体关系/证据来源随选中对象展示。当前还承载草稿恢复、删除/复制及来源跳转，未直接删除这些入口，替代交互尚未实现。

## 间距与拉长幅度调整（2026-11-16）

当前短线统一静止长度 12px，悬停中心 26px，距离 1/2/3 项分别为 22/18/15px，之后回到 12px；颜色仍渐变。紧凑栏中心间距随全文条目数按对数从 22px 收至 10px，翻页不改变密度，悬停不挪动点击目标；展开列表保留 32px，触屏保留 36px。粗细仍限制 1.25–2.75px。仅使用现有 React/CSS，不新增依赖或领域接口。

浏览器 107 项通过（`docs/audit/quick-navigation-1794826889347/results.json`），包含真实密集/稀疏行距、单段上限、两倍以上拉长及栏内不溢出、四模式/双输入、定位/书签/撤销回归；深色卡片和稀疏截图已查看。固定 14px 间距、禁用拉长两个负例均被真实几何断言拒绝（`adaptive-spacing-negative.log`、`adaptive-amplitude-negative.log`）。初跑旧滚动条断言失败：密集行缩短后列表已无需滚动，实际 gutter 为 0；改为有溢出时校验 7px、无溢出时校验 0，正文实际滚动条拖动验证仍保留。typecheck、lint 和相关 23 项单测通过。本轮未重测真实 IME、实体触屏、桌面重启与读屏。

Release 主程序与 NSIS 安装包构建通过（原生命令退出码 0），前端生产构建通过；日志 `docs/audit/adaptive-navigation-exe-verified.log`，退出码及哈希分别为 `adaptive-navigation-build-result.json`、`adaptive-navigation-exe-artifacts.json`。未安装或启动默认应用。首轮 PowerShell 将原生 stderr 信息包装为 NativeCommandError，保留日志，后以 Node 直接捕获命令退出码复核成功。

## 目录顶部收紧（2026-11-17）

展开目录时隐藏快速导航、目录入口及书签按钮，移除栏内顶部留白，使目录标题贴齐正文容器顶部；目录内的收起按钮恢复原导航。复用已有目录状态与定位接口，不新增领域动作。

`node scripts/check-adaptive-glass.mjs --navigation-background-only` 共 54 项通过（含既有背景检查及新增目录布局 12 项），覆盖四种编辑模式、两种输入、深浅主题和窄窗；布局负例恢复旧间距后按预期失败。证据 `docs/audit/adaptive-glass-browser-1794920046246/`，截图 `outline-layout-1440-standard-分栏.png`。lint、相关 3 文件 29 项单测及前端类型/生产构建通过；Windows Release 主程序与 NSIS 构建成功，交付 `output/MosaicMind-0.1.1-outline-fixed.exe` 和 `output/MosaicMind-0.1.1-outline-setup.exe`。本轮未重新执行原生运行或安装验收。

## 连续滚动与图标布局（2026-11-17）

取消48项分页，原生列表连续滚动。根据用户再次纠正，紧凑栏48→36px并贴文档左缘，细条左端距栏左4px并固定，仅向右伸长；目录/书签移到正文区域顶部4px，顶部按钮28px高，展开时横排。侧栏及目录原生滑条7→2px，正文保留7px。状态保留读屏播报，错误进入正文通知，unknown展开重试；复用现有handler，无新依赖/契约。

回归入口：`node scripts/check-quick-navigation.mjs --rail-layout-only` 及不带参数的完整导航；保留四模式、双输入及[书签验证](navigation-pages.md)。必须真实滑到超高列表末段，不能分页或带动正文。分别附加 `--rail-scroll-negative-control`（禁用列表滚动）与 `--direction-negative-control`（恢复双向伸长），必须命中各自断言。

验证：完整导航109项（`docs/audit/quick-navigation-1794922719487/`），布局/滚动26项（`quick-navigation-1794922920616/`），背景/目录54项（`adaptive-glass-browser-1794922836527/`）通过；覆盖固定左端、36px栏宽/左偏移、图标顶部位置、2px滑条真实拖动、末段到达与真实定位、正文不动。相关3文件29项单测、lint、类型/生产构建、Release和NSIS通过。`--direction-negative-control`恢复双向伸长后被真实左端坐标检查拒绝。已查看`feedback-light-hover.png`。早期居中/48px实现已被本节取代；背景对照等待悬停动画结束后保持原零像素差异门槛。

交付`output/MosaicMind-0.1.1-compact-navigation.exe`及同名`-setup.exe`；日志与SHA256在`docs/audit/compact-navigation-build-*/`。本轮未重测桌面运行、真人IME、物理DPI或超大导航列表性能。

书签页修正：点击书签直接进入独立列表，隐藏目录及细条工具；与目录共用标题栏及退出图标。验证和构建见[导航页面验收](navigation-pages.md)。
