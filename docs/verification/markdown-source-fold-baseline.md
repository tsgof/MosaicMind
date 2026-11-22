# W06 源码折叠栏：Cherry 基线与宿主试验

2026-11-21 · **已复现，兼容输入原型通过一次真实微软拼音闭环；未接入生产。** 本页只处理 W06 的源码折叠，不包括进阶键位、快捷键自定义、全角转换和 R02 的预览长代码折叠。

工作台后续结果见 [W06 隔离工作台验收（2026-11-22）](markdown-source-fold-workbench.md)；下文保留各轮原型结论。

## 基线

- Cherry 浏览器库 **0.11.13**，提交 `3a5868d51ce28634cafbf4259e4ff6e3eb36fb57`（Apache-2.0），使用校验过 SHA-512 的 npm 发行包。配置 `editor.codemirror.lineNumbers: true`；`Editor.js` 按 `foldGutter()`、`lineNumbers()` 的顺序注册。本次在 `editOnly` 浅色、`edit&preview` 深色各跑一次，1200 × 900，同一合成 Markdown。
- MosaicMind 已固定 `@codemirror/language 6.13.1`、`@codemirror/lang-markdown 6.5.2`（MIT，见 [第三方声明](../../public/EDITOR-THIRD-PARTY-NOTICES.txt)）。试验仅对合成文档的真实宿主追加 `foldGutter()`，验证组件和现行解析器可复用；没有改生产入口或添加依赖。探针追加在行号之后，与 Cherry 原版的顺序不同，**不作为 UI 对齐验收**。

| 上游动作／预期 | MosaicMind 宿主试验结果 | 证据与状态 |
|---|---|---|
| 行号左侧点 `⌄` 折叠，`›` 和行尾 `…` 可重新展开；保留原始行号、文本和选区。 | 标准输入的源码和分栏均能直接折叠标题章节；探针未改变草稿、版本号或选区。 | 双端折叠截图与状态断言；组件可复用，生产未接入。 |
| 相同夹具内，章节／子标题、围栏、引用、续行列表项及表格首行有折叠标记；普通单行文字无。 | 标准输入的实际标记可见；宿主探针只点验标题，不推断其他语法或节点已对齐。 | 上游逐类实点；宿主仍待逐类验收。 |
| 分栏折叠的是左侧源码，不是预览内容。 | 源码／分栏查找定位正文命中、目录定位被折叠的子标题，均令标准输入重新显示目标，草稿和版本号不变。 | `03-search-revealed`、`04-outline-revealed`；仅合成宿主实测。 |
| Cherry 浏览器基线使用 CodeMirror 可见输入面。 | MosaicMind 的兼容输入在源码／分栏用原生 textarea。注入同一组件后，底层 CodeMirror 已折叠但其滚动器隐藏，可见 textarea 仍显示完整原文。 | `05-compatible-full-source` 与隐藏栏、完整值断言；直接复用不能覆盖兼容输入，差异待确认。 |

## 兼容输入原型（2026-11-21）

已做独立的源码原型，**仅标题章节折叠**。复用原版 `foldGutter()`（位于行号左侧）以及现有 `NativeMarkdownSession` 的活动块输入桥接：CodeMirror 显示正文和折叠占位，原生 textarea 只接管当前活动块，通过连续原文范围写回同一份文本。跨折叠区选取先展开，编辑命令试图删除隐藏内容时只展开、不提交第一次删除。没有把 `…` 放进可编辑原文，不自动切换输入方式。原型未注册到正式工作台，未触及正文保存、文档会话或 MCP 契约。

| 场景 | 验证结果 |
|---|---|
| 折叠后点后文、打字、撤销和重做 | 浏览器实际操作，断言完整原文只变指定行，折叠保留。 |
| 查找隐藏文字、跨区选择、在折叠边界按 Delete | 查找展开并选中正确原文；跨区选取先展开；第一次删除只展开、不删字。 |
| 中文组合输入事件 | Chromium CDP 模拟候选：未确认时原文没变，点击折叠栏或查找不抢焦点；提交后写入正确位置，可一次撤销。**不等于 Windows 实际候选验收。** |
| Windows 11 隔离桌面 / Edge 157（初测） | 实际键盘输入、撤销、查找展开已运行。首轮慢速输入形成两组撤销，最终恢复原文，折叠仍在。系统当时缺拼音词典，未出现候选；后续结果见下。 |

- 自动化：`node scripts/check-cherry-compatible-fold-probe.mjs` → 7 项通过，无浏览器错误（含窄窗深色）；证据在 `docs/audit/cherry-compatible-fold-probe-1795266902582/`。隔离 Windows 截图、断言与构建哈希见 `docs/audit/cherry-compatible-fold-probe-1795266922854/evidence-*.zip`，保留首次只按一次撤销的失败断言。`npm run typecheck`、`npm run lint`、`npm test`（1,429 项）及原型静态构建均通过。
- 手动复现：仓库根目录执行 `node scripts/check-cherry-compatible-fold-probe.mjs --serve`，打开终端给出的本地 URL。折叠 `Fold section`，点击后面的可见行，用微软拼音输入并确认一个候选；检查候选期间显示、一次候选撤销、查找 `HIDDEN SECTION needle` 后展开。刷新重置合成文本，不访问真实笔记。`--build-only` 可输出独立静态站点（用 localhost 服务器托管）。
### 活动标题与真实拼音复测

- 单行活动块保留 CodeMirror 行，不再让替换组件挡住本行行号和折叠箭头。仍由原生 textarea 输入；可用原版行尾 `…`、栏标或 CodeMirror 折叠快捷键。真实组词暴露 `…` 会盖住尚未确认的拼音：只在活动行组词期间隐藏该占位，折叠箭头仍在，提交后恢复原位置与操作。此投影由原型显式开启，正式工作台沿用原默认。
- 同一隔离 Win11 中，首次安装等待超时，后续系统 CBS 日志记录简体中文基础包安装成功；在单独 Edge profile 通过 Hyper-V 键盘实际敲 `nihao`，选词窗出现「你好」，未选时完整原文不变；空格确认只改标题，折叠保持、`…` 恢复；一次 `Ctrl+Z` 恢复完整原文，查找命中能展开并选中原句。未启用 Bing 输入建议。证据、失败尝试和最终构建哈希见 `docs/audit/cherry-compatible-fold-probe-1795268750667/evidence-*.zip`；完成后回滚测试 VM 到本轮前的关机状态。
- 最终原型浏览器专项 **9 项通过**（含活动标题按键、可点击占位及组词显示），无浏览器错误，见 `docs/audit/cherry-compatible-fold-probe-1795268745143/`；类型、lint、正式 renderer 构建、全项目 1,429 项测试通过。

### 首键丢失复现与修复

- 原版隔离 WebView2：点击投影中的标题（未进入原生文本框），按 `End`、点折叠箭头、按 `x`。日志显示焦点最终在 textarea，`x` 有 `keydown`／`keypress`，但没有 `beforeinput`／`input`，原文未变。Playwright 不调用 `.focus()`、不注入文本，仅用这组鼠标和键盘操作，同样复现失败。
- 原型现在对普通左键选取直接把点击位置映射到 CodeMirror 文档，并让原生 textarea 持续拥有焦点，不经只读投影抢焦点后再交还；保留单击定位、Shift 扩选和普通拖选。折叠占位继续由 CodeMirror 处理，组词保护仍保留。尚不把双击、触摸、拖动自动滚动或辅助技术路径记为已验。
- 最终类型、lint、原型静态构建及 `npm test`（1,429 项）通过。Playwright 专项 **11 项通过**、无浏览器错误（`docs/audit/cherry-compatible-fold-probe-1795269790288/`）。同一 Win11 的独立 WinForms WebView2 **157.0.4341.60** 宿主，使用系统鼠标和键盘通过首键输入、正文另一处首次输入、一次撤销、查找展开和原文断言；证据与产物哈希在 `docs/audit/cherry-compatible-fold-probe-1795269794761/evidence-*.zip`。未运行正式工作台、未访问真实笔记。
- **暂不上线**：真实微软拼音闭环是上一轮隔离 Edge 结果；本轮 WebView2 是普通键盘实测及浏览器模拟组词，不能合并宣称产品 WebView2 的真实中文候选已验。实际工作台分栏同步、全篇选取、长段／大文档、CRLF 和读屏仍待验；代码块、引用和表格折叠不在原型范围。

## 范围待确认

建议先在**标准输入的源码、分栏左侧**原样接入折叠栏，放在行号左侧；兼容输入保持完整原文和现有 IME 路径，不添加无效按钮，不自动切换输入链，即时／阅读不出现源码折叠栏。兼容输入并行验证上面的活动块原型；上线前必须解决界面差异，并验证原生候选和既有编辑行为。暂未决定生产是先接标准输入，还是等兼容输入验收后一同接入。

获确认后，生产验收应补：键盘可达及焦点返回；拒绝隐藏活动选区、组合输入期间不急切变更；继续验证查找／目录／外部定位、模式及输入链往返、分栏滚动同步、撤销及长文边界；浅深色、窄窗、高对比和隔离 WebView2 复验。真实微软拼音仅在上述隔离 Edge 原型实测；产品 WebView2、物理 DPI、读屏未运行。本地临时折叠不新增远程窗口控制；完整正文仍走授权读取。正式接入时在 MCP 覆盖清单登记该例外及复查条件。

## 复现证据

从仓库根目录运行（使用独立浏览器会话和合成文档；宿主使用内存仓储）：

```powershell
node scripts/check-cherry-source-fold-upstream.mjs docs/audit/cherry-markdown-0.11.13.tgz
$env:MOSAICMIND_CHROMIUM = 'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'
node scripts/check-cherry-source-fold-host.mjs
```

- 上游：`docs/audit/cherry-source-fold-upstream-1795265543168/`，2 个配置通过。`editOnly-02-folded.png` 与 `edit&preview-02-folded.png`。
- 宿主：`docs/audit/cherry-source-fold-host-1795265542932/`，2 个模式 × 2 种输入共 4 个场景通过。`source-02-standard-folded.png` 与 `source-05-compatible-full-source.png`，分栏有对应 `split-*` 截图。
- 共用运行器回归：`check-cherry-typewriter-upstream.mjs`，14 项观察通过。三次运行均无浏览器错误。
- 工程回归：`npm test`，161 个测试文件、1,429 项通过。此处结果不是生产、桌面或发布验收。
