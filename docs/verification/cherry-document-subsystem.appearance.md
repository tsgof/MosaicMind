# Cherry / Markdown 文档子系统：appearance

[返回总览](cherry-document-subsystem.md)

## 随包背景预设（2026-11-29）

在 Markdown「页面与阅读」展开「预设图片 · 七仙女」，可直接从 10 张缩略图选择。资源来自本地提供的同名目录，转换为最长边 1920 px 的 WebP，缩略图独立压缩，共约 3.4 MB。点击后沿原选图流程解码、压缩和持久化，失败时保留当前背景并可重试。默认使用原有外观设置。

浏览器专项使用 `node scripts/check-cherry-workbench.mjs --backdrop-presets-only`，覆盖键盘选择、切换、加载失败与重试，以及窄屏高对比。隔离 Windows Release 使用 `scripts/check-appearance-desktop.mjs` 的 `presets` 和 `presets-restart`，检查随包资源、背景应用和正常重启恢复。原始记录在 `docs/audit/backdrop-presets-20261129-091614/`。

## 标题背景覆盖修复（2026-11-12）

下述为历史证据。2026-11-17 起命名入口与正文背景分离，不再有独立标题背景带；原脚本入口保留，检查当前命名入口与正文背景分离、换图实际像素及原会话不变，见[本轮续做](markdown-table-chart.md#标题背景验收更新)。

截图中的文档标题位于原 `.markdown-panes` 背景绘制区域外，因而仍显示主题底色。现在标题、目录和正文共用 `.markdown-document` 图片层；铺放、位置及饱和度/亮度以整个文档区域计算，正文局部模糊沿同一坐标系绘制，避免标题与正文分别缩放图片。标题同时继承已选字色/背景色调及阅读底板、柔光；原文、实例、选区、撤销链和既有 UI/MCP 外观协议保持不变，无新增接口或依赖。

验证：typecheck、lint、生产构建及两个生产 Worker 通过，前端 **1104/1104**；完整独立 Edge **234项/错误0**。独立 appId Release 构建通过，桌面原外观 **26项**（含真实 Windows 选图）、标题专项 **18项**、阅读增强 **44项**，均错误0。标题专项覆盖两次换图的实际标题像素、四显示模式、移除及原文/标题/选区/实例保留；浏览器还覆盖标准与兼容输入。聚焦入口 `node scripts/check-cherry-workbench.mjs --title-backdrop-only`；桌面 `node scripts/check-appearance-desktop.mjs <独立身份清单> title`。

证据在 `docs/audit/cherry-workbench-1794468062207/`、`title-backdrop-desktop-20261112-152010/` 和 `title-backdrop-*.log`。隔离桌面注入不透明标题底色后，新增像素检查按预期拒绝，撤销注入后18项恢复通过（`negative-control.json`）。桌面阅读增强首次接续外观测试时沿用自定义字色，与既有固定字形色采样条件不符；修正测试初始化，明确经 UI 恢复默认字色后复跑44项通过，保留首次失败及原像素。全工作区 `git diff --check` 仍报告既有 `markdown-test-suite.md` 的有意硬换行空格。未安装或发布，真实 IME、系统读屏及正式验收阻断不变。

## 文字/图片背景修复（2026-11-11）

用户实际路径为无选区直接改色。旧实现插入局部格式占位字，未改变现有正文；阅读预览同时缺少 `color: var(--text)`，局部变量变化没有重新计算继承字色。原生桌面的网页文件输入未弹出选图窗口；兼容即时输入框还以不透明底色遮挡背景。这些行为未被上一轮标准输入、直接注入文件及设置值断言覆盖。

无选区现在修改持久化 `textColor`，四模式均应用默认正文色，不改正文或撤销链；有选区保持原局部文字格式规则及撤销。面板说明当前作用范围；阅读预览/只读时无选区仍可修改本机外观。已有局部颜色保持优先，背景/默认文字色不进入文档导出。兼容输入框应用透明背景，预览显式使用局部文字变量。

桌面选图复用 `document_files::native_pick_files` 和 `resource_files::read_bounded`，新增无路径参数的 `pick_markdown_backdrop` 窄命令：主窗口人工选择一个文件，限 30 MiB，核对真实路径/文件句柄及栅格文件头，只返回名称/MIME/字节；前端继续原有解码、压缩与设置持久化。取消、失败、重试和关闭面板后返回均不替换旧背景。未引入新的依赖或另一路正文写入。

默认字色使用独立 `markdown_text_appearance_v1`，单独授权，不复用背景或笔记权限；支持读取、修改、恢复及保存重试，带窗口会话、版本、原操作 ID、取消、回执和授权撤销检查。既有工具黄金契约未更新，覆盖清单保持部分接入；真实模型跨进程仍待验。

验证：前端 `npm test` **1086/1086**，Rust lib **107/107**，typecheck/lint/生产构建通过；Edge 合成浏览器 **52项、错误0**，覆盖标准/兼容输入下无选区改色、阅读更新、默认重置及原文/实例保留。独立 appId Release 的 `scripts/check-appearance-desktop.mjs` **26项、错误0**，包含真实系统选图、四模式文字实际计算颜色、更换图片、毛玻璃可见像素变化与 SQLite；重启 **2项、错误0**，确认阅读字色与图片保留。系统选图由 `scripts/appearance-native-picker.ps1` 操作已核验的合成应用对话框，未使用文件选择夹具替代该次选图。

原始证据均在 `docs/audit/`：`appearance-fix-20261111-112540/` 保存旧版失败、预览继承修复前失败、最终 `after-v3-desktop-results.json`、截图及 `restart-desktop-results.json`；全量日志 `appearance-fix-all-tests-final.log`、`appearance-fix-rust-v2.log`；浏览器 `cherry-workbench-1794368917842/`。原生 UIA 初次把 Windows 11 的 Pane 控件当作 Edit 而失败，改为操作已核验对话框内的原生文件名 Edit，不降低业务断言。浏览器窄屏断言补等两帧布局，保留边界断言。测试进程窗口关闭请求未使进程退出，核验身份及提交设置后强制结束合成进程；重启结果不作为正常关闭通过证据。未测真实 IME、安装/升级/卸载，不解除原正式验收阻断。

### 文字背景回归入口

运行 `node scripts/check-cherry-workbench.mjs` 和 `node scripts/check-appearance-desktop.mjs <manifest>`（独立 appId／合成库）。覆盖无选区、兼容输入和阅读模式的实色正文；桌面必须使用真实系统选图并验证渲染颜色、背景像素变化，不只检查设置值。

<a id="markdown-text-halo"></a>

## 文字外围柔光（2026-11-11）

入口：文字与背景→背景→文字周围模糊。关闭/跟随底板与主题/浅色柔光/深色柔光；范围 1–20px、浓度 0–100%。默认关闭，保留 6px/75% 调节值；0浓度完全停用阴影绘制。跟随模式优先底板色，其次明确的背景正文色调，再跟随应用主题；不自动覆盖用户字色。柔光可独立使用或叠加底板，不自动更改原图片模糊设置。

复用浏览器/WebView2 原生 CSS `text-shadow`，没有新增第三方依赖或复制外部实现。三层软阴影只绘制字形衬色，不对正文应用 filter，不复制文字 DOM，不模糊图片；效果是字形周围的衬色柔光，不是对局部图片做高斯模糊。源码、即时编辑、分栏、阅读与 textarea 兼容输入共用设置；高对比模式停用装饰阴影。沿现有 SQLite 外观存储，不改正文、导出、编辑器实例、选区或撤销链。

独立 `markdown_text_halo_v1` 提供 get/change/reset/retry、严格 schema、原始回执、sessionId/version CAS、撤权/取消/额度保护；UI 复用类型化修改，和底板共用有界回执执行器。既有 v1 描述符保持黄金测试不变。独立背景授权涵盖阅读辅助，笔记权限不足；不返回图片、名称或路径，不宣称真实模型跨进程完成。

本轮前端 **1098/1098**（最终 `text-halo-all-tests-final.log`）、Rust **107/107**（`text-halo-rust-final.log`），type/lint、生产构建、两个 Worker 与能力清单通过。初版 Edge **151项/错误0**（`cherry-workbench-1794390335907/`），0浓度停用修正版聚焦复验 **100项/错误0**（`cherry-workbench-1794391068454/`），覆盖两输入/四模式的文字周围像素变化、外围像素不变、0浓度原像素恢复、范围变化、字形不透明核心像素不变、底板/主题/高对比、375/560/1280 控件和 MCP/UI 一致性；真实 SQLite 导出重开同时保留底板、柔光、图片与字色。

中间失败保留：首轮 `text-halo-browser-first.log` 使用 RGB 整数串匹配浏览器实际序列化为 `color(srgb ...)` 的阴影颜色，改为核对已解析色调变量及真实阴影，原像素断言保留，并补字形核心/范围像素检查。首次 Rust/构建经 PowerShell `*>` 将原生 stderr 状态消息报作 NativeCommandError（日志内测试/构建均完成），最终改由 cmd 原生重定向并核对退出码。未安装或发布，不解除既有 T14 阻断。

桌面首轮零浓度和字芯逐像素判定失败，保留于 `text-halo-desktop-20261111/halo-first-desktop-results.json`。修正版在0浓度移除阴影属性；进一步对比原始裁片，85440像素中仅6–23个抗锯齿边缘像素相差1/255色阶（`halo-final-pixels-pixels-*.png`）。最终字芯采用完整3×3实心邻域，仍要求精确相等；桌面零浓度同时要求计算阴影为none、外围像素精确相等、正文差异最多1/255且不超过0.1%像素。Headless仍逐字节精确比较；开启柔光则须改变超过20像素且最大差异超过5/255，排除取整噪声造成假阳性。读取旧/新EXE或重启均先核实PID、EXE、StartTime、appId和独立库路径；端口处于TIME_WAIT时未结束其他进程，改用空闲监听端口。

独立桌面证据 `text-halo-desktop-20261111/`：初版 EXE 原外观 **26项**（含真实Windows选图）与底板 **48项**；最终 `MosaicMind-TextHalo-final.exe` 柔光 **37项/错误0**（`halo-final-verified-desktop-results.json`，含两输入/四模式实际像素、字芯、范围/色调、SQLite和原文/实例/选区），正常关闭重启 **2项/错误0**（`halo-restart-desktop-results.json`）。`close-5752.json`、`close-35608.json`均核实正文已持久化且未强杀；最终EXE正常关闭。使用独立应用身份，不加载现用笔记；未验证真实IME与完整模型跨进程会话。

<a id="markdown-reading-plate"></a>

## 半透明阅读底板（2026-11-11）

入口为文字与背景→背景→阅读底板，支持关闭、跟随主题、浅色、深色与 0–100% 不透明度，默认关闭/80%。读取旧设置时仅补默认值；底板沿已有 Markdown 外观设置存储于本机，不写正文、导出或撤销历史。源码、即时编辑、分栏、阅读预览以及标准/中文兼容输入均使用同一设置。浅/深底板匹配正文与语法颜色，当前行使用透明底色；用户明确设置的默认/局部字色保持优先。

复用固定 Cherry/CodeMirror、既有 SettingsStore 与浏览器 CSS 背景绘制，无新增依赖或正文写入路径。每个可见正文列单独绘制底板，宽度沿用编辑宽度，窄屏保留图片边缘；不增加遮挡输入的 DOM、不对文字施加 opacity/filter。开启底板时暂停全局模糊和遮罩，保留其原值，关闭后恢复；饱和度/亮度仍沿原设置。面板小预览与实际正文共用底板配色和不透明度。

新增独立 `markdown_reading_plate_v1`，查询/修改（含关闭）/恢复默认/保存重试共四动作；沿连接面板独立背景授权，与 UI 共用 `changeReadingPlate`。外部修改校验窗口 sessionId/expectedVersion，保留有界 operationId 原回执、提交前取消、撤权和存储失败语义；不返回图片/名称/路径。既有 v1 描述符黄金测试保持原样，新描述符单独冻结。覆盖清单保持部分接入，完整真实模型跨进程会话待验。

最终验证与原始证据均在 `docs/audit/`：

- 前端 `npm test` **1092/1092**（`reading-plate-tests-recheck.log`），Rust lib **107/107**（`reading-plate-rust.log`）；typecheck/lint、独立身份 Tauri Release 构建、写作包/能力清单和两个生产 Worker 均通过。真实 SQLite 导出后重开测试同时核对图片、底板和字色。
- `check-cherry-workbench.mjs` **107项、错误0**，输出 `cherry-workbench-1794372555802/`；检查正文像素变化、边缘像素不变、0% 透出原图、浅深文字、原背景效果恢复、两主题、375/560/1280px、滚动、原文/选区/实例保留，以及 MCP 原回执和实际阅读文字/控件一致性。
- 最终独立 Release `reading-plate-desktop-20261111/`：原外观回归 **26项**（`after-final-desktop-results.json`，含真实 Windows 选图），底板 **48项**（`plate-final-v2-desktop-results.json`，含 SQLite 回读），正常关闭重启 **2项**（`plate-restart-desktop-results.json`），错误均为0。每次操作核对 PID、EXE、StartTime、appId 与独立存储；`close-37528.json` 记录正文已持久化且正常关闭，不以强杀代替本次重启前关闭。

中间失败保留：`reading-plate-browser.log` 的设置按钮名称不匹配已改用真实可访问名称；`reading-plate-browser-v2/v3.log` 取样落入行号/滚动后的文字，改为先固定滚动位置并取不含前景的像素，不删除正文/边缘比较；截图发现深色主题下浅色底板的当前行过暗，已修复并加实际样式断言。`reading-plate-tests-final.log` 知识画布用例在并行构建时出现一次时序失败，未改测试/放宽超时；单跑10/10及全量1092/1092复跑通过，原因未进一步归因。桌面首次复跑在阅读模式等待隐藏 textarea 超时（`plate-final-run.log`），入口改等已挂载编辑器，再切模式进行实际输入；原断言保留。首轮关闭观察器把正常进程退出的查询退出码当作错误，已按明确的进程不存在处理，最终正常关闭记录另列。

真实 IME 候选窗、真实模型跨进程完整会话、安装/升级/卸载未由本轮证明；既有正式发布阻断保持。
