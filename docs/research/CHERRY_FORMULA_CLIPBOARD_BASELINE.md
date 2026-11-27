# Cherry 单公式附加复制：实测与待确认范围

2026-11-26。基础库 `cherry-markdown@0.11.13`，提交 `3a5868d51ce28634cafbf4259e4ff6e3eb36fb57`；发布包由复现脚本校验 SHA-512。`zh_CN`、分栏 `edit&preview`、1200×760、浅色。同一合成公式分别用本地 KaTeX 和 MathJax 3.2.2 SVG 运行；不走 CDN、不引入生产依赖。Cherry 与 MathJax 均为 Apache-2.0。上游源码路径为 `utils/formulaUtilsHandler.js`、`utils/copy.js` 及 `sass/formula_utils_bubble.scss`。

| 可见入口 | KaTeX 实测 | MathJax SVG 实测 |
|---|---|---|
| 输出代码 → `latex` | 菜单关闭，不写剪贴板 | 同左 |
| 输出代码 → `html` | 发起 `text/html` 写入，内容是独立带命名空间的 MathML，不是可见 KaTeX 布局 | 同为 `text/html` MathML |
| 输出代码 → `svgcode` | 不写剪贴板 | `text/plain` 中含 SVG 和矢量路径 |
| 转义 → `反斜杠`、`$包裹`、`$$包裹` | 三项均关闭菜单、不写剪贴板 | 同左 |

每个动作走真实菜单点击，抓取 `ClipboardItem` MIME 和 Blob 内容，不调用系统剪贴板。六项在两种配置各跑一次，浏览器错误均为 0。源码显示包裹的预期字符串被放在没有公式 payload 的分支，不能把菜单项当成功交付。此前的图片下载与 MathML 纯文本入口见 [R04 专项](../verification/markdown-formula-copy.md)，不在此重算。

## 已批准的实施范围

用户已批准 HTML 与转义，SVG 延后；产品实现和验收见 [R04 附加复制验收](../verification/markdown-formula-copy.md#11-月-26-日附加复制验收)。以下保留实施前的方案。

- 在现有浮层恢复「输出代码 → html」和原顺序的「转义」三项。保留原按钮层级与几何，修复空操作：按上游意图分别复制反斜杠前缀、`$…$`、带首尾换行的 `$$` 公式块。沿用当前公式的固定 LaTeX 快照；不改变 Markdown、保存、撤销或已有纯 LaTeX／MathML／PNG／JPG 行为。
- `html` 复用既有可信度受限的 KaTeX MathML 生成逻辑；以 `text/html` 提供独立 MathML，并建议提供单式 LaTeX `text/plain` 回退（原版实测只写 HTML）。失败保留菜单与原剪贴板，可重试；不抓取整页 DOM，不承诺 Word 粘贴后可编辑。
- 保持生产预览使用 KaTeX。暂不显示 `svgcode` 和 `svg` 按钮，不用 PNG 嵌入 SVG 冒充矢量。若确需真 SVG，再单独评估离线矢量生成器的许可证、分发体积、安全约束和版式差异。这是与原版菜单的可见差异，确认后才修改生产 UI。
- 外部 AI 仍不得触碰系统剪贴板。后续登记相应宿主例外；授权方可用 `notes_read` 读取公式原文。运行每个新 MIME／格式、过期、失败重试、非可信点击和窄窗键盘测试；真实 Windows 剪贴板仅能在可丢弃会话中验，Word 另记。

## 证据

- 上游：`scripts/check-cherry-formula-clipboard-upstream.mjs`，依次传固定 tarball 与 `katex`，或传 tarball、`mathjax` 和本地 `mathjax@3.2.2/es5/tex-svg-full.js`。记录 `docs/audit/cherry-formula-clipboard-katex-upstream-1795673463669/`、`docs/audit/cherry-formula-clipboard-mathjax-upstream-1795673463832/`；含输出代码与转义截图、`observations.json` 和浏览器错误记录。
- 本地：`node scripts/check-markdown-formula-copy.mjs --capture-clipboard` 26 项通过、浏览器错误 0，记录 `docs/audit/markdown-formula-copy-1795673621509/`。追加 `--negative-stale` 后在过期复制断言按预期失败，记录 `docs/audit/markdown-formula-copy-1795673634258/`。捕获模式没有访问系统剪贴板。
- 定向：`npm test -- src/services/markdownFormulaSource.test.ts src/editor/MarkdownPreview.test.tsx`，17 项通过。本轮只复核基线，未改产品行为，未进行 Windows 系统剪贴板或 Word 验收。
