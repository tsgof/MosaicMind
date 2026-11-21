# Drawnix 图示白板（2026-11-12）

独立的图示白板文档已接入项目工作台；保留原 MosaicMap/Markdown 数据边界。本文记录代码范围和实际验证，不能代替正式人工验收。

## 产品和数据边界

- 使用真实 Drawnix React/Plait 编辑器，画布支持主题树、多个顶层形状、连线、自由绘制、图片、选择、拖动、缩放和主题。宿主提供列表、名称、保存、关闭、回收站和恢复入口。
- 正文为 `mosaicmind-whiteboard/1`，引擎固定 `drawnix-0.4.0-0/plait-0.89.2`；不接受任意 JSON，不进入 MosaicMap schema。元素 ID 在保存、交换文件和备份中保持稳定，恢复副本仅重映射文档和资源 ID。
- 8 MiB 正文、5000 个元素（含子主题）、64 层、100000 路径点；16 张 PNG/JPEG、总计 32 MiB。`.drawnix` 输入最多 48 MiB，图片须内嵌；不读取网络 URL、任意本地路径或 SVG/HTML。连线只绑定受支持的顶层形状/图片，需要连接位置；主题树连接由思维导图布局负责。
- `.drawnix` 是新白板的单向导入；导出包含真实元素和内嵌受管图片。PNG 使用真实 Plait SVG 渲染和生成字节，限 32M 像素、单边 16384。没有 Markdown 双向编辑或现有 MosaicMap 自动转换。首期没有开放上游 Markdown/Mermaid 转换菜单。
- v4 起备份包括已保存白板、保留的版本和受管资源；现行 v5 格式见 [CONTRACTS](../CONTRACTS.md)。**未提交草稿、撤销历史、检查点和 AI 任务不在备份内**。本机检查点另作崩溃恢复，恢复先暂停自动保存并核验原回执。

## 保存、撤销与权限

`src/whiteboard/` 是宿主适配层，`repository.ts` 调用窄原生命令；迁移追加 `0021_whiteboards.sql`，未修改已应用 0001–0020。

保存固定 `snapshot/operationId/request/requestHash/sessionId/localVersion/expectedRevision`；原生事务 CAS，同时写正文、历史和原始回执。未知结果先查原回执；冲突不采纳别人的 revision，草稿留存，支持明确恢复副本。切文档、关闭和应用退出沿同一协调链，IME/拖动、未知结果和冲突会阻止放弃草稿。

Plait 操作先在分离的结构草稿预检，同步手势/命令完成后校验完整快照；拒绝时在渲染微任务前恢复画板。默认形状文字按实际填充和画布背景计算对比度；显式富文本字色仍由用户内容决定，不改正文。宿主通过公开 Plait GeometryComponent 扩展实现，不修改上游主题数据。窄窗口约束工作台宽度并换行工具栏。

Plait 自身 undo 栈关闭，由宿主维护唯一内容历史；指针手势和 AI 批量修改各一个撤销单元。单次多图片插入也共用一个批次。视口持久化不制造内容撤销。

图片复用系统选择、准备、受管资源授权和有界读取。宿主会话只接受已保存引用和原生确认关联过的资源 ID；未知 ID 在画板、草稿及撤销变更前拒绝，原生保存/读取再次检查授权。确定无效果的 AI 预检失败也保留原任务回执，重复请求返回原结果。PNG 的受管图片适配复用 Plait MIT 的 cloneSvg/toImage 思路，只使用已经解码的宿主 blob 图片生成内嵌 PNG，不放宽 CSP 的 fetch/SVG/HTML 边界；递归纳入子主题，避免只导出顶层主题。原图和共享定义不被改写。源文件与 PNG 发布复用已有原生暂存/确认/不覆盖发布协议。

## AI/MCP

独立 `whiteboards_v1` 描述符、输入和输出 schema（状态、分页、原生回执和文件摘要均有明确字段与预算，拒绝未知成功字段和畸形回执）；旧 v1 枚举、描述符和 `scope_get.actions` 保持冻结。UI 与工具共用 `WhiteboardHandlers` 和 `WhiteboardWorkspace`，没有点击模拟或工具直接写库。

支持分页列表/保存内容/草稿元素查询，创建、名称/主题/元素批量增改删、保存、撤销重做、回收和恢复，以及文件任务查询/取消/原任务重试。打开、关闭、删除、导入导出须可信界面续办；文件路径不可由工具参数指定。授权单列项目、对象和动作，不继承笔记或独立导图授权。草稿读取另需授权，修改绑定活动文档、会话、localVersion 和 revision；非活动引用只读，不会为了写入自动切走草稿。

备份的 `workspace_backup` v1 描述符保持原 schema，不透传新增白板计数；v4/v5 使用独立 `workspace_backup_v2` 局部适配器。该备份适配器沿既有覆盖清单尚未注册到外部传输，不宣称已打通；当前白板 stdio 接口是 `whiteboards_v1`，备份可由可信 UI 完成。

AI 草稿修改的检查点和成功回执在同一原生事务中持久化。提交前后结果不明时保留任务，**不重放不确定 edit/undo/redo**；若尚未形成持久效果凭证，返回 `effect_unresolved`，需核对保留草稿。保存任务另保存原固定 intent，重试先查该 intent 的回执。

限制：编辑器渲染和 PNG 生成是同步上游工作；取消不能打断已开始的单次同步计算。文件原生暂存状态沿现有进程内发布协议，跨进程崩溃后的文件发布仍需专项；不能将任务存在等同于文件已发布。真实模型会话、人工系统 IME/读屏及完整权限故障矩阵尚未全部验收，覆盖清单一律记 partial。

## 上游与可维护适配

来源：官方 `plait-board/drawnix`，npm `@drawnix/drawnix@0.4.0-0`，gitHead `63584f894de296929280df70405a6d14ba066795`。固定 npm artifact，未采用 develop 功能承诺。

只保留组件 bundle、样式、声明和 MIT 许可，放在 `vendor/drawnix`，本地包名 `@mosaicmind/drawnix@0.4.0-0.mosaicmind.1`。Plait 固定 0.89.2，React board/text 固定 0.4.0-0，Slate 0.116.0/history 0.115.0；具体依赖闭包及许可由 lockfile 和 `public/EDITOR-THIRD-PARTY-NOTICES.txt` 记录。Drawnix/Plait MIT、Slate MIT，tslib 0BSD；保留完整声明，商业分发须随应用携带 notices。

发行组件缺少宿主插件和受管文件钩子，因此做最小 bundle 适配：增加 hostPlugins/hostOptions/hostManaged，隐藏上游应用文件/转换入口和重复 undo 控件，图片选择交给宿主；修复一处 CSS 变量。禁用未接入的 Markdown/Mermaid 懒加载转换。不复制上游应用、项目管理或执行其技能安装命令，也不启用 localforage/IndexedDB 正式存储。

`node scripts/adapt-drawnix.mjs` 以固定 URL 和 SHA512 校验重新生成组件；补丁锚点不匹配即失败。升级时同时更新固定版本、完整性、补丁与许可闭包，重跑真实浏览器、隔离桌面、资源/备份与冻结契约检查；不能单改版本号。

## 验证入口和证据

- `npx vitest run src/whiteboard/whiteboard.test.ts`：真实文档往返、一次批量撤销、冲突/未知回执/检查点/权限/过期快照/取消/重复身份、拒绝恶意导入、拒绝不完整连线。
- `node scripts/check-whiteboard-browser.mjs`：真实 Drawnix，合成 Repository；真实拖动、自由绘制、主题树文字、composition 生命周期保护、主题/缩放、撤销与 PNG。
- `node scripts/check-whiteboard-browser.mjs --negative-control`：故意丢弃宿主元素更新，检查必须在“shape reaches host authoritative document”失败。
- `node scripts/check-whiteboard-browser.mjs --contrast-negative-control`：移除宿主形状文字对比度适配，须在真实深色主题/浅底字色检查失败。
- `node scripts/check-whiteboard-desktop.mjs`：仅使用审计目录中的隔离 EXE、独立 appId/合成库；每次写入和关闭前核验 PID、EXE、StartTime、appId、存储路径。真实 WebView2/SQLite/资源、stdio MCP、文件发布、4800 节点与内存；具体通过项以 `docs/audit/whiteboard-desktop-20261112/results.json` 为准，失败记录不可当作通过。
- 原生 `whiteboard_tests.rs` 使用真实 SQLite CAS、原回执、并发写者、触发器故障回滚、重开及真实 PNG 的 v4 备份/恢复；删除资源授权负例必须拒绝恢复。

原始日志、截图、fixture、npm artifact 和失败现场均在已忽略的 `docs/audit/`。不得用 Worker 或浏览器合成端代替桌面性能。

## 当前工程结果

- 全量前端 104 文件 / 1194 测试通过（含冻结 v1 契约）；集成 129 通过；原生 110 通过，含 v4 真实资源备份和检查点/AI 回执故障原子性负例。
- typecheck、lint、生产 build、隔离 Tauri Release `--no-bundle`、Markdown Worker、导图 Worker、写作动作契约、能力清单校验通过。构建仍有既有大 chunk 提示。
- 真实浏览器：真实编辑器挂载、形状/拖动/一手势一撤销、自由绘制、工具栏主题树、中文文字修改、composition 生命周期保护、真实连线、主题、浅/深填充默认字色及显式字色保留、缩放、源保存重开、真实 PNG；负例故意丢弃宿主元素更新，按预期在权威元素检查失败。
- 实际独立 WebView2/SQLite/stdio MCP 的最终通过项和桌面性能以本目录引用的审计 results.json 为准；初轮暴露并修复连线缺 connection、MCP 顶层 schema、CSP blob fetch 导出挂起、子主题导出遗漏及删除确认与自动保存竞争，失败记录保留。

## 最终独立桌面结果与性能

隔离身份 `com.mosaicmind.releasesmoke.whiteboard.final4dfcae39`；最终 `results.json` 为 **47/47 通过、运行时错误 0**，runner 退出 0，正常退出后已核对无 MosaicMind 测试进程。未操作真实库或现用安装。

实际通过：混合主题树/多个形状/绑定连线/受管图片的保存关闭重开；原生关联资源、真实系统剪贴板和一次撤销；真实 stdio MCP 发现、独立授权、过期快照拒绝、创建/列表、非活动编辑拒绝、可信确认打开/关闭、重命名、原保存回执、未授权图片在画板/草稿/撤销变更前拒绝；确认后的真实 `.drawnix` 与 PNG 发布、图片/子主题像素；回收站只读与恢复；4800 节点真实拖动/坐标核对/一次撤销；正常进程重启；核实测试身份后强制崩溃、保留未提交草稿、恢复前只读及明确确认后保存。

测量为本机隔离 Release、WebView2 `--disable-gpu`、合成数据的**单次样本**。耗时从自动化操作开始到所需真实界面目标就绪并经过两个动画帧，不包含随后采样进程内存的时间；不是 p95、全部 4800 文本完成绘制时间或长期稳定性结论。小图为 4 个顶层对象和 1 个子主题，局部编辑会新增一个形状。

| 操作 | 小图（ms） | 4800 节点（ms） |
|---|---:|---:|
| 导入 | 921.5 | 4090.3 |
| 重开 | 53.1 | 3108.8 |
| MCP 局部编辑 | 40.7 | 595.2 |
| 真实指针拖动 | 67.0 | 1571.3 |
| 撤销 | 41.3 | 251.1 |
| 保存 | 40.7 | 202.7 |
| 关闭文档 | 62.0 | 256.3 |

重开后小图工作集 460.8 MiB、私有内存 200.0 MiB；4800 节点工作集 **1641.1 MiB**、私有内存 **1406.8 MiB**、JS 已用堆约 **387.2 MiB**。进程口径为应用及其后代 WebView2，排除观察 Node；未强制 GC。大图可完成操作但拖动和内存偏高，**性能优化未完成**，本次不作无泄漏结论。

证据位于 `docs/audit/whiteboard-desktop-20261112/`：`delivery-result.json` 汇总版本、校验及源码/EXE SHA256，`results.json` 保留逐项结果/耗时/进程内存；`verified-*.json`、`verified-crash.json` 保留进程/数据库身份和崩溃前检查点。`01-mixed-native.png`、`02-mcp-export.png`、`02b-readonly-trash.png`、`03-large-4800.png`、`04-restart.png`、`04b-small-dark.png`、`05-crash-recovered.png` 是真实截图，`png-pixels.json` 与 `mcp-export-receipt.json` 保留真实发布和像素检查。

中间失败与旧轮次以 `failure-*.json`、`*-prior-*.json/log` 保留，不并入本轮通过数。最终浏览器日志 `docs/audit/whiteboard-browser-latest.log` 指向 **21 项通过**；`whiteboard-negative-control.log` 与 `whiteboard-contrast-negative.log` 均在指定验收断言失败，证明检查能发现破坏。

## 独立桌面复现

需要既有 Node/Rust/WebView2 环境、Python Pillow 和 Playwright 1.56.1（审计运行时在 `docs/audit/browser-runtime/node_modules`；不增加应用运行依赖）。创建独立输出目录和 appId 后构建，禁止使用默认 appId；无需安装或生成安装包：

```powershell
$boardRun = [guid]::NewGuid().ToString('N')
$boardOut = Join-Path (Get-Location) ('docs/audit/whiteboard-' + $boardRun)
New-Item -ItemType Directory -Path $boardOut | Out-Null
@{ identifier = 'com.mosaicmind.releasesmoke.whiteboard.' + $boardRun; productName = 'MosaicMind Whiteboard Verification' } | ConvertTo-Json | Set-Content -LiteralPath (Join-Path $boardOut 'tauri-isolated.json') -Encoding utf8
$boardOldTarget = $env:CARGO_TARGET_DIR
try {
  $env:CARGO_TARGET_DIR = Join-Path $boardOut 'target'
  npx tauri build --no-bundle --config (Join-Path $boardOut 'tauri-isolated.json')
  if ($LASTEXITCODE -ne 0) { throw 'Isolated build failed' }
} finally { $env:CARGO_TARGET_DIR = $boardOldTarget }
node scripts/check-whiteboard-desktop.mjs $boardOut
```

脚本读取配置、核对当前生产 bundle；系统文件选择 fixture 仅在独立白板测试身份下生效，合成读写不进入真实库。强制崩溃仅发生在已核验 PID/EXE/StartTime/appId/数据库之后，证据先落盘。

## 仍需验收

真实系统中文 IME 候选窗/多种输入法、读屏、真实模型完整会话和所有授权撤销时序尚未覆盖；composition 合成事件不能替代系统 IME。跨进程崩溃后的文件发布续办仍有边界，不称全恢复。导入准备后如果原生资源关联失败，已创建的新副本和已授权资源保留供检查，不覆盖原文档；尚无跨失败导入的整批资源撤销向导。4800 节点图可完成真实编辑保存，但拖动和工作集偏高，不能登记性能优化完成。正式发布验收仍沿 STATUS 的既有阻断。
