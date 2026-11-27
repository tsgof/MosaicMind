# R04 · 便携公式 SVG

2026-11-26 · 分栏与阅读预览的公式浮层新增「输出图片 → `svg`」和「输出代码 → `svgcode`」，沿用原菜单顺序、键盘进入和回焦。两项产物一致。需要继续编辑时使用现有「输出代码 → `latex`」，SVG 不包含完整 LaTeX 源码。

## 原版对照与已确认差异

固定 Cherry Markdown 0.11.13，提交 `3a5868d51ce28634cafbf4259e4ff6e3eb36fb57`；原版 MathJax SVG 配置、`zh_CN`、浅色、1200×760 分栏。见[上游基线与原型](../research/CHERRY_FORMULA_SVG_BASELINE.md)。

| 原版动作 | 当前实现 | 状态 |
|---|---|---|
| 输出图片 → `svg`（PNG、JPG 之前）下载 `formula.svg` | 同入口、同文件名；用固定公式快照离线排版，不直接序列化预览 DOM | 已接入；生产浏览器落盘、结构和像素已验 |
| 输出代码 → `svgcode`（`latex`、`html` 之后）复制 `text/plain` | 同入口、同 MIME；与下载逐字相同 | 已接入；生产浏览器捕获已验 |
| 从可见 MathJax 预览导出 | 经确认仍用 KaTeX 预览；导出独立排版，中文转路径，不依赖接收端字体 | 已确认差异；不承诺与预览像素一致 |
| 原版允许未知字形保留为文本 | 不输出接收端可能缺字的 SVG；提示不支持字符及 Unicode 码位，可返回 LaTeX 或尝试现有 PNG | 已确认差异；不静默替字、不使用位图冒充矢量 |

## 实现与边界

- KaTeX 以不受信任模式生成单式 MathML；SVG 路径拒绝请求 HTML/外链命令、异常/过大输入和变体选择控制符。不发送网络媒体请求，也不把公式交给加载器。使用 MathJax 3.2.2 Apache-2.0 的本地 MathML/SVG/LiteAdaptor（没有 TeX、菜单或语音扩展），`fontCache:none`。OpenType.js 1.3.4 MIT 用于读取本地 Noto Sans SC 常规 WOFF（Fontsource 5.2.8，OFL-1.1，见 `vendor/formula-noto-sans-sc/README.md` 和产品声明）。
- 仅显式 SVG 动作加载约 1.48 MB 的矢量 JS；确实遇到候选中文字符才加载 3,077,588 字节字体资源（OpenType.js 与索引所在块约 320 kB）。这是本轮生产构建产物，不是安装包压缩增量。普通预览不加载 SVG 生成器，纯数学导出不加载字体。
- 支持有轮廓的常规 Han 和部分 CJK 标点（同一 SC 字形约定，支持盘点不等于全 Unicode）。组合/变体控制、要求文字加粗斜体的回退和缺字不静默降级。轮廓宽高、基线和侧承参与原布局计算，SVG 边缘留小量安全边。SVG 重新按元素/属性白名单生成，禁止可见文本、外链、字体、位图和活动元素；仅含通用无障碍标题和图形。原始 LaTeX 可从原独立入口复制。
- 可信点击或键盘触发后显示真实处理状态，剪贴板承诺在同一手势启动并延迟提供字节；关闭菜单、切文档或预览过期时拒绝未交付结果。失败不写剪贴板、不下载半成品，未关闭菜单时可重试。不改变正文、修订、会话或撤销。
- `note.formula_ui.copy_svg` 与 `download_svg` 在覆盖矩阵独立登记，不把系统剪贴板和本机下载目录授权给 AI，不修改冻结 v1。替代：在授权范围以 `notes_read` 读取原文后由调用方转换。负责人：产品负责人；复查条件：批准独立的公式快照到受限 SVG 产物契约及授权、大小和错误验收。

## 自动验收

```powershell
npm test -- src/services/markdownFormulaSvg.test.ts src/services/markdownFormulaSource.test.ts
node scripts/check-markdown-formula-svg.mjs
node scripts/check-markdown-formula-copy.mjs --capture-clipboard
node scripts/check-markdown-formula-copy.mjs --capture-clipboard --negative-stale
```

- 合成生产浏览器 `docs/audit/markdown-formula-svg-1795701714127/`：14 项、控制台错误 0。在桌面 CSP 下验证延迟加载、中文生僻字 `龘` 与简繁标注、产物解码（21 个路径，画布四边无墨迹）、暗色高对比窄窗及键盘焦点、缺字 `𠮷` 保留剪贴板、拒绝不可信外链、拒绝写入和重试、加载期间切文档。真实系统剪贴板另见下节，不从浏览器捕获模式推断。
- 现有公式格式回归 38 项、控制台错误 0（`docs/audit/markdown-formula-copy-1795702589750/`）。破坏同步守卫的负例在「过期预览不得写入剪贴板」断言按预期失败，日志 `docs/audit/formula-svg-assets/negative-stale.log`。

## 隔离 Windows 桌面验收

- Windows 11 build 22621、WebView2 `158.0.4370.33`，独立 appId `com.mosaicmind.r04svg20261126220303`、独立 WebView2 profile 和仅一份合成笔记。分栏、阅读分别用可信操作复制，Windows `UnicodeText` 实读为同一 SVG；两模式缺字均保留原剪贴板，源码、会话、版本、SQLite 行与修订全等。
- 默认下载目录实盘生成 `formula.svg`，逐字等于分栏与阅读剪贴板；SHA-256 `27c141962a8b8a2b9c4bd9159f4e5f7bf20d0386900a04c893d3782a85606e42`。来宾未发现 Noto Sans SC/CJK 系统字体，用独立 Edge profile 直接打开下载文件，目验简繁和 `龘` 可见。未验 Word、其他矢量应用和人工读屏。证据 `docs/audit/r04-native-20261126-220303/` 下 `guest-evidence/` 与 HyperHand ZIP。
- 复现：执行 `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/build-r04-native.ps1 -PortableSvg`，沿[原桌面复现规约](markdown-formula-copy.md#复现来宾限定)使用候选清单中的独立 appId、EXE SHA-256、全新 WebView2 profile 与空库。仅在可丢弃 Windows 会话里执行 将辅助脚本 `check-external-video-native.mjs` 与原脚本放在同目录，再执行 `check-r04-native.mjs <port> <pid> <phase> <sha256> <appId>`，依次用 `seed`、`split-vector`、`preview-vector`。确认下载目录无同名文件，逐字核对 `formula.svg` 与 `evidence/split-svg-clipboard.svg`、`evidence/preview-svg-clipboard.svg`，再在没有导出字体的独立查看器打开。

工程默认九项通过：`docs/audit/checks-20261126-220647-56e1a28d/`，全量 Vitest 199 个文件、1,620 项；另有隔离 `--no-bundle` Windows Release。未改 Rust 或冻结 MCP schema，未运行完整发布矩阵。
