# Markdown · 状态栏结构统计

在底部状态栏展开「统计详情」查看**全文**的源码行数、段落数、Markdown 图片数和代码块数。原有全文字数、选区字数和主光标行列号仍在原处。结构一律按全文计算，切换选区、选项卡或详情展开状态不会改变计数。

## 统计口径

- **行数**：逻辑源码行，含空行与末尾换行后的空行；空文档为 1 行。CRLF 算一次换行，自动折行不增加行数。
- **段落**：解析得到的 Markdown 段落，包括列表、引用和正文详情／选项卡中的段落；不把标题、分组标签或代码块算成段落。图片若独立成一个 Markdown 段落，该段落也计数。
- **图片**：按解析出的 Markdown 图片引用次数计（直接、引用式及受管图片包装），不要求实际加载，也不按资源去重。原始 HTML、代码围栏内的字面标记和未支持指令中的图片不计。
- **代码块**：围栏和缩进代码块均计；行内代码不计。

复用当前文档版本的 Markdown Worker/AST；不按渲染 DOM 或选区重解析，不接受过期文档计数为当前值，不修改源码或持久偏好。

## 对照与复现

固定 Cherry Markdown 0.11.13（`3a5868d51ce28634cafbf4259e4ff6e3eb36fb57`）配置 `toolbars.toolbar: ['wordCount']`。实测按钮循环：字数统计 → 字符／单词／行 → 段落／图片／代码 → 中文／英文／数字／符号。宿主保留这些结构指标，但合并在一次展开中，并沿用更严格的逻辑行、Markdown AST 及既有中英文口径，不引入四档偏好。基线 `docs/audit/cherry-structure-stats-upstream-1795358434254/`。

```powershell
$env:MOSAICMIND_CHROMIUM='C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'
node scripts/check-markdown-structure-stats-upstream.mjs docs/audit/cherry-markdown-0.11.13.tgz
node scripts/check-markdown-structure-stats.mjs
node scripts/check-markdown-structure-stats.mjs --negative-hide-structure
node scripts/check-markdown-cursor-position.mjs
node scripts/check-ui-workbench.mjs --viewport-only
npm test -- src/editor/markdownDerived.test.ts
```

- 状态栏专项 **5 项通过**，浏览器无错误：键盘、多选区、编辑及撤销、410 px 阅读、换文档。证据 `docs/audit/markdown-structure-stats-1795358641165/`。隐藏结构详情的负对照按预期失败。
- 行列号 **17** 项、工作台视口 **56** 项回归通过。负对照及回归日志 `docs/audit/markdown-structure-stats-browser-20261122-224451.log`；截图 `docs/audit/markdown-cursor-position-1795358697906/`、`docs/audit/ui-workbench-1795358708860/`。
- 全量测试 **1,478** 项、集成测试 **132** 项通过，工程日志 `docs/audit/checks-20261122-224427-187881e1/`。
- 未做原生 WebView2、实体读屏、真实 IME 和物理 DPI 验收。
