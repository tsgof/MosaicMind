# R04 · 在预览中复制和导出公式

2026-11-22 · **LaTeX／MathML 复制、PNG／JPG 下载已接入**。分栏或阅读预览点击行内／块级公式，悬停或进入「输出代码 → latex」；键盘可 Tab 到公式，Enter 打开，方向下键进入 `latex`，Enter 复制，Esc 取消并返回公式。LaTeX 和 MathML 只写 `text/plain` 剪贴板；图片请求浏览器下载，不改正文、撤销或保存状态。

## Cherry 对照

固定 Tencent Cherry Markdown 基础库 0.11.13／`3a5868d51ce28634cafbf4259e4ff6e3eb36fb57`，`zh_CN`、`edit&preview`，行内和块公式显式选 KaTeX。使用 [原版复现](markdown-formula-actions-baseline.md) 的合成文档；产品在末尾补错误式子与普通代码。复用 Apache-2.0 的 `utils/formulaUtilsHandler.js` 中图片、代码、MathML 分组的控件结构，以及 `sass/formula_utils_bubble.scss` 的组/行几何、浅色及定位规则。首期未移植上游输出 handler；后续便携矢量见[公式 SVG 专项](markdown-formula-svg.md)。许可证声明在 `public/EDITOR-THIRD-PARTY-NOTICES.txt`。

| 上游动作／结果 | MosaicMind 入口／结果 | 证据与状态 |
|---|---|---|
| 点击某个行内或块级式子，在指针处打开浮层；相同式子独立 | 点击对应公式；保留「输出代码 → latex」两级、约 87.5px 组宽和 40px 行高，小窗在视口内夹紧 | 同夹具对照与双重复式子；首期分支已接入 |
| KaTeX 下点 `latex` 原菜单消失但剪贴板未改变 | 复制所选式子的 LaTeX；成功关菜单、回焦并提示；剪贴板失败保留菜单可重试 | 浏览器和 Windows 系统剪贴板实读；修复上游失效行为 |
| 原组 hover 展开；原样式取消了焦点轮廓 | 同鼠标路径；增加原生按钮、可读名称、展开状态、Enter／↓／Esc、深色/高对比焦点 | 浏览器及 Windows 键盘路径和焦点已验；人工读屏未验 |
| `输出图片 → svg/png/jpg`；原 KaTeX 报错且没有下载 | `输出图片 → png/jpg` 生成透明背景 PNG 或白底 JPG；以本地渲染结果生成真实文件 | 隔离 Chromium 与 Windows／WebView2 默认下载目录实际落盘、解码并验像素；SVG 另见[专项](markdown-formula-svg.md) |
| `输出mathml → mathml`；原 KaTeX 报错、剪贴板不变 | 从固定快照输出独立 MathML，保留行内／块级语义，失败不改剪贴板 | 隔离 Windows 实读 `UnicodeText`，独立 XML、命名空间、公式结构与语义已验；Word 未验 |
| `输出代码 → html` | 为当前式子写入一个剪贴板项，`text/html` 为独立 MathML，`text/plain` 为原始 LaTeX | 用户批准纯文本回退；浏览器已验载荷，Windows 接收应用待验 |
| `转义 → 反斜杠 / $包裹 / $$包裹` | 分别复制加一个反斜杠前缀的文本、`$…$`、带两处分隔换行的 `$$` 块 | 上游同标签实测未写入；已按确认的意图接入并验精确字符 |
| `输出代码 → svgcode` | 按需生成独立排版的便携 SVG，写 `text/plain` | 后续接入与验收见 [SVG 专项](markdown-formula-svg.md) |

## 源码和权限边界

- 用 Markdown AST 的 UTF-16 区间匹配已渲染公式，复制同预览快照的解析器 LaTeX payload；不从 KaTeX 字形、DOM 或 HTML 还原。去掉 Markdown `$`/`$$` 和块级元信息；保留 payload 内反斜杠、空格和块公式的 CRLF，行内跨行及外围空白遵从解析器语义。未知 KaTeX 命令仍复制解析出的原式；不复制错误提示。
- 复制前同步核对当前活动会话、版本和原文，拒绝过期、关闭中及非可信脚本点击。空或超过 16,384 UTF-16 的单式仍可阅读，但不出现复制入口；链接内公式保留链接优先，历史／脚注卡片不是首期入口。没有新写入协议或自动剪贴板读取。
- 图片从固定快照用现有 KaTeX 与 html2canvas 离线生成，不抓整页预览，不采集链接、笔记资源或其它公式。渲染不信任 TeX 内的外部命令，限制宏展开；图片最大边 4096、总量 400 万像素。关闭浮层、切换笔记或原文更新后，尚未完成的渲染不能下载。未把浏览器接收下载请求当作文件已经落盘。
- `note.formula_ui.copy_latex`、`copy_wrapped`、`copy_html` 记为本机剪贴板例外；授权外部调用者可用 `notes_read` 获取 Markdown 原文，不新增系统剪贴板权限或变动 v1。

## 复现与证据

```powershell
node scripts/check-cherry-formula-upstream.mjs docs/audit/cherry-markdown-0.11.13.tgz
node scripts/check-markdown-formula-copy.mjs
node scripts/check-markdown-formula-copy.mjs --negative-stale # 必须在过期剪贴板断言失败
npm test -- src/services/markdownFormulaSource.test.ts
# 仅在可丢弃的 Windows 桌面会话中运行，独立 appId 不隔离系统剪贴板：
powershell -ExecutionPolicy Bypass -File scripts/run-markdown-chart-desktop.ps1 -Scenario formula-copy -DisposableClipboardSession
```

- 原版 3 条观察、控制台错误 0：`docs/audit/cherry-formula-katex-upstream-1795253853064/`。
- MosaicMind 隔离 Chromium 17 项通过、控制台错误 0：`docs/audit/markdown-formula-copy-1795254313489/`。含行内、块和错误回退的逐式复制，标准/兼容输入宿主，深色窄窗、高对比、减少动效、焦点返回、失败重试、脚本点击拒绝和切换笔记。测试前后核对原文、会话版本和 revision。
- 负例仅移除复制时的快照保护，在目标剪贴板断言失败：`docs/audit/markdown-formula-copy-1795254126155/`；未用替身代替实际成功复制。通用对象和阅读查找浏览器回归 30 项通过：`docs/audit/cherry-workbench-1795254281339/`。首期类型、lint、前端构建、全量 Vitest 159 文件／1415 项、Rust `cargo check --locked --offline` 通过。

## 11 月 22 日扩展验收

- 固定上游 `docs/audit/cherry-formula-katex-upstream-1795331736321/`：7 条观察。MathML 未写剪贴板（`$cherry` 不可读）；图片三种格式均未发下载（目标为空）。保留原版截图和 4 条预期错误，不改上游源码来制造通过。
- 产品 `docs/audit/markdown-formula-copy-1795332234036/`：26 项浏览器检查，控制台错误 0。覆盖 MathML 的键盘、重复/块公式和错误式子，PNG/JPG 文件解码、实像素与背景，取消在途图片及文档快照不变。去掉旧剪贴板快照校验的反证在第 12 项过期写入断言失败（`docs/audit/markdown-formula-copy-1795332160012/`）。
- 全量 Vitest 162 文件／1434 项、lint、前端生产构建（含类型检查）与 `cargo check --manifest-path src-tauri/Cargo.toml` 通过。该批为 Chromium 基线；Windows 新格式见下，真人读屏仍未验。

## Windows 桌面续验（LaTeX 首期）

- 隔离 Windows 11（build 22621）、WebView2 `157.0.4341.60`、独立 appId `com.mosaicmind.releasesmoke.appearance20261121174820`，Release `--no-bundle` 构建通过。`docs/audit/cherry-formula-copy-desktop-20261121174820/` 留存 EXE、SHA-256、启动清单、控制台和截图。
- WebView2 **6 项**、正常重启 **5 项**通过，控制台错误 0。断言 PID、EXE、StartTime、appId、SQLite 路径和生产包；分栏鼠标与阅读键盘分别复制精确行内／块 LaTeX。两次经持久性核验正常关闭；重开唯一合成笔记，原文相同且浮层没有恢复。首次测试在空状态和重开时误定位到隐藏按钮，修正测试的导航入口后通过，未改产品逻辑。
- 另以同一 Release **普通启动**，不开 CDP、不模拟 WebView 焦点、不授予剪贴板权限。用 Windows 虚拟键鼠点击行内公式、用 Tab／Enter／↓／Enter 复制块公式，分别从来宾系统剪贴板读回 `x^2+1` 和 `\frac{1}{2}`。确认复制及 Esc 回焦、Esc 不写剪贴板。Alt+F4 正常关闭后只读查询 SQLite：同一条笔记仍为原文、revision 2。默认权限批次 11 条断言通过；`evidence-*-default-permissions-*.zip` 含原始工具证据，未接触宿主剪贴板。
- 仍未做真人读屏、实体键盘／真实 IME 和正式发布验收；UI Automation 确认的控件名称和焦点不等于已听到读屏播报。

## Windows／WebView2 新格式续验 · 2026-11-22

Windows 11（build 22621）隔离来宾 `MosaicMind-D02-Win11`，WebView2 `157.0.4341.60`。独立 appId `com.mosaicmind.r04native`、临时 WebView profile、仅一条合成 SQLite 笔记；Release `--no-bundle` 候选 SHA-256 `4ded3f748bf2bcec0f05f12dfea163d012274e662451ab828f9496fb698af3df`。CDP 仅用于驱动可信指针／键盘事件、读取草稿和截图，不授权剪贴板、不替换成功路径的剪贴板或下载。未访问正式安装、真实笔记库或宿主系统剪贴板。

| 路径 | Windows 结果 |
|---|---|
| 分栏／阅读 × 行内／块 × LaTeX／MathML | **8 次**从来宾系统剪贴板实读，Windows 原生格式包含 `UnicodeText`，没有 HTML、MathML 专用格式或位图。LaTeX 精确匹配；MathML 是独立 `<math>`，MathML 命名空间正确，`x^2+1` 有上标和加号、无 `display` 属性（行内），`\frac{1}{2}` 有分数节点和 `display="block"`；两式的原始 TeX 注解均匹配。 |
| 分栏／阅读 × 行内／块 × PNG／JPG | **8 个** `formula.png`／`formula.jpg` 由默认 WebView2 下载路径写入来宾 `Downloads`，无 CDP 下载规则；逐一用 Windows GDI+ 打开验签名、尺寸、四角和不触边的实色公式像素。PNG 四角 alpha 0，JPG 四角为不透明白。同式同格式跨视图字节相同，行内与块内容不同；另在 Windows 画图打开行内 PNG 和块级 JPG 作目验。 |
| 不合法 TeX、取消、目标隔离 | 双视图：无效 MathML 保持上次剪贴板并报错，Esc 回到原公式；无效 PNG／JPG 报错但无落盘。另只延迟实际 PNG 编码回调，按 Esc 后立刻打开另一块公式，再放行旧回调：新浮层仍绑定块公式，未改剪贴板、未落盘。六个图片负路径前后比较下载目录。 |
| 文档不变 | 每个操作批次前后比较完整合成 SQLite 行（含 `content_json`、revision）和活动草稿的 source、session ID、localVersion、baseRevision，均未变化。正常关闭后用 SQLite 只读连接独立核对，revision 仍为 2。 |
| Word | **未验**：来宾应用发现仅有 WordPad，Office Hub 是入口而非桌面 Word；两种位数的 Office 安装目录、用户及系统的 `WINWORD.EXE` App Paths 均不存在。未安装 Office，未执行粘贴，无 Word 版本或粘贴路径可报告。Windows 剪贴板/XML 通过不代表能粘贴成 Word 可编辑公式。 |

最终 **41 条 WebView2 检查、16 条下载落盘／防误写检查**通过，WebView 控制台错误 0；正常关闭后只读 SQLite 另验 1 项。全量 `npm test` 162 文件／1436 项、`npm run lint`、生产前端构建（含类型检查）、Tauri Release 均通过。初次布置被来宾系统提示夺走输入焦点，及测试中组选取器写错；调整测试后重跑，没有发现需要修改产品代码的问题。

### 复现（来宾限定）

```powershell
# 在项目根目录构建；不会生成安装包，不覆盖正式 release EXE。
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/build-r04-native.ps1
```

把候选 EXE、`check-r04-native.mjs`、`check-external-video-native.mjs`、`cherry-formula-fixture.mjs`、`check-r04-native-downloads.ps1` 和可运行的 Node 22（`node.exe`）放在隔离来宾的同一个新目录。以下从该目录执行；`$h` 使用构建产物 `candidate.json` 里的 SHA-256。保持候选窗口在前景且窗口完整可见，可最大化。只有可丢弃的本地控制台会话可执行，独立 appId 不隔离 Windows 剪贴板。

```powershell
$h = '<candidate.json 中的 SHA-256>'
$exe = Join-Path $PWD 'MosaicMind-R04-Test.exe'
$env:WEBVIEW2_USER_DATA_FOLDER = Join-Path $PWD 'webview'
if ((Get-FileHash -LiteralPath $exe).Hash -ne $h -or
    (Test-Path "$env:APPDATA\com.mosaicmind.r04native") -or
    (Test-Path "$env:LOCALAPPDATA\com.mosaicmind.r04native") -or
    (Test-Path $env:WEBVIEW2_USER_DATA_FOLDER) -or
    (Get-NetTCPConnection -LocalPort 9324 -State Listen -ErrorAction SilentlyContinue)) { throw 'Not isolated' }
$env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS = '--remote-debugging-address=127.0.0.1 --remote-debugging-port=9324'
$p = Start-Process -FilePath $exe -PassThru
@{ Id = $p.Id; Path = $exe; FileTime = [string]$p.StartTime.ToFileTimeUtc() } |
  ConvertTo-Json | Set-Content -Encoding UTF8 launch.json
# 等待候选窗口就绪，并确认在前景后，再执行：
foreach ($phase in 'seed','split-clipboard','preview-clipboard') {
  .\node.exe .\check-r04-native.mjs 9324 $p.Id $phase $h
  if ($LASTEXITCODE) { throw "R04 phase failed: $phase" }
}
powershell -NoProfile -ExecutionPolicy Bypass -File .\check-r04-native-downloads.ps1 -Sha256 $h
```

原始证据在 `docs/audit/r04-native-20261122-163245/`（Git 忽略）。`evidence/` 含逐阶段结果、XML、Windows 剪贴板格式、状态快照和原始下载；`image-inspection.json` 含像素统计。截图索引：`split-inline-mathml-menu.png`、`preview-block-mathml-menu.png`、`preview-cancel-other-formula-still-open.png`、`paint-inline-png.png`、`paint-block-jpg.png`。HyperHand ZIP 保存来宾原始工具记录（含初次测试布置失败），SHA-256 `659618025dc2222c822ca0d7c0d5c1f3778a5a0e03ac3432c66f5602fe78c556`；以最终批次计数为准。关闭候选后，来宾可运行 `node.exe evidence/verify-closed-sqlite.mjs "$env:APPDATA\com.mosaicmind.r04native\mosaicmind.db"` 重做只读核对。

仍未验证：Word 桌面粘贴及可编辑性、真人读屏、正式安装版发布验收。SVG、HTML、转义、W04/W07 与 W06/R05 扩展均不在本轮范围。

## 11 月 26 日附加复制验收

按用户确认的范围接入 HTML 与转义。Markdown 预览继续使用 KaTeX；复制只读固定快照，不提取页面 DOM。无富剪贴板权限或公式无效时不静默改写为纯文本，保留菜单以便重试。上游对标见[双引擎基线](../research/CHERRY_FORMULA_CLIPBOARD_BASELINE.md)。

- `node scripts/check-markdown-formula-copy.mjs --capture-clipboard`：38 项通过、控制台错误 0。验收含三个选项逐字复制、两种 MIME 在同一个 `ClipboardItem`、分数与块语义、无效式和拒绝写入、键盘回焦、窄窗高对比模式，以及既有 PNG/JPG 下载回归。证据：`docs/audit/markdown-formula-copy-1795674099027/`。
- 同命令追加 `--negative-stale`：移除共享快照保护后，过期复制断言按预期失败。证据：`docs/audit/markdown-formula-copy-1795674143471/`。
- 浏览器捕获模式不调用系统剪贴板。本轮未验证新格式的 Windows 系统剪贴板、Word 粘贴编辑性或真人读屏；当前会话不是可丢弃的桌面会话，未运行可触碰系统剪贴板的测试。
