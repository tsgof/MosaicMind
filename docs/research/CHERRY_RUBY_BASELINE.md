# Cherry 字上注音：原版基线与兼容边界

**2026-11-26 · 原版与实施前基线。** 用户随后批准独立 `:pinyin` 格式，不采用下述旧语法启用提案；[当前实现与验收](../verification/markdown-pinyin.md)另记。 先走[对标实施与验收](CHERRY_IMPLEMENTATION_BACKLOG.md#对标实施与验收)，对应[差距清单](CHERRY_FEATURE_GAPS_2026-11-26.md#其他差异)。

## 固定基线

使用发布包 `cherry-markdown@0.11.13`（Apache-2.0，固定提交 `3a5868d51ce28634cafbf4259e4ff6e3eb36fb57`，复现脚本验证 npm tarball SHA-512）。独立基础库宿主、`zh_CN`、默认引擎与工具栏，不装拼音库、不注入转换回调；测分栏浅/深色及 `previewOnly`，均为 1200×760。不是 Cherry 桌面端或 Milkdown。

| 观察项 | 原版实测 | MosaicMind 当前 |
|---|---|---|
| 入口 | 主工具栏的「拼」图标，标题菜单右侧、分隔符左侧；悬停标题为「拼音」。阅读模式不显示编辑按钮。上游使用 `ch-icon-pinyin`，不是依赖新组件库的弹窗。 | 写作栏与「插入」均无此动作。 |
| 非空选区 | 选 `重阳` 点击后写入 ` { 重阳 \| 重阳 } `（包括两侧空格），选中 `重阳 \| 重阳`。再次使用去掉标记并选中 `重阳`；撤销恢复包装。默认回调只是回显，不会生成 `chóng yáng`。 | 无写作动作；原始 Markdown 可手工输入。 |
| 空选区 | 插入 ` { 拼音 \| 拼音 } `，选中两个字段及中间分隔符；单次撤销恢复空文。 | 不自动插入。 |
| 正常渲染 | `{汉字\|hàn zì}` 与正文中用空格隔开的 `{例子\|example}` 生成浏览器原生 `ruby`/`rt`。 | 分栏及阅读都保留花括号写法，不改源文件。 |
| 语法边界 | 当前夹具中的无空格连写、紧接中文句号、代码、转义、三个字段、跨行全部未转；一段并排两个标记时，单/双空格样例都只转换后一个。这是发布包整体行为，不能只看 `core/hooks/Ruby.js` 的正则推断。 | 尚无该规则。 |
| 与普通正文的歧义 | `模板 {name\|fallback} 仍可能是普通文字` 也变成一对字上注释。 | 相同源文本目前作为普通正文显示。直接全局开启会改变旧笔记、外部 Markdown 与派生导出的可见内容，虽然原始字节不变。 |

## 历史候选方案（未采用）

建议**原样复用「拼」图标和原版包装/去包装手势，但只在文档明确启用 Cherry 注音后解析旧式花括号**。默认保持既有文档里的 `{name|fallback}` 等文本；不扫描、不静默转换现有文档。启用属于明确的宿主交互差异，先获确认再实施。如果直接全局跟随上游，则需接受上面的可见兼容风险。

- 复用上游图标和浏览器原生 `ruby`/`rt`，保留邻近标题的入口、键盘名称和悬停/焦点提示。不要把上游 `span` 的鼠标事件或全局回调直接搬进宿主；保留两种受支持输入的选区、撤销与 IME。没有拼音字典就不宣称自动注音，不联网。
- 解析仅在可信 Markdown 派生层生成语义节点，不放开用户原始 HTML 或远程资源。标记在行内代码/代码块、转义、行内公式、GFM 分隔符和未启用文档的行为要有负例；原文及 Markdown 快照导出保持字节。HTML／富剪贴板、PDF、DOCX 如无法保持同等注音，应先说明具体格式和回退（例如保留字面标记或正文加括注），不能当作已对齐。
- 写作动作固定当前会话、选区、原文和版本，只走宿主一次局部事务；读模式不开放写入。AI 以同一领域动作或有授权的原文局部补丁为入口，不模拟按钮，不借用启用权限，也不扩旧 v1 枚举。正式落地前确定启用状态从哪读取、如何携带与撤销，并同步能力清单和专项验收。

## 证据

```powershell
npm pack cherry-markdown@0.11.13 --pack-destination docs/audit
node scripts/check-cherry-ruby-upstream.mjs docs/audit/cherry-markdown-0.11.13.tgz
npm test -- src/editor/MarkdownPreview.test.tsx src/services/markdownFormatExport.test.ts
```

如需复跑，沿用开发指南的 `MOSAICMIND_BROWSER_NODE_MODULES`、可选 `MOSAICMIND_CHROMIUM`。原版 8 条观察、浏览器错误 0，见 `docs/audit/cherry-ruby-upstream-1795671592453/`，含 `observations.json`、`01-default-light.png`、`02-default-dark.png`、`03-selection-after-insert.png`、`04-empty-selection.png`。MosaicMind 用同一合成夹具复现 3 条差距、浏览器错误 0；浅/深色和阅读截图见 `docs/audit/cherry-gap-2026-11-26/ruby-local/`。定向测试 2 个文件、26 项通过（`ruby-local/unit.log`）。这些是实施前基线，未验新增行为、隔离桌面、真人 IME/读屏或实际导出排版。
