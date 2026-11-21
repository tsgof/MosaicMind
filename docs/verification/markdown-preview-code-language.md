# R02 · Markdown 预览代码块切换语言

**2026-11-21 · 已接入。** 可写分栏中悬停代码块，在左上角选择语言；也可 Tab 聚焦后用原生下拉框键盘操作。选中即应用，只改变围栏首行的语言标签，可撤销一次；取消选择不写。代码内容、附加参数、围栏和换行不变。沿用[长代码块折叠](markdown-preview-code-fold.md)、全文复制和阅读预览。不增加代码正文原位编辑。

## 固定上游与对照

Cherry Markdown 基础库 0.11.13，commit `3a5868d51ce28634cafbf4259e4ff6e3eb36fb57`。同一合成夹具对照 `changeLang=true`、`editCode=false`、`expandCode=true`；浅色 1200×760、深色窄窗、纯预览。原生 `select`、顺序和样式来自 `utils/code-preview-language-setting.js` / `sass/cherry.scss`（Apache-2.0），保留左上角外观和原 chevron，适配工作台配色、键盘焦点、高对比、触屏和窄宽，不引入 Cherry 全包、额外渲染器或 icon font。声明由 `scripts/editor-license-notices.mjs` 生成。

| 上游动作／结果 | MosaicMind 入口／结果 | 证据与状态 |
|---|---|---|
| 分栏悬停显示原生选择器；已知标签预选，空或未登记显示 `Choose here` | 保留左上位置和原生交互；宿主静止时保留语言标签，聚焦可见；已知标签按原始语言 token 匹配 | 上游 `01/02/05/07/10`，宿主 `r02-01/02/06`；已对照 |
| 132 个可选标签，另有禁用占位；包含 `mermaid` | 按批准边界保留其余 131 个普通选项及顺序；没有高亮器时以纯文本呈现；不切换 Mermaid 或引入专用渲染器 | 上游菜单快照、宿主选择与 `r02-04`；已批准差异 |
| 选 `typescript` 立即修改第二个同名块；一次撤销复原 | 现有事务对固定目标做一次局部补丁；鼠标、键盘、撤销及取消走同一控件，不写邻块 | 上游 `03/04/11`，宿主 `r02-03`、原生 `r02-native-select`；通过 |
| 空标签选 `python` 吞掉夹具首行；带 `title=demo` 的 info string 选语言后丢掉参数 | 不照搬 DOM 顺序、正则选区或写回缺陷。精确保留代码与所有参数；附加参数不影响按原标签预选 | 上游 `06/08/09`，底层专项、宿主 `r02-04`、原生 SDK；通过 |
| 该上游夹具的 `~~~` 未渲染成代码块；纯预览不显示选择器 | 按宿主已有 CommonMark 支持闭合反引号/波浪线两种顶层围栏；不适用于缩进、未闭合、引用/列表内、Mermaid 或只读阅读 | 上游 `12`，宿主 `r02-05/07` 与负例；通过 |

## 正文边界与 AI/MCP

`planMarkdownCodeLanguage` 核对解析树、围栏、精确 UTF-16 标签和快照；新源码复检代码值、参数和围栏范围。无变化不写。UI 在打开/聚焦选择器时固定活动会话、版本、revision 和原文；过期、只读、输入法候选或已有未应用对象编辑不提交。大文档超过 262,144 UTF-16 单元时保留源码编辑。展开/收起状态与复制仍使用原逻辑。

`markdown_code_language_query_v1` 分页定位符合范围的标签，不返回代码正文；`markdown_code_language_set_v1` 提供合法标签、预期 token、明确位置和完整固定原文。查询需 `read + draft_read`，修改另需 `edit`；沿 `notes_patch` 和原 `operationId`、`operations_get/cancel/retry`，不保存、不读取或控制本地菜单。旧 schema 不变；[MCP 覆盖矩阵](../mcp/capabilities.csv)登记本地菜单例外及复查条件。

## 复现与证据

```powershell
node scripts/check-cherry-code-language-upstream.mjs docs/audit/cherry-markdown-0.11.13.tgz
$env:MOSAICMIND_BROWSER_NODE_MODULES='docs/audit/cherry-source-gap-2026-11-20/browser/node_modules'
$env:MOSAICMIND_CHROMIUM="$env:LOCALAPPDATA\ms-playwright\chromium_headless_shell-1228\chrome-headless-shell-win64\chrome-headless-shell.exe"
node scripts/check-markdown-code-fold.mjs --language
node scripts/check-markdown-code-fold.mjs
node scripts/check-markdown-code-fold.mjs --objects
powershell -ExecutionPolicy Bypass -File scripts/run-markdown-chart-desktop.ps1 -Scenario code-language
npm test -- --maxWorkers=4
python scripts/mcp-capabilities.py --check
```

- 上游 **12 项观测、控制台错误 0**（固定 tarball 哈希、独立 Edge profile）：`docs/audit/cherry-code-language-upstream-1795240606541/`。
- Chromium 新入口 **20 项**，控制台错误 0：`docs/audit/cherry-code-language-1795241998812/`，覆盖深浅色、窄窗、高对比、两种输入、旧快照、单次撤销、折叠/复制和 MCP。没有以合成浏览器代替原生 SDK 或人工验收。
- 折叠回归 **27 项**，已有对象操作回归 **29 项**：`docs/audit/cherry-code-fold-1795241787716/`、`docs/audit/cherry-code-fold-1795241796415/`。全量 **156 文件／1,402 项通过**，Lint、类型检查、生产构建与 530 项能力矩阵校验通过。
- 隔离 Windows Release **36 项原生/SDK 检查、5 项正常重启检查**通过，控制台错误 0。核实独立 appId、EXE 和 SQLite，WebView2 下拉键盘操作、一次撤销、真实 stdio/named-pipe SDK 写入与幂等，正常关闭后重启还原精确正文和语言标签。证据：`docs/audit/cherry-code-language-desktop-20261121142053/`。
- 2026-11-21 补跑发现，高对比与减少动效并用时，通用 `.01ms` transition 让已聚焦的选择器首个样式读取仍是透明。原有同一断言在未改样式时可复现（诊断 `cherry-code-language-1795248334949/`）；仅对该选择器在减少动效时禁用 transition 后，浏览器 20 项通过（`cherry-code-language-1795248381229/`）。未改变布局、操作或写入逻辑。
- 真人 Windows 中文输入法、读屏、触屏设备与完整模型会话仍待验。
