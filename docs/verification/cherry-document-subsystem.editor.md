# Cherry / Markdown 文档子系统：editor

[返回总览](cherry-document-subsystem.md)

## 当前实现边界

阅读增强当前规则和最新验证统一见[互斥阅读增强](markdown-reading-enhancement.md)。下文旧底板/柔光章节保留当时证据，叠加与关闭恢复全局模糊的行为已由唯一模式替换。

| 链路 | 当前实现 |
|---|---|
| 正文 | `content.source` 保持唯一权威。Cherry 固定源码 Editor/CM6Adapter 与宿主 `sourceHistory` 共用一个 CM6；不从 HTML/AST 回灌正文，不做存储格式迁移 |
| 会话 | `EditorHost` 直接挂载 `CherryMarkdownHost`；旧 `MarkdownSourceEditor` 仅兼容导出同一宿主。切换源码/分栏/即时/阅读、设置或保存回执不重新挂载；全部写入通过一个原文事务与撤销栈 |
| 保存 | `documentSnapshot.fixedSaveIntent` 冻结正文/文本元数据/历史恢复信息；确认原回执的正文、BOM/EOL、标题、身份及准确下一 revision。未通过保留原意图；原生原子事务与固定请求重试保持原协议 |
| 恢复 | 自动保存、journal 扫描/重试与确认共用快照/回执校验；异步确认按原会话归属，迟到结果不清新会话检查点；unknown/recoveryHold 不自动采纳数据库 head |
| 版本 | 历史恢复先核 detail 与 raw 的原文一致，再建立带原 versionId/raw 的固定意图；历史预览仍只读，恢复仍是新 revision |
| 附件 | 固定资源请求的 ID、noteId、name、image、assetId 校验后才核实文件；不匹配保持未确认。当前编辑器 sessionId 必须对应活动会话；回到原文档可明确插入当前光标。引用语法、恢复资源提取共用 `resourceId`，权限链仍由原生校验 |
| AI/MCP | 原 editorPort 局部 patch 接 Cherry 适配层；独立 `markdown_format_v1` 与 UI 共用格式规划，再沿原 notes_patch 任务提交。没有公开私有 CM/store/Repository，没有扩旧 v1；未接入的资源/历史等动作不标完成 |

当前使用 Cherry 编辑内核与列表续写，不是 Cherry Vue/Milkdown 双引擎客户端。预览、即时投影、命令、查找、设置、受管资源和导出由 MosaicMind 宿主策略组合；没有宣称完整 Milkdown 或 Cherry 客户端所有交互等价。新增表格可视编辑、图片调整等能力不在本轮伪装完成。

## 工具栏与分栏增量（2026-11-10）

- 修复容器宽度小于 800px 时分栏按钮/预览被 CSS 隐藏的问题。显式分栏始终保留两列，继续使用源码比例、版本锚点与双向滚动同步。
- 工具栏接入标题级别、文字颜色/默认色/字号/下划线/上下标/高亮、列表/引用、四类提示面板、四种对齐、缩进、链接/表格/资源、公式、绘图、数据图表及搜索/快捷键。图片附件沿既有资源选择与明确确认；重复改色替换原标记，默认色移除标记。
- Cherry 语法：`!!red 文字!!`、`!24 文字!`、`x^2^`、`H^^2^^O`、`==高亮==`、` /下划线/ `、`:::center`/`:::info` 等。预览与 HTML 系导出共用安全解析；即时编辑补同行文字格式投影，复杂面板/图表仍可编辑源码、在分栏/阅读中排版。多行行内格式和多选块格式明确拒绝，不伪造格式成功。
- 绘图提供流程、时序、思维导图、状态、ER、甘特模板；数据图表提供 Mermaid 饼/柱/线图。中文横轴标签已加引号；渲染失败只清理本次临时 SVG，不遗留全局错误图，源码与可见错误保留。
- 未识别的 directive 按原始源码显示，行内不生成无效段落嵌套；其内部链接不参加文档包 URL 改写，已支持的面板/对齐块内链接仍正常导出。
- 原生依赖/存储/保存协议不变。所有写入是当前原文上的局部 transaction，跨模式保留同一实例、选择和撤销；真实 composition、只读、恢复、弹窗保护继续适用。

## 文字与背景面板（2026-11-10）

- 工具栏调色板增加“文字 / 背景”标签。文字支持色谱、六位 HEX、48 色预设、8 个最近颜色及恢复默认；写入沿原文局部格式事务，保留一次撤销、CRLF/选区/未知源码与 IME/只读保护。
- 背景作用于所有 Markdown 文档的编辑区域，支持主题、纯色和用户本地图片；填满/完整显示/平铺、五种位置、0–64px 模糊、0–100% 遮罩、0–200% 饱和度、30–150% 亮度及正文深浅色调。图片与滤镜分层，不模糊正文。背景参数变化不重新配置编辑器正文扩展，四种模式共用设置。
- PNG/JPG/WebP/GIF/AVIF/BMP 经本机浏览器解码，输入最多 30 MB，副本最长边 1920px、嵌入值最多 700000 字符；动图保留静态帧。仅沿 SettingsStore 写入 app_settings，不上传、不改原图，不写正文/导出或读取任意路径；旧设置默认无背景。错误保留原背景，可重新选图或重试保存。
- 选色复用 `react-colorful@5.8.1`（来源 `https://github.com/omgovich/react-colorful`，MIT，允许商业分发），许可证已加入运行时 notices；不自研色谱。图片处理复用浏览器 Image/Canvas，背景复用 CSS backdrop-filter，无额外图像引擎。
- 新工具 `markdown_color_v1` 复用原 notes_patch 授权、冲突、幂等和持久任务；`markdown_backdrop_v1` 提供 get/change/reset/remove_image/retry，采用可信 UI 独立背景授权、sessionId/version CAS、原 operationId 回执与提交前取消。背景工具不返回图片、文件名或路径，短事务的身份仅在当前 renderer 内保留（上限128），不是跨重载持久任务；重载 sessionId 失效。原23个 v1 与 markdown_format_v1 黄金契约未变，新工具另设黄金测试。选图必须人工，例外已登记能力清单。
- 自动化证据：`checks-20261110-210902-99769b2b` 前端1076/1076（含集成129）、Rust105/105及前端生产构建通过；默认 Release 被现有 EXE 占用拒绝覆盖，保留原始退出1，不结束现用进程。最终前端1079/1079见 `docs/audit/appearance-final-tests.log`，覆盖撤权后保留原保存回执、重授后原ID核实。独立 Release 构建退出0，输出见 `docs/audit/appearance-release-20261110-211327/final-release.log`；产物只用于构建验证，未启动、安装或发布。
- Edge合成数据浏览器44项通过、控制台错误0，证据 `docs/audit/cherry-workbench-1794316634816/`：真实选色/一次撤销、本地图片与失败保留、效果/铺放/位置、移除重置、四模式实例/源码不变、键盘标签/Escape、深浅主题与1280/560/375px及800×400横屏面板边界。脚本为 `check-cherry-workbench.mjs` + `check-markdown-appearance.mjs`，不使用真实库。
- 未验：系统文件对话框、真实 IME 候选窗/读屏/DPI、真实模型跨进程及正式桌面人工验收。背景参数的独立授权不扩展原 scope_get.actions；不据此解除已有发布阻断。

来源：继续对齐固定 Cherry 0.11.11 / commit `a1ac3ee9026f0ede92b8abc0897f68b1bd787a8c` 的 `core/hooks/{Color,Size,Underline,Sup,Sub,Panel}` 和 `toolbars/hooks/Align`。块语法复用 **remark-directive 4.0.0（MIT）**；同行语法在既有 micromark/mdast/Lezer 扩展接缝作窄适配。直接依赖固定 `micromark-util-types 2.0.3`、`mdast-util-from-markdown 2.1.0`、`@lezer/markdown 1.8.1`（均 MIT），许可闭包由现有 notices 脚本生成。没有引入第二完整解析器或把上游字符串替换 HTML 当安全预览。

AI/MCP：新增独立描述符 `markdown_format_v1`，UI 和工具共用 `formatMarkdown`；工具纯计划转为原 `notes_patch` 任务，继承授权、固定 operationId、幂等、版本冲突、取消、查询/重试及 UI 同步。原 23 个 v1 名称/schema/错误/成功 data 不变，生产发现另加此工具。固定原文计划上限 262144 UTF-16，超出可用原有 notes_patch；模式是本地窗口状态，外部控制未接入并在能力清单登记例外，不宣称全部覆盖。

增量证据：`cherryFormatting.test.tsx`、`MarkdownInteractions.test.tsx`、`service.test.ts`、独立 `markdownFormatTool.test.ts` 黄金快照与未改基线的 `v1ContractGolden.test.ts`。真实 Edge/Playwright `scripts/check-cherry-workbench.mjs` 使用独立 profile、内存仓储与合成文档，覆盖 1280/760/560px、深浅主题、标准/兼容输入、菜单键盘焦点、跨模式一次撤销、原文及未知 directive 保留和全部九个 Mermaid 模板；**17 项通过、控制台错误 0**，截图与 `results.json`：`docs/audit/cherry-workbench-1794297030955/`。真实 IME 候选窗、原生资源选择和新 MCP 工具的真实模型跨进程仍待验；该浏览器证据不等同桌面存储验收。

中间失败保留：`cherry-workbench-1794295712847` 暴露菜单焦点，`cherry-workbench-1794295910844` 暴露中文图表标签；`checks-20261110-153910-75fcc7af` 的生产 Worker 扩展样本暴露预览/引用解析面板元数据不一致，已将派生处理共用。该轮另有知识画布布局测试超时，未改其实现或断言，单独复验与随后完整前端 1068/1068 均通过；未确认历史超时根因。

## 来源与商业分发

上游：Tencent/cherry-markdown，编辑器 0.11.11，固定 commit `a1ac3ee9026f0ede92b8abc0897f68b1bd787a8c`。取用 Editor 及 11 个文件的实际运行时闭包，保留 Apache-2.0 LICENSE、版权与内嵌 MIT 说明；没有复制客户端素材、字体或商标。

独立源码包 `@mosaicmind/cherry-editor` 的 `initHost` 是本项目补丁，不冒称上游公开接口。修改说明、逐文件原始/修改后哈希与重现脚本随源码维护。build 检查源码哈希及 CM6/Lezer 单一运行时，并生成实际依赖许可清单。完整 npm bundle 含自己的 CodeMirror，不能通过普通依赖 dedupe 给其注入宿主扩展，故采用固定源码的窄适配。

## 验证记录

新增 `documentSubsystem.test.ts`、`cherryAdapter.test.ts`，补 checkpoint/资源负例；既有交互、历史、原文映射、SQL 迁移、故障、外部授权与操作恢复测试继续执行。

| 验证 | 结果与证据（`docs/audit/` 下） |
|---|---|
| 工具栏增量最终 Full | `checks-20261110-154950-eb524a4b/results.json`：**11/11 命令退出 0**；前端 84 文件、**1069/1069**，SQL 集成 **129/129**（已含于前端），Rust lib **105/105**；类型、lint、写入动作/能力清单、生产构建、两个 Worker 与原生 Release 通过。仅构建，未启动安装或发布 |
| D43 初始 Full | `checks-20261110-140540-58523bb5/results.json`：**11/11 命令退出 0**；前端 82 文件、**1046/1046**，SQL 集成 **129/129**（已含于前端），Rust lib **105/105**；类型、lint、写入动作/能力清单、生产构建、两个 Worker 与原生 Release 通过 |
| 桌面编辑重开 | `cherry-20261110-edit-final-2`：编辑 **45 项**、真实退出重开 **18 项**通过；运行时/CSP 零错误，原文及 BOM/EOL、备份、旧 TipTap、主题与 760×560 窄屏通过 |
| 桌面恢复 | `cherry-20261110-recovery-5`：六阶段 **70 项**通过，4 次强制终止、2 次正常关闭；各阶段物理检查及 final **21 项**通过，准确迁移 0020 |
| 桌面历史 | `cherry-20261110-history-1`：五阶段 **104 项**通过，3 次强制终止、2 次正常关闭；final **87 项**物理检查通过，准确迁移 0020 |
| MCP SDK / Codex 宿主 | `cherry-20261110-mcp-2`：**52 项断言通过**，精确发现 23 工具及输入/输出 schema；真实 stdio → named pipe → handler → Cherry → Repository。Codex 宿主通过；Harness 缺少运行时环境路径，组合 runner **退出 1**，不记全过 |

所有桌面实例均为独立 appId / 合成库，写入和结束前核 PID、EXE、StartTime、原生身份与存储路径；进程重开不以页面刷新代替。每个 runner 收尾恢复默认 Release。

恢复覆盖提交丢响应、原回执不可读 unknown、核实后恢复较晚草稿、recoveryHold、冲突安全副本、删除/新稿恢复、合法附件继承及可见预览的图片读取。历史通过 44 次实际 UI 编辑产生修订，覆盖分页/精确差异/源码/历史图片只读预览、实例与选区、原 versionId/raw 恢复为新 revision、保护前/目标/结果版本、维护中断及维护后附件授权。

MCP SDK 与 Codex 宿主覆盖创建、打开、局部修改、保存/回读、界面同步、权限撤销、幂等回执、过期 patch 冲突、任务查询/重试/取消、有损转换的可信窗口确认。未使用模型会话、云端或真实凭据；没有把缺失的资源/历史工具算作已接入。

## 中间失败与修正

原始失败均保留；后续通过不改写旧结果。

| 证据 | 原因与处理 |
|---|---|
| `checks-20261110-130300-9fe3c22d` | 导出样本在默认并发下超过 5 秒；独立补跑 9/9。Worker 限制为 4，未提高单用例时限、删除断言或降低隔离；随后 `checks-20261110-130730-fe3f8271` 全 11 项通过（前端 1045），最终新增资源弹窗回归后的结果另列 |
| `cherry-20261110-edit-1` 至 `edit-6` | 更新旧预览断言、文件菜单入口和确定初始主题；实测修复外壳 `overflow:hidden` 被滚到 662、固定栏移出视口，以及 760 px 容器预览仅 304 px。外壳改为 `overflow:clip`，分栏阈值改为容器 800 px；保留双向滚动及新增外壳原点断言 |
| `cherry-20261110-edit-7` | 编辑/预览/设置/保存失败重试/备份/TipTap/窄屏部分通过；旧组织阶段依赖折叠侧栏及已迁移的常驻控件，超时。该组织/导出组合套件未通过，入口迁移待单独维护 |
| `cherry-20261110-edit-final` | 编辑断言通过，最终零 CSP 错误断言发现小型 KaTeX 字体被 Vite 内联为 data URL，遭桌面默认 CSP 拒绝。构建改为所有字体输出本地静态文件，保留原 CSP 和零错误断言；产物 CSS 已无内联字体，桌面复验另列 |
| `cherry-20261110-recovery-1` 至 `recovery-4` | journal 首次落盘前目录尚未创建，改为缺目录等于空，保留后续必须存在断言；修复资源确认弹窗被通用 modal guard 拒绝，仅资源端口允许资源确认弹窗；状态栏按内容增高和换行以容纳窄屏恢复操作；图片检查改为经真实按钮显示阅读预览后验证加载 |
| `cherry-20261110-mcp-1/2` | 首次旧断言要求 21 工具，改为核精确 23 名称与 schema；第二次 SDK/Codex 通过，Harness 环境变量缺失。按客户端规则保留未验和退出 1，未跳过后宣称宿主全通过 |

适配层/资源任务/交互补跑 81/81，预览帮助与当前数学/脚注/Mermaid 范围对齐后相关用例 54/54。通用 modal、只读、IME、跨文档/会话及外部 patch 的拒绝规则继续保留。

## 未完成目标

原替换草案的剩余设计要求在此维护；已经落地的文件名、切换步骤与重复协议不继续作为待实施方案：

- 顶层 GFM 可视表格已增量接入，支持单元格、行列、对齐与删除，一次原文事务；快照、IME、关闭保护与独立 AI/MCP 见[表格验收](markdown-visual-tables.md)。嵌套/合并/多行单元格及超限表格仍仅源码编辑，不登记为完整 Cherry 表格能力完成。
- 受管图片显示宽度/对齐/重置/删除引用已增量接入，沿资源 ID/租约与原授权链回写明确包装语法，共用局部补丁、撤销和独立AI/MCP；真实像素、原生选图、SDK及正常重启见[图片调整验收](markdown-image-adjustment.md)。原图替换/裁剪仍未接，不通过 URL 绕过文件授权。
- 保持一个 CM6 原文会话/历史来实现即时投影和结构操作；不引入第二个 Milkdown 正文权威。完整 Milkdown 所见即所得等价性没有证据，若要实现须先通过原文映射、未知结构保留、选择映射和统一撤销的可行性关口。
- 本轮 100k/1 MiB 同口径输入/预览、自然长稳与资源释放仍须专项；新增交互继续验证源码保真、CRLF/Unicode、IME/多选/只读、旧 TipTap 与导出回读、UI/AI/MCP 权限/冲突/取消/幂等一致性，沿 CONTRACTS 和 D43 卡片执行。
- 上游代码只采用固定源码与最小可追踪补丁；保持现有 CSP，本地化运行资源，上游云端 AI/上传/网络渲染不因集成而开放。保留现有工作台及独立导图，不将 Cherry Vue 客户端替换整套产品。

## 待人工与专项验收

真实微软/百度 IME 候选窗、系统读屏/DPI、自然长稳及本轮 100k/1 MiB 同口径性能未由自动化证明。系统资源对话框、物理拖放、安装升级卸载仍按原规则在隔离账户/VM 验收；不能用 jsdom 或 CDP 输入替代。Harness 需专用运行时路径后重跑，真实模型会话仍待独立授权配置。D43 台账保持 `in_progress`，不虚填人工复核或解除发布门槛。
