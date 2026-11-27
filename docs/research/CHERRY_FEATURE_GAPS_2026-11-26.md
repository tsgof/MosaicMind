# Cherry Markdown 功能差距复核

2026-11-26。对照上游固定提交 `3a5868d51ce28634cafbf4259e4ff6e3eb36fb57`（基础库 0.11.13、桌面端 0.5.3、独立 Milkdown 0.0.2）与 MosaicMind 当前生产代码。不把 vendor 中存在但未注册的代码或可选插件算作默认能力。

## 优先考虑

点选公式模板和单图装饰已接入，验收范围见[公式模板](../verification/markdown-formula-template.md)和[单图装饰](../verification/markdown-image-decoration.md)。表格连续键盘编辑已按批准的[宿主适配](../verification/markdown-table-cell-inline.md#连续键盘编辑)接入；本表保留调研时的差距。

| 功能 | Cherry 实现 | MosaicMind 差距 |
|---|---|---|
| 点选公式模板 | `toolbars/BubbleFormula.js` 按类别展示分式、矩阵等式样，点选插入对应 LaTeX。 | [写作菜单](../../src/editor/cherry/writingFormats.ts)能插入行内／独立公式，[公式浮层](../../src/editor/FormulaCopyTrigger.tsx)能输出已有公式，但没有按式样选结构的面板。 |
| 单图边框、阴影、圆角 | `utils/imgToolHandler.js` 提供独立开关，`toolbars/PreviewerBubble.js` 写回图片引用，不改图片本体。 | 已有拖宽、对齐、绕排、裁剪、替换和灯箱；[图片展示模型](../../src/domain/markdownImagePresentation.ts)只保存宽度和对齐。 |
| 表格连续键盘编辑 | 独立 Milkdown 的 `e2e/table-editing.spec.ts` 覆盖 Tab／Shift+Tab 切相邻格，以及鼠标点击定位格内光标。 | [分栏单格编辑](../../src/editor/PreviewInlineTableCell.tsx)支持就地编辑、换行和显式应用，但没有连续跨格路径。这不是基础库默认功能。 |

原建议顺序：**公式模板 → 单图装饰 → 表格连续编辑**。第三项的[上游实测与宿主差异对照](CHERRY_TABLE_KEYBOARD_BASELINE.md)已完成，按批准方案接入；Tab 切格不提交正文。

下一批范围：**联动雷达图、热力图、地图**。已补验[原版雷达](CHERRY_ADVANCED_TABLE_CHART_BASELINE.md#雷达图补验与待确认范围)与[热力和地图](CHERRY_ADVANCED_TABLE_CHART_BASELINE.md#热力图和地图补验与待确认范围)的关键操作及实际 SVG 下载。用户已确认实施。[雷达与热力](../verification/markdown-table-matrix.md)已接入；[联动地图](../verification/markdown-table-map.md)接入 GeoJSON 本地选择及确认后 HTTPS 导入；打开正文不自动请求。

**公式 SVG 已接入。** 保留 KaTeX 预览；原位新增 `svg` 下载和 `svgcode` 复制。支持的中文字形先用内置字体排版再转成路径；不能转出的字符显式报错，不在产物中保留字体依赖。见[专项与验收边界](../verification/markdown-formula-svg.md)。

## 其他差异

| 功能 | 对照结论 |
|---|---|
| 字上注音／短注释 | `core/hooks/Ruby.js` 支持字上小注；MosaicMind 的[预览规则](../../src/services/markdownPreviewSchema.ts)没有这条路径。上游默认拼音回调原样返回文本，不自动生成拼音。已完成[原版与同夹具实测](CHERRY_RUBY_BASELINE.md)，确认普通 `{name|fallback}` 也可能被当作注音；用户批准改用独立 `:pinyin` 格式，保留旧花括号文本；见[拼音专项](../verification/markdown-pinyin.md)。 |
| 单公式的附加复制出口 | [双引擎实测](CHERRY_FORMULA_CLIPBOARD_BASELINE.md)：原版 `html` 写入 MathML 富文本，三个转义按钮未写入；`svgcode` 仅在 MathJax SVG 配置有矢量内容。MosaicMind 已按批准范围接入[富文本和三种转义](../verification/markdown-formula-copy.md#11-月-26-日附加复制验收)，[便携 SVG](../verification/markdown-formula-svg.md)已另行接入。 |
| 更广的快捷键录入 | [原版实测](CHERRY_SHORTCUTS_BASELINE.md)后，已按批准的宿主范围接入 Cherry 双页签、候选确认、总开关及 8 个新增可重绑命令，保留冲突拒绝和窄窗／焦点保护。见[快捷键专项](../verification/markdown-shortcuts.md)。未接入其余上游映射及 Vim。 |
| 独立代码配色 | [原版实测](CHERRY_CODE_THEME_BASELINE.md)后，已按批准范围在分栏／阅读接入 11 种主题、跟随工作台与独立换行；默认外观、源码和导出不变。见[专项验收](../verification/markdown-code-theme.md)。 |
| 在资源管理器定位原文件 | 桌面端 `components/StatusBar.tsx` 能定位文件或打开所在目录。MosaicMind 已按批准方案在外部编辑窗口底部接入文件名定位；不影响原位保存，不自动写剪贴板。见[上游实测及对照矩阵](CHERRY_FILE_REVEAL_BASELINE.md)与[产品专项](../verification/external-markdown-save.md#在资源管理器定位原文件)。 |
| 更多表格图表类型 | 可选 ECharts 插件 `addons/advance/cherry-table-echarts-plugin.js` 有散点、雷达、热力和地图。[既有 schema](../../src/domain/markdownTableChartData.ts)仍是柱、线、饼；[实时联动](../../src/domain/markdownLinkedTableChart.ts)已经存在。 已完成[固定版本可选插件实测与宿主方案](CHERRY_ADVANCED_TABLE_CHART_BASELINE.md)；已按批准范围接入[联动散点图](../verification/markdown-table-scatter.md)，雷达与热力见[专项](../verification/markdown-table-matrix.md)，联动地图见[地图专项](../verification/markdown-table-map.md)。 |
| 视频封面和外链媒体 | 已完成[固定版本原版与同夹具对照](CHERRY_VIDEO_POSTER_BASELINE.md)：原版不自动播放，但预览即请求视频和封面；MosaicMind [受管音视频](../verification/markdown-inline-media.md)仍显式加载，同一外链夹具零请求。已按批准范围接入[受管视频封面](../verification/markdown-inline-media.md#受管视频封面)：预览直接显示本地封面，视频仍显式加载；[外链 MP4](../verification/markdown-external-video.md) 已按批准范围接入：打开零请求，确认后加载小型 HTTPS MP4，不加载远程封面。 |

**查找／替换及选区字号重绑已按批准范围接入。** 查找与替换保留默认键和停用回退，选区字号开放宿主 12／18／24／32 px；[原版实测与批准差异](CHERRY_SHORTCUTS_BASELINE.md#下一批查找替换与选区字号重绑已确认)、[产品专项](../verification/markdown-shortcuts.md)。其他映射与 Vim 不在此批。

**内置行操作快捷键已接入。** 将 Cherry 的 `Ctrl+Shift+D` 与 `Ctrl+Shift+↑/↓` 接到现有复制／移动行命令，保留原有 CodeMirror 键位和正文事务，在原双页签的「内置快捷键」列出。仅接入这三条，未把未实测的其余原版映射或 Vim 标为完成。详见[对照与验收](../verification/markdown-shortcuts.md#内置行操作快捷键)。

**内置行编辑帮助已补齐。** 同夹具复测后，将原已可用的 `Ctrl+[`、`Ctrl+]`、源码／分栏的 `Ctrl+Enter` 和 `Ctrl+Shift+K` 列入帮助，不重复注册。见[对照和验收](../verification/markdown-shortcuts.md#补齐内置行编辑帮助2026-11-27)。

**整行选择已接入。** `Ctrl+L` 复用 Cherry 实际选中当前逻辑行的行为，不将重复按键解释为继续扩选；不把多光标或链接重绑算作完成。[原版与宿主证据](../verification/markdown-shortcuts.md#整行选择)。

**全角符号转半角已按批准范围接入。** 标准输入保留 Ctrl/Cmd 单击逐字标记，英文引号不标记；兼容输入用命令面板处理一个选中的符号。见[原版基线](CHERRY_FULLWIDTH_BASELINE.md)和[产品专项](../verification/markdown-half-width.md)。

**按行拆分光标已按批准范围接入。** 标准源码和分栏左侧使用 `Ctrl+Shift+L`，兼容输入保持原生单选区。见[原版](CHERRY_SPLIT_CURSORS_BASELINE.md)与[产品专项](../verification/markdown-split-line-cursors.md)。

**鼠标矩形选区已接入。** 延续标准源码和分栏左侧的多选区范围，复用 Cherry 使用的 CodeMirror 矩形选区；Ctrl/Cmd 单击多光标原本可用，补同夹具对照，不算新增实现。详见[鼠标多选区专项](../verification/markdown-mouse-selections.md)。本批不包含剩余快捷键重绑或 Vim。

**连续选中同文已接入。** 复用 Cherry 浏览器原版的 `Ctrl/Cmd+D`，在标准源码和分栏左侧逐次增加匹配选区。与 `Ctrl+Shift+L` 的按行拆分不是同一动作；未加入新重绑项。见[连续选中同文专项](../verification/markdown-next-occurrence.md)。

**源码跳行已接入。** 固定原版实测入口为 `Ctrl/Cmd+Alt+G`，不是此前未触发动作的 `Ctrl+G`。沿用 CodeMirror 原版内嵌面板，支持标准和兼容输入。见[源码跳行专项](../verification/markdown-go-to-line.md)。

**分栏预览对应块高亮已接入。** 源码键盘操作后，按主光标位置短暂标记一个已渲染的对应块；不是逐字镜像选区。[原版对照与验收](../verification/markdown-preview-source-highlight.md)。补验 `Ctrl+G` 时原版还可能打开另一套 CodeMirror 查找面板，本批未接入该键位。

## 重复查找（已接入）

2026-11-27 以同一份含三处 `alpha` 的合成正文，实测固定 Cherry 0.11.13 浏览器包（Apache-2.0、`zh_CN`、默认 Sublime 键位）与 MosaicMind。这里的 `Ctrl+G` 不是 `Ctrl+Alt+G` 跳行。

| 原版动作与结果 | MosaicMind 当前对照 |
|---|---|
| 编辑区尚无历史查询时，`Ctrl+G` 打开并聚焦底部 CodeMirror 默认查找；若先选中 `alpha`，会用它填充查询。该面板自带替换、正则等控件，不同于 Cherry 的 `Ctrl+F` 浮层。 | 两种输入中，按键未打开应用的查找或跳行面板。`Ctrl+F` 仍打开已有 Cherry 查找浮层。 |
| 先用 `Ctrl+F` 查 `alpha`；焦点仍在 Cherry 查找输入框时，`Ctrl+G` 未切换匹配。关闭浮层回到正文后，`Ctrl+G` 从第一处移到第二处，`Ctrl+Shift+G` 回到第一处，无需打开面板。 | 两种输入用 `Ctrl+F` 能查到三处，关面板后两组键均未移动选区。已对照源码、分栏，正文和本地版本不变。 |

**用户确认的适配已接入**：有查询时跳至下一处／上一处；无查询时打开现有 Cherry 查找浮层，沿用其选区预填和焦点行为，不引入第二套底部查找。保留跳行；导航只移动选区、不写正文；正则复用现有受限查询逻辑。机器查询继续走现有 Markdown 查询工具，不新增远程按键动作。见[产品专项与验收](../verification/markdown-source-search.md#2026-11-27-重复查找)。

续办复测确认原版亦支持 `F3`／`Shift+F3`，已将两个入口接到同一批准流程。复测脚本追加 `--f3`，不改变默认的原版 `Ctrl+G` 对照。

```powershell
$env:MOSAICMIND_CHROMIUM = 'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'
node scripts/check-cherry-find-next-baseline.mjs docs/audit/cherry-gap-2026-11-26/cherry-markdown-0.11.13.tgz
```

原版 10 个观察点、实施前产品 4 个场景通过，控制台错误均为 0。截图和结果分别在 `docs/audit/cherry-find-next-upstream-1795751829681/`、`docs/audit/markdown-find-next-baseline-1795751832572/`。当前脚本默认只复跑原版；`--pre-implementation` 仅用于尚未加入快捷键的历史工作树。实施前证据不计作产品验收。

## 链接重绑与工具栏显隐

2026-11-27，在固定 Cherry 0.11.13 浏览器包（Apache-2.0，`zh_CN`、Sublime 键位、分栏）用合成正文 `alpha` 复测。分别运行默认工具栏、显式注册 `settings` 的工具栏；未启用第三方插件。

| 操作 | 原版实测 | MosaicMind 建议 |
|---|---|---|
| 超链接重绑 | 默认 `Ctrl+L` 在此配置未插入；从原快捷键面板改绑 `Ctrl+Shift+Y` 后，实际执行与「插入 → 超链接」相同：立即将选区写成 `[alpha](http://url.com) `，可以撤销。 | 已按批准方案在现有自定义页加入「插入链接模板」，默认未绑定，执行立即写入，保留 `Ctrl+L` 整行选择。工具栏仍走既有确认流程。见[行为与验收](../verification/markdown-shortcuts.md#插入链接模板)。 |
| 工具栏显隐 | 默认无 `settings` 入口。显式注册后，「设置 → 隐藏工具栏」收起整条上方工具栏，不改正文或选区；仍显示选区浮条。两种配置下 `Ctrl+0` 不隐藏；手动隐藏后也不恢复。本探针未发现对等的键盘恢复入口。 | 已按批准范围接入，只收起格式和插入工具，保留查找、模式切换与选区浮条；设置与命令面板可恢复。与「专注写作」独立。见[行为与验收](../verification/markdown-writing-toolbar.md)。 |

```powershell
$env:MOSAICMIND_CHROMIUM = 'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'
node scripts/check-cherry-toolbar-link-upstream.mjs docs/audit/cherry-gap-2026-11-26/cherry-markdown-0.11.13.tgz
```

默认配置 6 个观察点、显式配置 7 个观察点通过，控制台错误均为 0。截图与结果：`docs/audit/cherry-toolbar-link-default-upstream-1795754045855/`、`docs/audit/cherry-toolbar-link-configured-upstream-1795754049412/`。这是实施前的原版基线，不计作产品验收。

## 图片重绑续验（已接入）

Cherry 0.11.13 同一固定包、简体中文默认分栏，用 `alpha` 选区将图片行改绑到 `Ctrl+Shift+Y`。原版确实打开文件选择器，选择前正文和选区不变；注入只返回同源地址的合成上传回调后，直接以 `![fixture.png](/synthetic.png)` 替换选区，选中图片替代文字。没有上传到外部服务。证据：`docs/audit/cherry-image-shortcut-upstream-1795759263005/`。另将原版 `shortcutKeySetting` 改绑到同一键，连按两次既未显隐工具栏也未打开快捷键面板；证据 `docs/audit/cherry-toolbar-shortcut-upstream-1795759107394/`，不把可录入算作可执行。

已按用户确认的宿主范围接入「插入图片或附件…」，默认未绑定；只启动现有受管资源流程，不自动上传、不替换选中文字。固定目标、取消和显式准备／插入不变。[行为与验收](../verification/markdown-resource-shortcut.md)。

```powershell
node scripts/check-cherry-image-shortcut-upstream.mjs docs/audit/cherry-gap-2026-11-26/cherry-markdown-0.11.13.tgz
node scripts/check-cherry-toolbar-shortcut-upstream.mjs docs/audit/cherry-gap-2026-11-26/cherry-markdown-0.11.13.tgz
```

## 补齐已实测的重绑组合

现有「自定义快捷键」录入池已加入原版实测的 `Ctrl+Shift+Y`（Mac 键帽为 `⌘+Shift+Y`），沿用候选、冲突拒绝和保存；不把它设为默认，不增设命令或改动其他保留键。见[原版与产品对照](../verification/markdown-shortcuts.md#录入原版实测组合)。原版 `Ctrl+0` 工具栏映射仍未实测为可执行，Vim 仍独立评估。

**Alt 数字组合已接入。** 自定义页可选绑 `Alt+1` 至 `Alt+4`，复用既有字号 12／18／24／32 px，默认未绑定；不复制原版四键同写 17 px 的行为。见[对照与验收](../verification/markdown-alt-shortcuts.md)。

**内置按词键已补齐。** 在原有内置帮助列出按词左右扩选、向后删除，沿用已有 CodeMirror 命令，并补模拟组合输入保护。[原版与产品验证](../verification/markdown-word-shortcuts.md)。

## 不重复立项

- 上游 PDF／Word 插入按钮生成附件链接，不是内嵌阅读器。本项目已有通用受管附件入口。
- 在线 Draw.io、PlantUML、图床和平台发布是独立的外部服务工作流，不是离线图示或附件能力的漏项。
- 脚注悬停、图片灯箱、分栏代码就地编辑、粘贴后换格式、手机宽度预览、表格图表实时联动均已接入。详见[既有对标清单](CHERRY_IMPLEMENTATION_BACKLOG.md)和[验收索引](../verification/README.md)。

## 证据与边界

- 调研时的上游路径分别相对于 `packages/cherry-markdown/src/`、`packages/client/src/` 和 `packages/milkdown/`。本轮快捷键实测使用固定的 npm 浏览器包，见专项复现命令。
- 定向基线：`npm test -- src/editor/MarkdownPreview.test.tsx src/services/markdownFormatExport.test.ts src/editor/cherry/markdownTables.test.tsx src/editor/markdownShortcutSettings.test.ts`，4 个文件、36 项通过。日志：`docs/audit/cherry-gap-2026-11-26/local-baseline.log`。
- 以上是源码对照，未逐项重跑 Cherry 原版 GUI；基线测试不代替行为验收。
