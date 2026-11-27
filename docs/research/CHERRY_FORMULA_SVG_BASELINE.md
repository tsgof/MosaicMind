# Cherry 单公式 SVG：原版补验与离线方案

2026-11-26 · **历史研究：已验证原版两个入口及离线原型。** 以下原型保留了接收端字体依赖；最终按确认方案转为轮廓，见[生产实现及验收](../verification/markdown-formula-svg.md)。

## 原版对照

基础库 `cherry-markdown@0.11.13`（提交 `3a5868d51ce28634cafbf4259e4ff6e3eb36fb57`），`zh_CN`、浅色、1200 × 760 分栏；加载本地 `mathjax@3.2.2/es5/tex-svg-full.js`，不走 CDN。用同一个合成行内式 `x^2+1` 实际操作：

| 原版入口 | 实测产物 | MosaicMind 现状 |
|---|---|---|
| 输出图片 → `svg`（在 `png`、`jpg` 之前） | 实际下载 `formula.svg`。文件含 SVG 路径，无 `<image>`。 | 仅 PNG、JPG。 |
| 输出代码 → `svgcode`（在 `latex`、`html` 之后） | 捕获 `ClipboardItem` 中的 `text/plain`，内容含 SVG 与路径。 | 未提供。 |

原版观察共 7 项，控制台错误 0；下载后 Markdown 仍逐字等于原夹具。证据：`docs/audit/cherry-formula-clipboard-mathjax-upstream-1795700121985/`，含 `svg-download.png`、`latex.png`、`upstream-formula.svg` 和 `observations.json`。捕获模式不访问 Windows 剪贴板。

## 宿主原型与取舍

原型用 KaTeX 的 `trust:false` MathML（选项与现行单公式输出一致）作为输入，再交给 MathJax 的 `mml-svg.js` 生成 SVG。用固定 `mathjax@3.2.2` 发布件（包声明 Apache-2.0；脚本锁定单文件 SHA-256），文件 1,945,224 字节，gzip 后 635,223 字节；这不是生产构建的实测增量。用 `fontCache:'none'` 令数学字形直接写为路径，不依赖共享 SVG 字形缓存。

| 夹具 | 结果 |
|---|---|
| 行内式、独立分数、矩阵 | 生成含路径的 SVG；把每一份独立 SVG 重新作为图片加载，均解码并绘制出非透明像素。两端都能读出相同公式结构，但字形和排版不保证与 KaTeX 像素一致。 |
| `x+\text{中文}` | 可绘制，但中文字仍是 SVG `<text>`，接收端需要有字形的字体，不承诺全路径或跨平台外观一致。 |
| 外链 `\href`、`\includegraphics` | KaTeX 把这两个夹具降为可见的红色命令文本；SVG 未生成链接、图片等活动节点，无外部请求。这组负例不能替代生产导出白名单。 |
| 未知命令 | KaTeX 拒绝，未产生 SVG。 |

证据：`docs/audit/cherry-formula-svg-probe-1795700073280/`，含两列对照 `katex-and-svg.png`、SVG 文件、请求、控制台与结果；未访问真实库、剪贴板或网络媒体。现有公式输出回归：定向 Vitest 17 项；Edge 捕获模式 38 项（`docs/audit/markdown-formula-copy-1795700164902/`）。未执行桌面物理剪贴板或 Word 验收。

## 推荐生产范围（需确认）

- 保留 KaTeX 预览；只在点击 `svg` 或 `svgcode` 时从本地按需载入 MathJax 的 MathML → SVG 引擎。复用现有 Cherry 公式菜单和原版顺序；两个动作共享同一公式固定快照和生成服务。下载 `formula.svg`，纯文本复制同份 SVG；不改源码、不新增保存或撤销。与原版直接导出可见 MathJax 的差异：**另行排版、安装包增量、部分字符依赖接收端字体**。
- 生产接入前核对分发声明、CSP、本地构建增量和冷启动时延；按固定源码/会话、现有输入边界及明确输出预算生成。验 SVG 元素与属性白名单，拒绝活动内容、外部资源和过预算输出；不把错误退化当成功，失败可见且可重试，不覆盖剪贴板；异步结束重验同一快照。不得把 PNG 包进 SVG 兜底。
- AI 不获得系统剪贴板；共用生成语义。如对外开放，单独注册授权的公式快照→SVG 产物动作，不改冻结 v1。接入前记录版本、权限与范围，验证过期、拒绝、无副作用及与 UI 的产物一致性。
- 产品验收按公式专项：补分栏／阅读、行内／独立式、浅深色、高对比及窄窗键盘；跑原版相同操作、过期／失效／失败重试负例和现有格式回归；隔离 Windows 验实盘下载、原生剪贴板与真实粘贴。原型的结果不计作产品验收。

## 复现

在仓库根目录运行，使用本地固定包和现有隔离 Playwright 支架。`MOSAICMIND_CHROMIUM` 可指向本机 Edge；脚本启动独立浏览器进程。

```powershell
$mathjax = 'docs/audit/formula-clipboard-probe/node_modules/mathjax/es5'
$cherry = 'docs/audit/cherry-gap-2026-11-26/cherry-markdown-0.11.13.tgz'
node scripts/check-cherry-formula-clipboard-upstream.mjs $cherry mathjax "$mathjax/tex-svg-full.js" --svg-download
node scripts/check-cherry-formula-svg-probe.mjs "$mathjax/mml-svg.js"
```
