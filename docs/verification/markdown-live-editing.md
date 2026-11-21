# Markdown 即时编辑与中文兼容输入

本页维护仍适用的即时行为、输入保护与人工步骤。当前生产入口为 Cherry 宿主，正文/保存/恢复/资源链路及本轮证据见 [Cherry 子系统](cherry-document-subsystem.md)；当前发布结论见 [STATUS](../STATUS.md)。2026-10-19/21 的旧桌面记录只作历史证据，不能证明 Cherry 候选已通过真实 IME 或性能验收。

## 行为与输入边界

Cherry 宿主提供源码、分栏、即时编辑与阅读模式。标准通道可直接点击排版后的正文编辑，活动段落、标题、列表项、引用、代码围栏及表格恢复所需源码。支持强调、删除线、行内代码、列表、引用、分隔线、链接和围栏代码；空行与文末仍由 CodeMirror 原生管理。

任务框仅替换 `[ ]` / `[x]` 的一个字符，一次操作一次撤销；鼠标操作保留正文选区，键盘激活后将焦点交回原编辑器。链接单击定位编辑，Ctrl/⌘+单击或 Ctrl/⌘+Enter 明确打开合法 HTTP/HTTPS 链接。链接地址在活动源码中直接修改。受管图片使用固定行高缩略展示，按钮进入原文；完整尺寸在阅读预览查看。远程和相邻文件图片保持源码入口，不发起读取。

表格未激活时按列排版，支持分隔行指定的左/中/右对齐和单元格内转义竖线；光标或选区进入后，整张表恢复原地源码布局，没有独立单元格编辑器。未知 HTML、未完成或未解析的结构保留源码。闭合的文首 YAML/TOML 元数据在分栏/阅读与即时编辑中显示面板，隐藏分隔符，不显示代码行号，字段及缩进保持字面内容。即时编辑光标或选区进入时整段恢复源码，兼容 textarea 也使用整段窗口；离开后恢复面板。未闭合或即时扫描超过 65,536 UTF-16 单元的候选保持源码；源码、历史和导出仍保留原始分隔符。正文 FEFF 前的语法解释可能与完整预览不同，保留 Lezer 无法确定的源码，不删除 FEFF 来追求显示一致。公式、Mermaid 及扩展语法的当前渲染范围见[格式转换与渲染](markdown-conversion-export.md)；不把完整预览能力视作所有语法都能即时可视编辑。

兼容通道及受影响 WebView2 149 上的自动通道也支持即时排版，使用同一个原生 textarea 编辑当前结构，其余内容排版。源码/分栏仍使用整篇 textarea。实现与当轮验证见[中文兼容输入修复](#markdown-native-live-fix)。事件测试与宿主按键检查不能证明微软拼音、百度候选窗已经通过。

查找替换、格式命令、目录定位、资源插入和公共撤销在即时模式中可用。冻结及原有只读状态继续约束修改，recoveryHold 不会因显示模式解除。真实候选期间阻止工具栏抢焦点、模式动作和 Widget 修改；外观、输入宿主及装饰重建延后到现有最终提交与保存恢复时序之后。

## 实现取舍

- `cherry/CherryMarkdownHost.tsx` 与私有适配器保留同一 EditorView/EditorState，通过 Compartment 配置即时投影；`MarkdownSourceEditor.tsx` 仅兼容导出该宿主。四模式通过可见正文的源码锚点交接视口，不在不同排版间复制 scrollTop。显式「继续写作」仍恢复上次写作快照。
- `markdownLive.ts` 只使用 CodeMirror/Lezer 的 LF、UTF-16 位置。活动结构由选区端点和祖先确定，多选及跨块选区取并集，移动选区不遍历完整 AST。解析未覆盖处不推测语法。
- 装饰先随 ChangeSet 映射，再使变化前后相关语法边界失效，重建与视口相交的部分。滚动和解析树推进可重建有界视口投影；字符预算 32,768，有效语法节点处理预算 3,200，单次行样式遍历上限 400。超预算部分保留源码；旧视口装饰在视口变化时释放。
- 使用行装饰、mark 及不跨换行的 replace。Widget 固定在一行内，没有块替换或异步图片高度变化，避免由视口插件改变块布局形成循环测量。保留代码围栏占据的行，减少展开/折叠时的高度变化。图片通过现有 lease/cache 授权链读取并在 Widget 销毁时释放。
- 任务操作在执行时检查当前会话、只读、composition、当前文档身份及准确 TaskMarker 区间；旧目标拒绝执行，仍在 DOM 中的 Widget 使用当前 DOM 到源码映射并重新校验。
- 所有正文修改继续走 CodeMirror transaction → sourceHistory → acceptEditorUpdate → 原 DocumentSession/SaveCoordinator。没有 AST stringify、contenteditable 预览、独立段落编辑器或第二份正文。
- `sourceHistory/sourceChanges` 复用原始换行元数据的前缀索引，避免普通按键重复扫描 CRLF；原有原文字符串拼接、换行结构更新、textarea 值/选区、订阅和固定保存快照仍有随文档增长的成本，不能称整条输入链路为 O(1)。
- 即时模式停挂完整预览 DOM，但保留原 150 ms Worker 分析、单在途和最新排队、版本拒收、目录统计及独立完整消费者。拒收旧结果没有停止 Worker 的同步解析。
- 重复标题目录记住各基础名称的下一个后缀，保留原有碰撞命名规则，消除从 1 重试的平方增长。完整预览高亮预算为单块 16,384、整篇 65,536 个 UTF-16 单元，超预算保留完整代码纯文本。

## 历史验证与复现

- 2026-10-19 即时编辑基线与全部慢样本：[markdown-live-results.json](markdown-live-results.json)。当轮工程前端 557、Rust 71；桌面编辑/重开与恢复/历史回归通过。曾有正常关闭超时并强制清理的失败轮次，未计为通过，根因仍未定。
- 2026-10-20 关闭与大文档各阶段见[性能历史摘要](markdown-performance.md)；完整旧稿、测量口径与失败列表按[维护记录](maintenance.md)恢复。

<a id="markdown-native-live-fix"></a>

## 中文兼容输入修复（2026-10-21，历史证据）

兼容输入由整篇源码降级改为同一 textarea 编辑当前连续源码窗口，其余结构排版。保留同一 EditorView、textarea、选区与公共历史；鼠标操作结束后恢复原生焦点，按 textarea 实际排版提供块占位，composition 期间冻结输入窗口与外观变更。LF/UTF-16 位置经 sourceHistory 映射回混合换行原文。

当轮工程八项通过（前端 627、集成 121 已含于前端、Rust 71），桌面专项 65 项通过：标准 24 组/576 键、兼容 4 组/96 键。证据为 `docs/audit/checks-20261021-124810-14c97e46/` 与 `docs/audit/markdown-t14-20261019/native-live-final-desktop-20261021-11/`。早期布局、长行高度及焦点失败保留于原件；第 10 轮整体失败不计通过。原报告未给出综合桌面/强杀恢复和 30 分钟长稳最终结果，继续保留未验；不借 2026-10-19 候选补算。

### 百度输入法人工复验

在本轮构建的隔离测试程序中选择“自动”或“中文兼容”，进入即时编辑。记录百度输入法、WebView2 版本及缩放比例：

1. 输入 `# nihao` 并按 Enter，应显示标题。用百度候选连续提交六次“你好”，逐次核对正文并保存、重开；撤销重做后仍应完整。
2. 在已排版标题、普通段落和代码块之间点击、跨段拖选与方向键移动。候选窗跟随当前光标；长预编辑期间不跳段、不出现半个候选保存，Esc 取消后原文不变。
3. 在长段末尾、滚动后和不同字号/换行设置下提交中文；候选期间点击模式或格式动作应提示先完成输入，完成后再切换。确认候选不丢、光标可见、撤销和保存重开一致。

上述步骤需要真实百度输入法操作，CDP Unicode 插入和 composition 事件测试不能代替。没有据自动化结果关闭真实 IME 待验项。

## Front Matter 展示修复（2026-11-16）

复用现有 CodeMirror 行装饰与统一预览，不新增解析器或依赖；界面仅投影，继续沿原文修改/撤销链。AI/MCP 仍通过已有笔记读取/草稿修改接口操作相同源码，没有新增领域动作或独立写入入口。

验证入口：`node scripts/check-front-matter.mjs`（独立 Edge profile、内存合成文档；需按开发指南配置 Playwright）。覆盖分栏/阅读、标准/兼容即时编辑、真实点击进入、输入与一次撤销、深浅主题、窄屏长字段和模式切换原文一致性。附加 `--negative-control` 禁用真实即时装饰后必须拒绝。前端回归：`src/editor/markdownLive.test.ts`、`MarkdownPreview.test.tsx` 及 `MarkdownInteractions.*.test.tsx`，覆盖分隔符变体/未闭合/原始换行/源位置及输入保护。真实桌面 IME 继续按本页人工入口验收。

本轮验证：类型检查、lint、生产构建通过；相关 7 文件 86 测试通过，独立 Edge 浏览器 17 检查通过（`docs/audit/front-matter-1794812843833/`，含截图与 results.json）；禁用即时装饰的负例在缺少元数据面板处失败。无原生代码变更；本轮不代替真实桌面 IME 人工验收。

## 切回即时编辑的视口恢复（2026-11-19）

兼容源码与分栏显示整篇 textarea，此时 CodeMirror 内部滚动区隐藏，不能用其滚动快照代表用户正在看的位置。切换读取可见 textarea 的原文行；即时投影显示后重新测量视口。活动输入区移动时清除旧块高度，测量完成前不把 textarea 的重挂／高度钳制产生的滚动事件转发给正文区。保留原编辑器、选区方向和撤销栈；不增加写正文或 AI/MCP 入口。

- `node scripts/check-cherry-workbench.mjs --live-return-only` 使用仓库合成格式样本、本地合成背景与独立 Edge。修复前命中错误滚动位置；修复后验证源码/分栏的文首文末、标准/兼容阅读返回、真实标题字形像素、原文/选区/实例及撤销。再加 `--live-projection-negative-control` 隐藏投影但保留 DOM 几何，须命中字形断言。
- Edge 14 项通过、错误 0（`docs/audit/cherry-workbench-1795083337744/`）；原实现的视口断言与隐藏投影负例均按预期拒绝（`docs/audit/live-return-probe/`）。隔离 AppId 的 Release WebView2 15 项通过，含实际本地选图、12 次切换、源码文末锚点、内容/选区不变及正常退出（`docs/audit/live-mode-desktop-20261119181425/`）。没有使用现用笔记库。原现场偶发整片空白未在原版隔离环境稳定复现；真实中文候选窗仍须人工复验。

## 离开即时编辑时一帧闪动（2026-11-19）

隔离 Edge 在即时编辑切到分栏时复现：目标窗格已显示，第一帧仍用即时编辑的整宽玻璃底板，下一帧才匹配双窗格。现在显示模式切换在绘制前更新现有玻璃区域（不重新加载原图、不加淡入或遮罩）；同一次布局提交内配置 CodeMirror 投影和兼容输入，并在阅读结果已就绪时恢复阅读锚点。保留原会话、选区及历史，不改原文与保存路径，不增加 AI/MCP 入口。

- `node scripts/check-cherry-workbench.mjs --live-exit-only`：9 项通过，标准／兼容各切至源码、分栏、阅读，逐帧确认玻璃与可见窗格吻合、即时装饰撤除、应该可见的预览有正文。改前代码在 `standard to split` 首帧失败（`docs/audit/live-exit-probe/before.log`），改后证据见 `docs/audit/cherry-workbench-1795092658607/`。即时编辑返回与写作栏回归分别通过 14／47 项。
- `node scripts/check-markdown-writing-desktop.mjs <隔离 manifest> --live-exit`：Release WebView2 25 项通过，含兼容模式三方向逐帧核对，控制台错误 0，独立 AppId 使用合成库并正常退出。证据 `docs/audit/live-exit-desktop-20261119205010/`。物理刷新率、系统真实 IME 仍不由自动化结果代替。
- 自适应玻璃快速专项 164 项通过；模拟字形模糊负例命中原像素断言。材质采样排除悬停浮层，并在文首检查标题字形；窄窗样本低于实际留白阈值，未放宽像素和布局判据。类型、lint、全量 1322 项及正式 Release EXE 构建通过。

## 局部模糊与文档切换首帧（2026-11-19）

同一次布局提交中，先切换 CodeMirror 投影和输入通道，再测量新窗格并重绘局部模糊蒙版；正常滚动仍按帧合并。切换文档仍建立独立编辑会话，但同一背景已解码的缩略图从原有有界缓存同步读取，避免新玻璃层先用回退材质、下一帧再变色。新背景未解码时保留原有回退；无淡入或遮罩，不改原文、草稿、保存协议及 AI/MCP 接口。

- `node scripts/check-cherry-workbench.mjs --paint-switch-only`：8 项通过（两种输入 × 三个退出方向及切换合成文档的首帧）；改前局部模糊首帧断言失败，追加 `--cold-glass-negative-control` 使玻璃退回 `loading`，文档切换断言按预期失败。截图 `docs/audit/cherry-workbench-1795094905369/`。
- 即时编辑退出／返回、写作栏、滚动模糊分别 9／14／47／17 项通过；滚动延迟负例被拒绝。自适应玻璃 `--quick` 164 项通过，移除材质的负例未通过像素对比度。类型、lint、全量 1322 测试、集成 132 测试及能力矩阵检查通过。
- 独立 AppId 的 Release WebView2：`node scripts/check-markdown-writing-desktop.mjs <隔离 manifest> --live-exit --paint-switch` 26 项通过、控制台错误 0，覆盖三方向及新建文档替换会话首帧，合成库正常退出。截图与身份记录 `docs/audit/paint-switch-desktop-20261119212744/`。未在现用安装或真实库上验收，也未人工验证真实中文 IME 或物理显示器观感。

## 即时编辑快速定位空白

使用仓库 `markdown-test-suite.md`（含截图中的“相对路径链接”）与追加的跨屏长段落。隔离 WebView2 的压力轮次捕捉到选区已更新、虚拟正文尚在错误位置的空白帧；旧版未能稳定复现原现场持续空白。兼容输入切换活动块后丢弃前一块的占位高度，稳定测量后再揭示光标。即时定位在绘制前同步测量，按当前目标块的真实坐标校正；短期复核最多两次重试，新的选择、用户键鼠操作、IME、会话或模式切换均终止旧定位。沿用 UI/MCP 共用 handler 和冻结 v1，不写正文或保存历史。

- `node scripts/check-quick-navigation.mjs --live-jump-only`：19 项通过，双输入、摘要“定位此处”、跨屏往返和长选区，检查目标轮廓、绘制帧及真实字形像素；内存 MCP `markdown_navigation_v1` 同样到达可见目标。追加 `--live-jump-stale-scroll` 模拟丢失首次滚动仍通过，继续追加 `--live-jump-negative-control` 禁用复核后在目标可见性处失败。证据 `docs/audit/quick-navigation-1795099636777/`、`docs/audit/quick-navigation-1795099655499/`。
- 完整导航 110 项通过，禁用定位及错误锚定负例均失败；即时退出／返回、目录、局部模糊滚动专项均通过。类型、lint、能力矩阵、前端测试与 Release EXE 构建通过。
- `node scripts/check-live-navigation-desktop.mjs <隔离 manifest>`：Release WebView2 普通两轮与 `--live-jump-stale-scroll` 一轮各 18 项、控制台错误 0，独立合成库正常关闭。证据 `docs/audit/live-jump-desktop-20261119224638/`。未打开真实文档库，不以合成事件替代真实中文 IME 或物理 DPI 测试；未重跑独立 SDK/pipe 回归。

<a id="mode-viewport-20261120"></a>

## 四模式视口与即时滚动空白（2026-11-20）

切换以当前画面顶部的源码位置为锚点，而非旧光标或滚动百分比；兼容输入按真实换行定位，预览通过当前版本的渲染块映射，长块内部按比例近似。离开分栏以最后操作的窗格为准；从「继续写作」返回则恢复阅读前的写作快照。模式切换不写正文、不改选区或撤销历史；没有新增 AI/MCP 动作。

即时投影在滚动时向 CodeMirror 请求合并测量，不依赖可见性通知已到达，不重建会话。可见性通知延迟的受控场景可重现虚拟占位留在视口；未用现用库确认截图现场的完整时序。

- Edge：`node scripts/check-cherry-workbench.mjs --mode-viewport-only` 18 项通过；附加 `--live-scroll-negative-control` 后首轮大幅滚轮命中空白断言。原实现另命中「即时 → 兼容源码」跳回旧位置。`--live-return-only`、`--live-exit-only`、`--paint-switch-only`、`--writing-prototype`、`--blur-scroll-only` 与快速定位 `node scripts/check-quick-navigation.mjs --live-jump-only` 分别通过 14、9、8、47、17、19 项；隐藏投影负例命中字形断言。完整 Cherry 工作台通过 391 项；测试中偶有 CM 测量循环上限警告，未观察到稳定后的空白。
- 隔离 Release WebView2：`node scripts/check-markdown-mode-viewport-desktop.mjs <独立 AppId manifest>` 34 项通过，控制台错误 0；用合成库验证双色、窄窗、双输入和长活动代码块。保存合成文档并正常关闭；证据 `docs/audit/mode-viewport-desktop-20261120154451/repeat/`。未在默认应用、真实用户库上运行；真实中文候选、物理 DPI、系统高对比和减少动效未人工验收。
- 类型、lint、前端 1325 测试与生产构建通过。Rust 并行测试一项白板合成夹具清理遇到 Windows 文件占用；串行重跑 113 项通过（`docs/audit/mode-viewport-rust-serial.log`）。未重跑独立 SDK/pipe；没有更改对外接口。

## 兼容即时编辑的小数宽度空白（2026-11-20）

上次观察器延迟修复未覆盖此路径。隔离 WebView2 149 用仓库 `markdown-test-suite.md` 加长代码块、双标签和小数列宽复现整页空白：滚动条移动时正文仍是 CodeMirror 的虚拟占位，活动块高度停在 27 px。旧逻辑把 DOMRect 原值与浏览器舍入后的 CSSOM 字符串比较，每次误判宽度变化，反复清零 textarea 高度，耗尽测量迭代。现在比较前后两次测量值，不改实际列宽、正文或选区；未增加领域/AI/MCP 动作。

- `node scripts/check-cherry-workbench.mjs --fractional-live-width` 7 项通过；加 `--fractional-negative` 恢复旧比较后命中活动区可见性断言。原始空白截图见 `docs/audit/mode-viewport-desktop-20261120154451/fixture-20261120161803/blank.png`。
- 隔离桌面 `node scripts/check-markdown-mode-viewport-desktop.mjs <manifest> --fractional-only` 6 项通过，正常模式视口 34 项通过；另以同一合成夹具跑自动/兼容/标准输入、滚动条拖动、大幅滚轮与跳转共 248 个采样，无正文空白、控制台错误或警告。桌面证据 `docs/audit/mode-viewport-desktop-20261120162419/`。未访问用户库，真实候选、物理 DPI、系统高对比和减少动效仍未人工验证。
- 类型、lint、前端 1325 测试、独立及正式 Windows Release 构建通过。未修改 Rust 或外部协议，未重跑 Rust/独立 SDK 测试。
