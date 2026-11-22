# 当前状态

**0.1.1 · Windows · 暂不可发布。** 当前代码基于 Tauri 2、React 19、TypeScript 7 和 SQLite；当前注册迁移至 0023。工程、隔离桌面、SDK 与正式人工/真实模型验收分别计，不互相替代。

## 已可使用

| 能力 | 当前范围与详情 |
|---|---|
| Markdown | 固定 Cherry/CodeMirror，源码/分栏/即时/阅读四种模式，标准与兼容输入共用历史。已有 [Cherry 源码查找浮层（全字、多选、正则）](verification/markdown-source-search.md)、[空行工具栏、围栏语言／斜杠／标点候选](verification/markdown-writing-assist-w04.md)、[打字机视口](verification/markdown-typewriter-w05.md)、[源码／分栏左侧标题折叠](verification/markdown-source-fold-default.md)、[段落拖动重排与单段引用转换](verification/markdown-block-handle-w07.md)、[粘贴后切换格式](verification/markdown-paste-format-switch.md)、[按尺寸新建表格](verification/markdown-table-size.md)、[分栏单元格原位编辑与视觉换行](verification/markdown-table-cell-inline.md)、[分栏列表文字原位编辑](verification/markdown-list-inline.md)、[长代码块折叠](verification/markdown-preview-code-fold.md)、[代码围栏切换语言](verification/markdown-preview-code-language.md)、[分栏代码正文实时编辑](verification/markdown-preview-code-body.md)、[脚注原地预览](verification/markdown-preview-footnotes.md)、[整篇富文本复制](verification/markdown-rich-copy.md)、顶层 GFM 表格、[Mermaid 图表内预览／源码](verification/markdown-mermaid-tabs.md)、受管图片显示调整和多格式快照导出（含 Windows [可检索 PDF](verification/markdown-conversion-export.md)）。旧 TipTap 可读写；显式有损确认后可新建 Markdown 副本。[编辑与验收](verification/README.md#markdown-与工作台) |
| 工作台 | [多文档标签](verification/document-tabs.md)、最近文档、同项目移动/重命名、关闭不删除、可靠草稿副本。左侧目录、细条及书签，专注写作、阅读预设、命令面板、自动配色和可调柔光玻璃。配色只覆盖已注册角色，数学等保留原色。[工作台 UI](verification/ui-workbench.md)、[配色接入](verification/image-theme-integration.md) |
| 文件与恢复 | [Windows 打开 Markdown 与预检](verification/markdown-open-preflight.md)、原文/文档包、受管资源、检查点、历史恢复。项目使用 v5 流式备份（读取兼容 v1–v4），包含已提交笔记、导图、白板、历史、资源和书签；不备份完整未提交草稿会话。[恢复与备份约束](CONTRACTS.md) |
| 独立思维导图 | 主题树和自由主题、布局、关系、导入导出、搜索、版本恢复及每图撤销。保持独立格式与保存链。[导图](verification/mindmap.md) |
| 图示白板 | 固定 Drawnix，独立文档/回收站、宿主 CAS 保存与检查点、受管图片和 `.drawnix`/PNG。旧 Markdown 和独立导图不自动转换。[白板](verification/whiteboards.md) |
| AI/知识 | 素材提取、OCR/转写 Provider、schema 校验与人工审核，生成有证据的实体、关系、时间线和画布。云端外发须确认，密钥持久化于系统凭据库；现有 Provider 仍将密钥读回 renderer，G-mini 未落地。 |
| AI/MCP | 默认关闭，实例专属 named pipe 与同 EXE bridge。已覆盖部分笔记/导图/白板、导出/持久任务及 Markdown 编辑与工作台动作。当前 **537 动作、203 项部分接入、严格完成 0**；独立版本扩展不改冻结 v1。[接入与验证](mcp/verification.md)、[覆盖矩阵](mcp/capabilities.csv) |

## 最近验证与已知限制

- **Markdown 写作栏**：生产工作台默认使用新版入口，沿用原编辑会话和保存协议。文档页的常驻检视器已取消，「文件 → 文档详情」保留版本、保存状态和来源。用途分组的图示缩略预览、窄栏排版及键盘退回见[写作栏专项](verification/markdown-writing-prototype.md)；真人发现性、真实中文候选、读屏和物理 DPI 仍待验。

- **11 月 19 日文件互操作**：隔离 Win11 VM 已验证实际 Explorer 候选、冷/热打开、显式导入与单版本卸载；已有显式默认应用的保持和跨版本升级未验。[证据与边界](verification/markdown-open-preflight.md)
- **11 月 18 日工作台**：分栏焦点、细条、专注模式、章节路径、预设和命令面板的检查范围见[工作台专项](verification/ui-workbench.md)；不代表正式发布通过。
- **11 月 17 日外观**：产品配色已验证四模式/双输入、真实像素和冻结负例、隔离桌面选图/重启和 SDK；字形柔光、复杂材质等尚不全覆盖。玻璃范围、有效负例及不同轮次的桌面边界见[玻璃专项](verification/adaptive-glass.md)，导航见[快速导航](verification/quick-navigation.md)。产品子集与研究实验不混记。
- **正文/绘制**：D43 生产接入已落地，仍是进行中；嵌套/合并表格、真人 IME 等未完成。混合绘制取代全 SVG 实验。受控生产 A/B 中 100k 输入 P95 < 50 ms、1 MiB 热打开 < 2 s；1 MiB 多段输入仍明显延迟，1000 实体图谱有分页限制。见[Cherry 子系统](verification/cherry-document-subsystem.md)和[绘制性能](verification/rendering-performance.md)。
- **Markdown 工作台**：四模式统一入口、阅读内查找、代码复制、分栏链接就地操作，以及光标处表格/受管图片入口已接入；链接写入沿原文事务和撤销。范围及待验见[对象与阅读专项](verification/markdown-object-actions.md)。可从顶层 GFM 表格预览并插入独立 Mermaid 数据快照，详见[表格生成图表](verification/markdown-table-chart.md)。受管图片[分栏拖宽](verification/markdown-image-adjustment.md)只改显示宽度，一次撤销，不改原图。[替换受管图片引用](verification/markdown-image-replacement.md)仅改选中一处，须原生选图与人工确认。[图片裁剪](verification/markdown-image-crop.md)生成新的受管 PNG，仅替换当前引用。Mermaid 支持[放大与返回源码](verification/markdown-mermaid-viewer.md)，不改草稿。分栏和阅读支持逐式[复制 LaTeX／MathML、下载 PNG／JPG](verification/markdown-formula-copy.md)，不改正文。源码与分栏的[选区浮条](verification/markdown-selection-toolbar.md)支持标准和兼容输入；Alt+F10 进入，Esc 回焦。分栏可[勾选任务](verification/markdown-preview-tasks.md)，阅读仍只读。分栏顶层 GFM 表格可[就地增删行列和对齐](verification/markdown-visual-tables.md#分栏行列操作t01)；原面板仍支持[按列暂存排序](verification/markdown-table-sort.md)和[多格粘贴](verification/markdown-table-paste.md)。分栏表格可通过拖动或菜单[手动移动数据行与列](verification/markdown-table-move.md)。分栏预览和阅读可启用[标题编号](verification/markdown-preview-heading-numbers.md)，不写正文。
- **导图长稳**：多关系拖动仍超 200 ms；自然长稳中 Tauri 私有内存增长约 63 MiB 未归因，原关闭超时根因未定。见[导图续测](verification/mindmap-performance.md#mindmap-desktop-performance-continuation)。

- **手机宽度预览**：分栏／阅读右侧手机按钮，在原预览窗格切换[375px 画布](verification/markdown-mobile-preview.md)；窄窗限宽，保留阅读位置，不写正文或偏好；隔离 Windows／重启已验。
- **历史比较**：选定修订可与点击时的已保存或草稿快照[逐行比较](verification/markdown-history-diff.md)，显示增删行数，超预算回退精确字符差异。浏览器和隔离 Windows／重启已验；保存、恢复、授权边界不变。

各轮通过、失败和复现只在[验收索引](verification/README.md)及[旧结果摘要](verification/status-validation-2026-11.md)维护。

## 发布阻断与下一步

T14 冻结矩阵 54 项（40 通过、1 失败、13 待验），原失败 G01 已在后续通过显式有损确认并新建 Markdown 副本解决；原记录不改写，整体阻断仍在。

- 待人工：微软拼音/百度候选窗、系统位图/大文本粘贴、资源拖放、附件另存、完整键盘、真实读屏和 125%/150% 物理 DPI。ACL/磁盘满、断电和安装/0.1.0→0.1.1 升级/卸载保留需独立环境；不在现用账户替代。详见[人工验收](verification/manual-acceptance.md)。
- 待产品级 AI：补真实模型会话、稳定 endpoint/签名等接入边界；SDK discovery、工具直调或兼容宿主配置不能当模型闭环。

## 改进优先级与实施入口

| 优先级 | 下一步 |
|---|---|
| P0 可靠性 | [D02](verification/d02-startup.md) 已取消，不重启；[D03](verification/d03-native.md) 旧原生故障未复现、暂缓且未验收；[D04](verification/d04-close.md) 分域关闭尝试的隔离桌面验收；[D05–D07](DEVELOPMENT_PLAN.r0.md#d05) 素材提交和恢复事务。 |
| P0 验收 | [D08–D11](DEVELOPMENT_PLAN.r0.md#d08)：真实模型、关闭/自然内存归因和系统人工验收；未满足隔离条件不放行。 |
| P1 官方 AI | [D12](DEVELOPMENT_PLAN.r1a.md#d12) 先做真实云端和 localhost 验证，再做 [G-mini](DEVELOPMENT_PLAN.r1a.md#d15) 与 [R1-A](ai/R1A_SPEC.md)，不启动通用平台。 |
| 后续 | [D27–D30](DEVELOPMENT_PLAN.product.md#d27) 知识查询/可携带性；[D31–D34](DEVELOPMENT_PLAN.product.md#d31) 按动作补工具注册及宿主验证；其他能力按真实需求立项。 |

精确任务状态、依赖及证据以[台账](development-tasks.json)为准；代码差距及取舍见[架构评审](ARCHITECTURE_PLAN.md#2-当前架构证据与缺口)。
