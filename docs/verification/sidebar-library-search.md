# 左侧文档库：搜索结果与目录路径

2026-11-24。按[现行 v2 方案](../research/sidebar-library-v2/README.md)改善既有侧栏的搜索结果，并接上定位与目录内新建。默认浏览布局、编辑会话、收藏／回收站和原新建入口不变。

- 复用 SQLite 已保存标题／正文的字面子串查询、项目过滤和复合游标。标题命中优先；开头 100 字确实包含查询词才展示该片段，正文深处仅提示「正文匹配」。空关键词没有命中元数据；范围尚未解析时不提交非空搜索。
- 同名结果按真实文件夹归属显示祖先路径。路径无法核实时明确标记，不猜作未分类。键盘可读取完整结果说明，打开仍按稳定文档 ID 走现有草稿保存保护。搜索不导航。
- UI 和现有 `notes_list` 共用仓储查询。冻结的 v1 只返回原有 ID、标题、revision 和游标，不暴露新片段。外部替代：`notes_list` 查匹配项，`notes_open` 经导航授权打开；路径和命中说明从本机侧栏查看。侧栏与 MCP 维护者在有独立版本、最小读取授权及权限／撤销验收后复查对等输出。

## 定位后在目录内新建

- 搜索结果的定位图标按当前项目和文档 ID 重查归属，离开搜索，聚焦临时目录视图中的目标；不写全局文件夹筛选、不打开正文。临时目录复用现有游标，独立呈现目标并按 ID 去重。结果迟到时不得覆盖新的范围、搜索或视图；分支失败只重试该页。
- 「在此新建」固定项目、目录与名称，确认前重查文档归属；目标变化时保留输入并拒绝提交。提交使用原创建事务及收据；响应不确定时，当前窗口允许关闭弹窗后重开，以原操作 ID 和原请求重试。确认成功后可重新定位新文档，不自动替换当前编辑器。此未决表单未提供跨重启恢复。
- 追加验收：`node scripts/check-ui-workbench.mjs --library-search`（跨页去重、确认前移位、丢回执原请求重试、编辑会话不切换）；`powershell -NoProfile -ExecutionPolicy Bypass -File scripts/run-glass-desktop.ps1 -LibraryLocation`（独立身份的 Release WebView2 与实际 SQLite 目录归属）。

## 验收入口

- `scripts/run-checks.ps1`；SQL 证据用例在 `src/repositories/sqliteNoteRepository.organization.integration.test.ts`，未解析范围和迟到结果在 `src/state/workspace.organization.test.ts`。
- `node scripts/check-ui-workbench.mjs --library-search`，使用合成记录验同名结果、深处命中、键盘、未主动切换和项目隔离。附加 `--library-search-negative-control` 隐藏结果说明，必须在可见性断言失败。原型复验和标签／工作台／隔离 Release 回归另计。

## 本轮结果

- 工程九项退出 0：前端 186 文件／1,570 项，仓储集成 138 项（包含于总数）。日志：`docs/audit/checks-20261124-213507-9493332a/`。
- Edge 侧栏 6 项、文档标签 13 项通过，控制台错误 0。浅／深截图：`docs/audit/ui-workbench-1795527792281/`；负例命中路径可见性断言，旧版对照不计为产品通过。v2 离线样稿复验通过。
- 通用工作台与单跑预设脚本均在定位「文字颜色」按钮时超时，未通过。隔离 Release 构建及初始 20 项通过，后续在 `MCP preset updates mounted renderer and enables restore` 断言失败并中止，未验后续重启；核对身份后正常关闭合成实例。桌面日志：`docs/audit/adaptive-glass-desktop-20261124213831/`。初始桌面检查不等于搜索专项已在 WebView2 验收。

## 定位与创建验收结果

- 工程九项全部通过。前端 186 文件、1,571 项，仓储集成 139 项。全量复跑使用 `VITEST_MAX_WORKERS=3`。日志在 `docs/audit/checks-20261124-223934-736b97f8/`。
- Edge 专项 12 项、文档标签 13 项通过。隐藏路径的负例命中预期断言。最终专项截图在 `docs/audit/ui-workbench-1795531485973/`。
- 独立 Release WebView2 专项 3 项通过，控制台错误 0。真实 SQLite 核对筛选与归属，原稿编辑器节点和正文保留，合成实例正常关闭。日志与截图在 `docs/audit/adaptive-glass-desktop-20261124223615/`。

## 项目目录视图

- 「目录视图」按项目在当前窗口启用，可切回默认列表。展开后才读取该目录的文档，失败保留已读结果并重试原游标。方向键在可见行之间移动，定位按文档 ID 打开祖先目录并聚焦目标，不切换正文。收藏、回收站及原有整理入口仍可使用。
- 工程九项通过：前端 1,571 项，其中仓储集成 139 项。证据：`docs/audit/checks-20261124-232755-3908ec3b/`。
- `node scripts/check-ui-workbench.mjs --library-tree`：13 项通过，含初次读取失败、续页失败、跨页去重、键盘定位和项目隔离，控制台错误 0。截图：`docs/audit/ui-workbench-1795533885620/`。
- 隔离 Release WebView2 专项 3 项通过，确认树中定位、新建后原编辑器保持、SQLite 目录归属。证据：`docs/audit/adaptive-glass-desktop-20261124232927/`。

## 窄窗抽屉

- 1050px 及以下，顶栏的导航按钮打开同一份侧栏内容。原生模态隔离背景，Tab 和 Shift+Tab 在抽屉内循环；关闭按钮、Esc 或遮罩退出后回到导航按钮。嵌套弹窗先关闭，组合输入阶段不处理抽屉关闭快捷键。宽窗仍是非模态侧栏。
- 打开文档失败时，原稿和抽屉保留，错误在抽屉内可见；成功后关闭抽屉并聚焦选中的文档标签。不新增保存、权限或远程导航路径。
- 复现：`node scripts/check-ui-workbench.mjs --library-drawer`；附加 `--library-drawer-negative-control` 将模态降级为非模态，背景获得焦点的断言必须失败。隔离 Release 复用 `scripts/run-glass-desktop.ps1 -LibraryLocation`。
- 工程九项通过：前端 1,571 项，其中仓储集成 139 项，证据 `docs/audit/checks-20261124-235955-f17baf16/`。Edge 抽屉 14 项通过，含 600px 搜索可见、合成组字、保存失败与焦点交接；负例命中预期断言。目录树和标签回归各 13 项通过。截图：`docs/audit/ui-workbench-1795535996057/`。
- 独立 Release WebView2：抽屉和目录合计 13 项通过、控制台错误 0，合成实例正常关闭。证据：`docs/audit/adaptive-glass-desktop-20261125000122/`。

## 独立的项目文档搜索（2026-11-25）

- Ctrl+K、顶栏搜索和侧栏输入进入当前窗口的项目文档搜索。查询、清空和 Esc 保持当前主视图与活动文档。知识图谱使用原「搜索实体」，AI 审核用「搜索分析记录」维护自己的关键词。
- 搜索复用 `listDocuments` 与 SQLite 已保存正文查询、收藏交集和复合游标。文档搜索覆盖当前项目全部文件夹，文件夹筛选保留给浏览。回收站继续搜索当前项目已删除的文档。范围未解析时等待项目就绪，输入、项目切换、退出和筛选变化都会让旧范围回执失效。
- 结果单独分页。清空或 Esc 恢复原目录展开、已加载行、滚动和可用的原行焦点，找不到原行时回到搜索框。显式定位按文档 ID 展开真实路径并聚焦目标。窄窗内有关键词时第一次 Esc 清搜索，再按 Esc 关闭抽屉。搜索框组字期间暂停提交，Enter 和 Esc 交由候选输入处理。
- MCP v1 仍使用原 `notes_list` 和 `notes_open`。窗口搜索和焦点操作的替代入口、负责人及复查条件已登记在[覆盖清单](../mcp/verification.md#文档库新增动作覆盖缺口)。

复现使用 `node scripts/check-ui-workbench.mjs --library-search-state`，既有搜索、目录树、抽屉、标签及负例命令见本页及[标签专项](document-tabs.md)。隔离 Release 使用 `scripts/run-glass-desktop.ps1 -LibraryLocation` 和 `-DocumentTabs`，两个范围各启动独立 appId。

### 本轮验收记录

- 工程九项通过，前端 186 文件共 1,571 项，仓储集成 139 项。证据在 `docs/audit/checks-20261125-003041-a2414b7b/`。保存、恢复与组织定向复验 42 项通过，见 `docs/audit/independent-search-save-protection.log`。
- Edge 独立搜索 11 项、命中与定位 12 项、目录树 13 项、抽屉 14 项、文档标签 13 项通过。抽屉测试从搜索结果尝试打开文档，模拟保存失败时保留原草稿、搜索和抽屉。保存恢复后重试可打开目标并聚焦活动标签。日志使用 `docs/audit/independent-search-*.log`。独立搜索截图在 `docs/audit/ui-workbench-1795538019210/`，抽屉深色、强制色和保存失败截图在 `docs/audit/ui-workbench-1795538065950/`。
- 两个负例均命中预期失败断言。隐藏结果说明后无法读出同名路径，取消模态后背景控件可获得焦点。分别见 `independent-search-library-search-negative-control.log` 和 `independent-search-library-drawer-negative-control.log`。
- 独立 Release WebView2 的文档库 18 项、标签及写作检查 26 项通过，控制台错误均为 0。实际 SQLite 已保存正文可从知识图谱及 AI 审核发起搜索，主视图和原关键词保持。宽窗在独立导图旁展开文档库，导图继续可见。两轮均核对 PID、EXE、启动时间、appId 和合成库路径后运行，最后经原关闭协议正常退出。证据在 `docs/audit/adaptive-glass-desktop-20261125003501/` 和 `docs/audit/adaptive-glass-desktop-20261125002445/`。
- 通用工作台脚本仍在等待「文字颜色」按钮处超时，未覆盖之后的步骤或阅读预设。保留原验收口径，见 `docs/audit/independent-search-workbench-all.log`。

## 项目视图偏好

- 「目录视图」现在会按项目在本机记忆，包括独立的「未归属内容」范围。未设置或不认识的值仍显示列表；切回列表仅清除当前范围的选择。存储失败时本次窗口仍可切换，不承诺重启恢复。只记录视图模式，不记录目录展开、搜索、焦点或文档数据，不写项目备份或正文仓储。
- 复现：`node scripts/check-ui-workbench.mjs --library-view-preference`；加 `--library-view-preference-negative-control` 阻断持久化，当前窗口仍能切换，但重载必须命中失败断言。隔离 Release 复用 `scripts/run-glass-desktop.ps1 -LibraryLocation`，以同一独立 appId 正常退出、重启验证启用和撤回各一次。
- 未新增 AI/MCP 写入口；本机替代入口与复查条件见[覆盖缺口](../mcp/verification.md#文档库新增动作覆盖缺口)。
- 2026-11-25 工程九项退出 0：前端 1,571 项、仓储集成 139 项（包含于总数），见 `docs/audit/checks-20261125-145045-22c81881/`。Edge 偏好 8 项、目录树 13 项、独立搜索 11 项、命中与定位 12 项、抽屉 14 项、文档标签 13 项均通过，控制台错误 0；偏好、命中和抽屉的三个负例均命中预期断言。偏好截图在 `docs/audit/ui-workbench-1795589565593/`，各轮日志为 `docs/audit/library-preference-*.log`。离线样稿也已复验；通用工作台仍在查找「文字颜色」时超时，后续步骤未验。
- 独立 Release WebView2：文档库 18 项通过，随后两次正常退出再启动分别验证恢复目录视图、恢复默认列表。隔离身份验证、关闭记录和截图见 `docs/audit/adaptive-glass-desktop-20261125150205/`。另以独立 appId 通过文档标签及写作 26 项，见 `docs/audit/adaptive-glass-desktop-20261125150617/`。

## 首版未完成

连接本地文件夹及文件交接仍是首版独立放行项，仅接入隔离候选。真实中文 IME、读屏、物理 DPI、1,000 篇性能与用户对照须独立复核，不据此切换默认入口。

### 本地文件夹原生准备

- `src-tauri/src/library_folder_disk.rs` 目前只纳入 Windows 原生测试目标，没有注册 IPC，也没有提供界面入口。底层仅列出授权候选目录的当前层名称和类型，排除调用方给定的私有根目录以及符号链接／联接；拒绝相对路径、网络路径和非固定驱动器。复用现有 Win32 句柄路径及文件身份读取；目录遍历单独持有只读共享句柄，不修改现有导出或原文件保存逻辑。
- 重开时核对目录及祖先身份；目录移走、原址替换，或旧分支被搬入替换后的根目录，均不让旧记录读取新根。每层扫描最多 4,096 个条目，超限返回明确错误而不是不完整列表；这不是界面分页协议。验证用合成目录，不读取现用文件或真实项目。
- 2026-11-25：工程九项通过，见 `docs/audit/checks-20261125-153503-20ec7002/`。Windows 原生 `cargo test --release --manifest-path src-tauri/Cargo.toml --lib` 共 120 项通过，其中目录专项 5 项；本轮将 `TEMP` 和 `TMP` 指向独立审计目录，日志为 `docs/audit/library-folder-native-20261125153714/native.log`。没有新增可操作界面，因此未把这次原生检查计作隔离桌面交互验收。
- Windows 原生测试目标已加入系统文件夹选择器适配与私有连接记录。选择器使用既有 Windows bindings 调用 `IFileOpenDialog`，记录按项目及目录身份去重；记录含路径和祖先身份，只存应用私有目录，不注册项目表、备份或 IPC。重开复核身份，失效记录保留并可断开；断开不删除所选目录或文件。单项目最多 16 个连接，本机最多 128 个；未知记录版本不自动重置。原生自动化替换选择器返回值，不算实际对话框验收。
- 本轮连接验证：取消不落盘、同项目去重、跨项目不能断开、重开与失效、损坏记录保留及写入失败回退均通过。串行 Rust 全量 125 项通过（含目录专项 10 项），见 `docs/audit/library-folder-connections-serial-20261125155011/native.log`。并行首跑的长文件名导出和白板夹具清理两项失败，串行未复现；首跑保留于 `docs/audit/library-folder-connections-20261125154756/native.log`。工程复跑九项通过，见 `docs/audit/checks-20261125-155243-13319c09/`；首跑前端测试失败的日志保留于 `docs/audit/checks-20261125-154757-d2a0a5fa/test.log`。
- 后续接入顺序：主窗口项目校验与串行提交；绑定连接的短期条目 ID 与分支分页；接入侧栏及断开；复用单文件预检和项目副本确认。生产调用必须在原生端构建应用私有目录排除范围，不接受 renderer 提交的路径或排除列表。真实选择器、跨项目迟到结果、桌面重启和两条文件交接路径未验；AI/MCP 权限不变。

### 隔离接入候选（不开放）

- 主窗口范围、分支分页、连接与断开接到侧栏候选。命令仅接受主窗口、独立验收 appId 和进程启动开关；正常 appId 不显示入口，也不能读取连接或分支。原生会话更换使旧分支 ID 失效；文件行仅显示名称，未开放正文、原件预检或副本导入。首版放行状态不变。
- 真实系统选择器专项：`powershell -NoProfile -ExecutionPolicy Bypass -File scripts/run-glass-desktop.ps1 -LocalFolders`。`docs/audit/adaptive-glass-desktop-20261125162038/` 未识别到对话框，阻断后续交互，隔离实例正常退出；`docs/audit/adaptive-glass-desktop-20261125162515/` 的主线程试验也失败并阻挡正常退出，复核身份后仅终止该合成进程，未保留主线程实现。不能把原生记录测试或构建通过计作真实连接、重启、断开验收。
- 最终隔离候选的工程九项通过，见 `docs/audit/checks-20261125-163205-8cdcd225/`；Windows 原生串行全量 125 项通过，见 `docs/audit/library-folder-gated-20261125163205/native.log`。最终隔离开关加入后未复跑系统对话框，未宣称选择器或产品放行通过。

### 真实选择器续测

- `IFileDialog` 在本机成功完成配置，进入 `Show()` 后未观察到对话框（`docs/audit/adaptive-glass-desktop-20261125164757/local-folders-native.log`）；未将根因归为权限或 WebView2。候选切换为 Windows `SHBrowseForFolderW`，单独 STA 工作线程、主窗口句柄作为 owner、只返回文件系统目录，不提供新建目录操作；后续目录身份、边界和权限检查不变。隔离诊断仅记阶段，不记路径或正文。
- `-LocalFolders` 在隔离 Release/WebView2 三阶段通过：真实「取消」后连接记录未落盘；真实确认后键盘展开子目录，按 40 条续页，忽略非 Markdown 文件；窄窗抽屉内项目搜索不混入本地文件。正常退出、重启恢复连接，断开后焦点回到入口，再重启确认断开持久化。各阶段无控制台错误，合成原文件字节不变。证据及宽／窄窗截图在 `docs/audit/adaptive-glass-desktop-20261125172528/`。
- 默认应用仍不开放。本轮没有验证从侧栏打开原件或导入项目副本、真实权限拒绝、项目切换迟到结果、中文 IME、读屏和物理 DPI；不计作本地目录首版整体通过。
- 工程九项通过，见 `docs/audit/checks-20261125-172750-9a2abf71/`。Windows 原生串行全量 125 项通过，见 `docs/audit/library-picker-native-20261125172831/native.log`。

### 文件行交接（2026-11-25）

- Enter 打开原件预检，更多操作进入项目副本预检。原生以当前项目、连接、浏览 token 和不透明条目 ID 复核文件与祖先身份；不接收路径。原件确认后使用原独立会话与保存协议，断开不删除其草稿。副本固定目标和正文快照，提交复用原导入事务及收据；原位内容变化不改快照，替换文件或失去权限则拒绝，不写原件、不自动切换编辑器。
- 使用 `scripts/run-glass-desktop.ps1 -LocalFolders`，需审计目录中的 Playwright 运行时。本轮原生开发及 Release 串行各 125 项通过；工程 `docs/audit/checks-20261125-175942-414a031b/` 首跑 10/11，现有 T6 用例超时，`VITEST_MAX_WORKERS=3 npm test` 复跑 1,571 项通过（`docs/audit/sidebar-handoff-vitest-retry.log`）。侧栏浏览器 58 项通过、三个负例命中预期断言（`sidebar-handoff-browser*.log`）。
- 原单文件原件专项冷启动／重启 8／6 项，Windows 打开副本专项冷／热与重启 13／5 项，均通过并正常关闭：`docs/audit/external-md-desktop-20261125180956/`、`docs/audit/markdown-open-desktop-20261125181823/`（NSIS 只构建，不安装）。
- `docs/audit/adaptive-glass-desktop-20261125181618/`：隔离 Release/WebView2 三阶段通过，14 项交接断言、重启恢复草稿、断开后拒绝迟到原件确认、再次重启保持断开；真实 ACL 拒绝两条入口，切项目后拒绝旧读取／提交，不回填。补测确认 760 px 同字节替换后副本零写入，关候选开关后无入口且原生不授权，已保存副本断开后可直接打开；均正常退出。截图和原始断言见同目录。
- [首版续验](sidebar-library-v2-acceptance.md)：隔离重启拒绝同名替换目录，显式重连、断开与再次重启通过；已记录 1,000 篇真实 SQLite 性能和真实主题矩阵。真人中文 IME、读屏、物理 DPI 与原件／副本辨识仍待验。首版未放行，默认入口关闭，AI/MCP 权限不变。
