# 当前状态

**0.1.1 · Windows · 暂不可发布。** 当前代码基于 Tauri 2、React 19、TypeScript 7 和 SQLite；当前注册迁移至 0023。工程、隔离桌面、SDK 与正式人工/真实模型验收分别计，不互相替代。

## 已可使用

| 能力 | 当前范围与详情 |
|---|---|
| Markdown | Cherry／CodeMirror 的源码、分栏、即时编辑和阅读四模式；标准与兼容输入共用历史。覆盖写作辅助、就地编辑、阅读和多格式快照导出。旧 TipTap 可读写；显式有损确认后可新建 Markdown 副本。细项见 [Markdown 与工作台](verification/README.md#markdown-与工作台)。 |
| 工作台 | [多文档标签](verification/document-tabs.md)、最近文档、同项目移动/重命名、关闭不删除、可靠草稿副本。左侧目录、细条及书签，专注写作、阅读预设、命令面板、自动配色和可调柔光玻璃。配色只覆盖已注册角色，数学等保留原色。[工作台 UI](verification/ui-workbench.md)、[配色接入](verification/image-theme-integration.md) |
| 文件与恢复 | [Windows 打开 Markdown 与预检](verification/markdown-open-preflight.md)、原文/文档包、受管资源、检查点、历史恢复。项目使用 v5 流式备份（读取兼容 v1–v4），包含已提交笔记、导图、白板、历史、资源和书签；不备份完整未提交草稿会话。[恢复与备份约束](CONTRACTS.md) |
| 独立思维导图 | 主题树和自由主题、布局、关系、导入导出、搜索、版本恢复及每图撤销。保持独立格式与保存链。[导图](verification/mindmap.md) |
| 图示白板 | 固定 Drawnix，独立文档/回收站、宿主 CAS 保存与检查点、受管图片和 `.drawnix`/PNG。旧 Markdown 和独立导图不自动转换。[白板](verification/whiteboards.md) |
| AI/知识 | 素材提取、OCR/转写 Provider、schema 校验与人工审核，生成有证据的实体、关系、时间线和画布。云端外发须确认，密钥持久化于系统凭据库；现有 Provider 仍将密钥读回 renderer，G-mini 未落地。 |
| AI/MCP | 默认关闭，实例专属 named pipe 与同 EXE bridge。已覆盖部分笔记/导图/白板、导出/持久任务及 Markdown 编辑与工作台动作。独立版本扩展不改冻结 v1；动作级覆盖与计数查[能力矩阵及校验入口](mcp/verification.md#当前入口)。 |

## 最近验证与已知限制

- **细砂玻璃**：在「页面与阅读 → 阅读增强」选用，与柔光玻璃互斥；颗粒滑杆支持 3×3 至 15×15，仅处理本机背景。默认与现有偏好不变。[范围与验收](verification/grain-glass.md)。

- **快捷键录入**：自定义面板支持录入 `Ctrl+Shift+Y` 和 `Alt+1` 至 `Alt+4`（后者不占 Apple 平台 Option 输入），不改变默认键位。[Shift+Y](verification/markdown-shortcuts.md#录入原版实测组合)／[Alt 数字键](verification/markdown-alt-shortcuts.md)。

- **图片或附件快捷键**：可按需绑定，默认未绑定。只打开现有受管资源流程；选择文件不会替换正文。[范围与验收](verification/markdown-resource-shortcut.md)。

- **写作工具栏显隐**：在「页面与阅读 → 更多编辑选项」或命令面板切换。只收起格式和插入工具，保留查找、模式切换与选区浮条；不写正文或偏好。[范围与验收](verification/markdown-writing-toolbar.md)。

- **插入链接模板**：在自定义快捷键中按需绑定，选中文本后可立即插入 Cherry 式链接模板；默认未绑定，工具栏链接仍需确认地址。[行为与验收](verification/markdown-shortcuts.md#插入链接模板)。

- **重复查找**：源码／分栏正文用 `Ctrl+G` 或 `F3` 到下一处，用 `Ctrl+Shift+G` 或 `Shift+F3` 到上一处。两种输入可用；无查询词时打开现有查找浮层，不改正文。[范围与验收](verification/markdown-source-search.md#2026-11-27-重复查找)。

- **分栏预览对应块高亮**：在左侧源码中用键盘移动光标，右侧短暂标记对应块，标准及兼容输入可用；不滚动预览或修改正文。[范围与验收](verification/markdown-preview-source-highlight.md)。

- **源码跳行**：源码或分栏左侧使用 `Ctrl+Alt+G`，支持绝对行列、相对行及百分比；兼容输入可用，操作不写正文。[操作与验收](verification/markdown-go-to-line.md)。

- **多选区编辑**：标准输入的源码和分栏左侧可用 `Ctrl+D` 逐处选中同文、`Ctrl+Shift+L` 在逻辑行末尾放置光标，或用 `Alt` 拖动逐行框选；兼容输入仍只有一个原生选区。[连续选中同文](verification/markdown-next-occurrence.md) · [按行拆分](verification/markdown-split-line-cursors.md) · [鼠标多选区](verification/markdown-mouse-selections.md)。

- **全角符号转半角**：源码／分栏标准输入支持 Cherry 逐字标记和 Ctrl 单击，两种输入均可用命令面板转换一个选中的符号；编辑可一次撤销。[范围与验收](verification/markdown-half-width.md)。

- **外链 MP4**：分栏／阅读识别独立 Cherry 视频段落；只在用户审阅确认后加载 ≤8 MiB 的公网 HTTPS 直链，不加载远程封面，不写正文。[范围与验收](verification/markdown-external-video.md)。

- **便携公式 SVG**：分栏／阅读可下载 `formula.svg` 或复制同一份源码；支持的中文标注已转路径，不依赖接收端字体，缺字显式拒绝。KaTeX 预览和原 LaTeX 出口不变。[专项与验收](verification/markdown-formula-svg.md)。

- **表格联动制图**：雷达与热力已接入写作栏，由上方源表实时派生，保留 SVG 下载；地图接受本地或显式确认的 HTTPS GeoJSON，普通预览不自动联网。[地图验收与限制](verification/markdown-table-map.md)。[验收与边界](verification/markdown-table-matrix.md)

- **编辑器配色**：`Aa` 为 Cherry 选区文字／底色；左侧齿轮进入整页底板和主题；页面图片、文字衬底、柔光玻璃与文字柔光留在写作栏「页面与阅读」。工程、浏览器与待验边界见[配色专项](verification/editor-colors.md)。

- **外部 `.md`**：独立原文件窗口显式写回；文件身份和字节校验拒绝外部冲突，草稿与未决写入保存在私有恢复区。原有导入副本不变。见[规则与验收](verification/external-markdown-save.md)。

- **复杂表格**：可写分栏支持引用／脚注就地改单格，GFM 原网格与可逆合并布局分离；显式 TAPD 子集转换和版式/平铺导出。验证范围和待验见[专项](verification/markdown-complex-tables.md)。

- **Markdown 写作栏**：生产工作台默认使用新版入口，沿用原编辑会话和保存协议。文档页的常驻检视器已取消，「文件 → 文档详情」保留版本、保存状态和来源。用途分组的图示缩略预览、窄栏排版及键盘退回见[写作栏专项](verification/markdown-writing-prototype.md)；真人发现性、真实中文候选、读屏和物理 DPI 仍待验。

- **11 月 19 日文件互操作**：隔离 Win11 VM 已验证实际 Explorer 候选、冷/热打开、显式导入与单版本卸载；已有显式默认应用的保持和跨版本升级未验。[证据与边界](verification/markdown-open-preflight.md)
- **11 月 18 日工作台**：分栏焦点、细条、专注模式、章节路径、预设和命令面板的检查范围见[工作台专项](verification/ui-workbench.md)；不代表正式发布通过。
- **11 月 17 日外观**：产品配色已验证四模式/双输入、真实像素和冻结负例、隔离桌面选图/重启和 SDK；字形柔光、复杂材质等尚不全覆盖。玻璃范围、有效负例及不同轮次的桌面边界见[玻璃专项](verification/adaptive-glass.md)，导航见[快速导航](verification/quick-navigation.md)。产品子集与研究实验不混记。
- **正文/绘制**：D43 生产接入已落地，仍是进行中；任意嵌套容器的结构编辑、真人 IME 等未完成。混合绘制取代全 SVG 实验。受控生产 A/B 中 100k 输入 P95 < 50 ms、1 MiB 热打开 < 2 s；1 MiB 多段输入仍明显延迟，1000 实体图谱有分页限制。见[Cherry 子系统](verification/cherry-document-subsystem.md)和[绘制性能](verification/rendering-performance.md)。
- **Cherry 对标**：源码／分栏支持[标题和源码块折叠](verification/markdown-block-fold-and-details.md)，分栏／阅读支持[正文可折叠详情](verification/markdown-block-fold-and-details.md)、[正文选项卡](verification/markdown-body-tabs.md)、[多列排版](verification/markdown-body-columns.md)和[图片浮动绕排](verification/markdown-image-float.md)。另有[当前行聚焦](verification/markdown-line-focus.md)、[格式命令快捷键重绑](verification/markdown-shortcuts.md)、[源码光标行列号](verification/markdown-cursor-position.md)、[全文结构统计](verification/markdown-structure-stats.md)和[按原表审阅刷新图表快照](verification/markdown-table-chart-refresh.md)。Mermaid [预览／源码页签](verification/markdown-mermaid-tabs.md)不写正文；[持久布局](verification/markdown-mermaid-layout.md)可独立写入宽度、高度及对齐。其他对象能力与验证边界见[验收索引](verification/README.md#markdown-与工作台)。
- **导图长稳**：多关系拖动仍超 200 ms；自然长稳中 Tauri 私有内存增长约 63 MiB 未归因，原关闭超时根因未定。见[导图续测](verification/mindmap-performance.md#mindmap-desktop-performance-continuation)。

- **手机宽度预览**：分栏／阅读右侧手机按钮，在原预览窗格切换[375px 画布](verification/markdown-mobile-preview.md)；窄窗限宽，保留阅读位置，不写正文或偏好；隔离 Windows／重启已验。
- **历史比较**：选定修订可与点击时的已保存或草稿快照[逐行比较](verification/markdown-history-diff.md)，显示增删行数，超预算回退精确字符差异。浏览器和隔离 Windows／重启已验；保存、恢复、授权边界不变。

各轮结果与复现以[验收索引](verification/README.md)指向的专项为准；[旧结果摘要](verification/status-validation-2026-11.md)仅保留历史口径。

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
