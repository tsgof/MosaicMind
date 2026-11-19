# 当前状态（文档核对：2026-11-18）

版本 0.1.1，Windows/Tauri 2 + React 19 + TypeScript 7 + SQLite。**T14 正式桌面验收：暂不可发布。** 既有正式桌面/人工验收阻断未解除。本页只维护当前结论；历史轮次、证据与复现见[验收索引](verification/README.md)。

## 已有能力

- Markdown：源码/分栏/即时编辑/阅读预览、查找替换、目录与设置；顶层 GFM 可视表格，以及受管图片宽度/对齐/重置/删除引用，共用原文事务与一次撤销；600 ms 自动保存已应用正文。支持 Word／网页 HTML 富内容粘贴与纯文本快捷键，图片占位并沿原资源入口确认。支持快照转换导出 HTML、RTF、TeX、MediaWiki、reST、Textile、OPML、DOCX、PDF、PNG、EPUB；ODT 未支持，PDF 为不可检索的栅格页，转换导出不自动读取受管/远程图片。标准与 textarea 兼容输入共用历史，保留真实 IME 原生路径；旧 TipTap 可读写，明确有损确认后可新建 Markdown 副本。
- 工作台：项目文档选择、最近 10 项、重命名/同项目移动、关闭不删除、固定草稿可靠副本；原生窗口、深浅主题与小屏抽屉。
- 文件与恢复：Markdown 导入、受管图片/附件、原文/独立文档包导出、检查点与崩溃恢复、已保存版本；v5 流式备份包含已提交笔记/导图/白板、保留历史和文档书签，兼容 v1–v4；书签可含草稿定位片段，不备份完整未提交草稿会话。
- 独立导图：主题树/自由主题、备注/折叠、三种布局、画布/虚拟大纲、结构拖放、键盘、系统剪贴板、撤销/保存/恢复、样式与背景、跨分支关系、六种导入导出格式、真实预览与可读 PDF 分页；Ctrl+F 图内搜索、只读历史预览与确认后恢复为新 revision。规则见[导图](verification/mindmap.md)，搜索/历史/备份专项见验收索引。
- AI/知识：素材提取、OCR/转写 Provider、schema 校验与人工审核；实体/关系/证据、多视图、时间线、画布。云端须配置并明确确认上传范围，密钥持久化于系统凭据库；现有 Provider 仍读回 renderer，G-mini 原生认证边界尚未实现。
- **Markdown 工作台**：四模式统一入口、阅读内查找、代码复制、分栏链接就地操作，以及光标处表格/受管图片入口已接入；链接写入沿原文事务和撤销。范围及待验见[对象与阅读专项](verification/markdown-object-actions.md)。
- AI/MCP：默认关闭，实例专属 named pipe + 同 EXE bridge，共用类型化应用接口与原领域事务；笔记/导图核心、可信源导出、持久任务与确认续办部分贯通。当前 **479 动作、168 项部分接入、45 工具，严格完成 0**；独立 Markdown 格式/颜色/背景/底板/柔光工具、`markdown_reading_enhancement_v2/v3`、表格及图片查询/修改工具、自动目录查询/插入工具，以及 `markdown_navigation_v1`、`markdown_reading_preset_v1`，既有 v1 契约不变；SDK 与真实模型会话分别验收。迁移至 0022，后续只能追加 0023+。

- 图示白板：真实 Drawnix 编辑器、独立文档/回收站、宿主 CAS 保存与检查点、受管 PNG/JPEG、`.drawnix` 和 PNG、v4 已保存白板备份、独立 whiteboards_v1。旧独立导图/Markdown 不转换。实际通过项、性能与人工/模型待验见[白板专项](verification/whiteboards.md)。

## 最新验证与限制

- **Markdown 写作栏候选**：已接入同一实际编辑器做[合成笔记对照](verification/markdown-writing-prototype.md)。已补用途分组的图示缩略预览、窄栏排版和菜单退回焦点。不替换生产默认；真人发现性、独立桌面和辅助技术验收仍待完成。
- 2026-11-18 工作台：分栏焦点、细条前景辨识、专注写作、章节路径、浅/深实色预设和命令面板。范围、自动验收与人工边界见[工作台 UI 专项](verification/ui-workbench.md)，不解除正式发布阻断。

- 2026-11-17 图片/指定主题自动配色：固定MCU 0.4.0的确定性U4/连续彩度、窗口语义token与Markdown H4前景接入；外观提供自动/主题色、计算取消重试，独立 `image_theme_v1` 沿原授权/CAS/回执。四模式/双输入浏览器23项、背景像素对照及冻结负例、独立Release系统选图/SDK13项/正常重启通过。未准确适配材质与数学/独立画布等保留原色并披露；真人IME/DPI/读屏/完整模型及发布阻断保持，见[配色接入验收](verification/image-theme-integration.md)。

- 2026-11-17 正文外侧留白按可用高度和每窗格宽度自适应，顶部12–48px、底部8–32px、左右8–32px；正文宽度设置保留。浏览器129项、相关16项测试与构建通过，固定留白负例被拒绝；本轮桌面布局仍待验，见[玻璃专项](verification/adaptive-glass.md)。

- 2026-11-17 玻璃清晰度：新增0–100滑杆，默认50保留自动基准，正文对比度仍自动保护；独立 `markdown_glass_clarity_v1` 不扩写旧契约。前端1242项、浏览器106项、隔离桌面/SDK/正常重启通过；原选图失败及重试保留证据，见[玻璃专项](verification/adaptive-glass.md)。

- 2026-11-17 玻璃视觉调整：移除 Markdown 标题输入栏/标题玻璃带，仅保留圆角正文矩形，上方留背景；工作区重命名保留。浏览器重新通过 98 项，直角负例被拒绝；本轮桌面未重跑，见[玻璃专项](verification/adaptive-glass.md)。

- 2026-11-16 正文自适应柔光玻璃：主动开启时推荐、旧偏好保留，独立 v3 与旧契约 conflict 兼容；产品浏览器 98 项、旧效果回归179项、隔离桌面/SDK/正常重启和工程验证通过。独立实验不作为正式编辑器证据；真人 IME、物理 DPI、真实模型与长时性能仍待验，见[玻璃专项](verification/adaptive-glass.md)。

- 2026-11-16 文档左侧快速导航：四模式/双输入、标题与段落分组、悬停纯文本摘要、显式定位/短暂高亮、独立持久书签及共享 AI/MCP handler；目录合并到左侧，移除右侧目录，邻近短线渐变拉长/变色，按数量限定粗细与 10–22px 间距，悬停长度 12→26px。浏览器、独立桌面重启、真实 SDK、失效位置负例及工程结果见[快速导航专项](verification/quick-navigation.md)。真人 IME、读屏、物理 DPI、真实模型会话仍待验，原发布阻断保持。

- 2026-11-14 绘制收敛：取消全量SVG目标，按实际收益选择技术。正文/预览/源码/历史证据/表单/日期恢复原生绘制，移除字形镜像、选区/组合态投影、通用frame观察及滚轮接管；保留图标、导图形状/连线、知识图谱和有价值的图形状态。起始38项实验逐项处置，受控A/B与实际验证见[收敛清单](verification/rendering-convergence.md)、[性能数据](verification/rendering-performance.md)。1MiB多段输入仍明显延迟，1000实体图谱遇既有分页schema限制；真人IME/读屏和发布阻断保留。

较早轮次的原始结论、失败与验证入口见[2026-11验证明细](verification/status-validation-2026-11.md)。

- D43 已切换固定 Apache-2.0 Cherry Editor/CM6Adapter 生产入口；原文、会话、保存回执、journal、历史与附件链路已贯通。初始工程/桌面验证和 SDK/Codex 52 项、Harness 缺环境的边界见 [Cherry 子系统](verification/cherry-document-subsystem.md)；顶层可视表格和受管图片显示尺寸/对齐已增量接入，嵌套/合并表格、原图替换/裁剪、本轮性能、真实 IME 等仍待完成，台账保持 in_progress。
- 2026-11-05 D03：独立 TEMP 下两个原失败用例各单跑通过，Rust lib 默认并发 102/102；本轮 Full 11 项命令退出码均为 0。历史 TEMP 拒绝、文件占用和发布权限错误未重现，根因未确认；按用户决定暂缓，未验收，详见 [D03 验证](verification/d03-native.md)。
- 2026-11-05 D04 进行中：关闭时独立启动视图、正文及其他保护，汇总已完成的失败；隔离桌面验收尚待完成，详见 [D04 验证](verification/d04-close.md)。
- D02 已于 2026-11-05 按用户决定取消，历史根因未确认；[取消结论与证据](verification/d02-startup.md)保留，不重启专项。MCP 既有 SDK/宿主 discovery 和工具直调不等于真实模型会话通过；真实模型会话、稳定 endpoint 定位、签名核验及未接入能力仍有限制。
- 2026-11-06 Markdown 格式转换样本经独立 Edge 检查 12 种格式全部生成；PDF 两页与 PNG 长图实际渲染均有可见内容，修复 DOCX/EPUB 浏览器路径及 PDF 标题孤行。桌面原生选址/发布及 Word/EPUB 阅读器人工打开仍待验，详见 [格式转换验收](verification/markdown-conversion-export.md)。
- 2026-11-06 Markdown 扩展渲染：即时预览与 HTML/EPUB/PDF/PNG 支持 KaTeX、五类 GFM Alerts、双向脚注和 Mermaid；导出宽表格改为内容自适应。安全约束、限制与 Edge 实渲染证据见 [格式转换验收](verification/markdown-conversion-export.md)。DOCX/其他纯文本格式不宣称支持图表/数学结构。
- 导图性能最终 4800 节点确认文字 156 ms、新增 p95 231 ms、拖动 287 ms；多关系拖动 248 ms 仍超 200 ms。同一隔离 Release 自然长稳 30 分 9 秒/87 次开关，JS 178→186 MiB、renderer 私有内存 506→510 MiB，正常关闭 1.59 秒。Tauri 自然私有内存增长约 63 MiB 尚未归因，原长稳关闭超时根因仍未定，不能宣称无泄漏。见[性能续测](verification/mindmap-performance.md#mindmap-desktop-performance-continuation)。
- Markdown 当前 Cherry/CM 标准与兼容路径已做同机生产 A/B：100k 输入 P95 均低于原50ms门槛，1MiB热打开均低于2000ms；1MiB多段输入仍明显延迟。样本与全部操作见[本轮性能](verification/rendering-performance.md)，旧轮次数字不作本轮结果。

## 发布阻断与下一步

原 T14 冻结矩阵 54 项：40 通过、1 失败、13 待验。原失败 G01 已由有损确认后新建真实 Markdown 副本解决，原矩阵不改写；整体阻断保留。

待验：微软拼音、百度候选窗完整矩阵、系统位图/100k/1 MiB 粘贴、真实资源拖放、附件原生另存、OS 磁盘满/ACL、断电、125%/150% 物理 DPI、完整键盘、真实读屏、干净安装、真实 0.1.0→0.1.1 升级及卸载重装数据保留。用户确认无隔离账户/VM，安装三项不得在现用账户补做，见[人工验收](verification/manual-acceptance.md)。

## 改进优先级与实施入口

以下关联现有任务卡，不新增第二份台账；均为待改进项，不因文档整理标为完成。

| 优先级 | 核实的缺口与下一步 | 原任务 |
|---|---|---|
| P0 | 原生测试环境与资源释放暂缓；启动阶段诊断和重试清理已在 D01 验证 | [D03](DEVELOPMENT_PLAN.md#d03) |
| P0 | D04 关闭独立尝试待桌面验收；素材文件发布和两次数据库登记不构成一个可恢复提交，须经合成数据验证 | [D04](DEVELOPMENT_PLAN.md#d04)、[D05–D07](DEVELOPMENT_PLAN.md#d05) |
| P0 | 补 MCP 阶段 1 真实会话、关闭超时/自然内存归因与人工系统验收；缺隔离环境继续阻断发布 | [D08–D11](DEVELOPMENT_PLAN.md#d08) |
| P1 | 真实传输验证后实现 G-mini，并迁移现有 Provider；凭据安全存储与不返 renderer 是不同验收项 | [D12](DEVELOPMENT_PLAN.md#d12)、[D15](DEVELOPMENT_PLAN.md#d15) |
| 后续 | 知识查询分页/时间线 N+1、知识数据可携带性，以及搜索/历史/备份局部适配器的正式注册与宿主验证分别补齐 | [D27–D30](DEVELOPMENT_PLAN.md#d27)、[D31–D34](DEVELOPMENT_PLAN.md#d31) |

具体代码证据与设计取舍见[架构评审](ARCHITECTURE_PLAN.overview.md#2-当前架构证据与缺口)。Markdown 结构导图、节点图片附件、边界/概要及来源关联另立任务，见 [PRODUCT](PRODUCT.md)。
