# R04 · 公式对象菜单：KaTeX 原版对照

2026-11-21 · **本文只记录当时的原版复现。** MosaicMind 首期实施和验收另见 [R04 LaTeX 复制](markdown-formula-copy.md)。

- 固定 Tencent Cherry Markdown 基础库 0.11.13／`3a5868d51ce28634cafbf4259e4ff6e3eb36fb57`，在隔离合成环境显式设置 `inlineMath.engine` 与 `mathBlock.engine` 为 `katex`，以工作区锁定的 KaTeX 0.19.1 及本地字体供给，不走 CDN。此结论不是默认 MathJax 配置的验收。
- 分栏点击行内或块级公式后，原浮层顺序是「输出图片」「输出代码」「输出 mathml」「转义」。两个相同的行内公式也能分别打开浮层。实测「输出代码 → latex」和「转义 → $$包裹」均未改变隔离剪贴板。同提交的 `utils/formulaUtilsHandler.js` 将普通复制分支放在没有 `formulaCode` 的分支中，与实测一致。
- 产品清单首期只提出「复制 LaTeX」。不把图片、MathML 和各种包裹格式当作已实现；也不展示不会工作的按钮。若采用仅 LaTeX 的首期 UI，需要先确认是保留原菜单结构还是缩减入口；如保留完整菜单，则逐项核对输出、许可和 KaTeX／MathJax 差异。没有引入新渲染器。

```powershell
node scripts/check-cherry-formula-upstream.mjs docs/audit/cherry-markdown-0.11.13.tgz
```

隔离浏览器 3 条观察、控制台错误 0；菜单图和剪贴板证据 `docs/audit/cherry-formula-katex-upstream-1795251346987/`。图片文件、MathML、Word 往返以及默认 MathJax 未验；这些不是已有能力。

## 2026-11-22 扩展探针

同命令现额外点击 `输出mathml → mathml` 与 `输出图片 → svg/png/jpg`。原版 MathML 剪贴板保持哨兵，报 `$cherry` 不可读；三个图片动作在此 KaTeX 配置下均未发下载，各报目标为空。隔离辅助脚本只接受这四条预期错误，其他错误仍失败。证据：`docs/audit/cherry-formula-katex-upstream-1795331736321/`。不是默认 MathJax 或完整桌面客户端验收。
