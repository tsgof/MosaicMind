# R03 · Markdown 脚注原地预览

**2026-11-21 · 已接入，浏览器专项通过；不代表真人读屏或隔离桌面验收。**

## 复用与适配

- 对照 Cherry Markdown **0.11.13** 基础库，提交 `3a5868d51ce28634cafbf4259e4ff6e3eb36fb57`，核对固定 SHA-512 的 npm 发布物。`edit&preview` 与 `previewOnly` 均使用默认 `footnote.bubbleCard`，不依赖桌面端或插件。
- 复用 `utils/footnoteHoverHandler.js`、`Cherry.config.js` 的编号／标题、富内容与底部容器结构，以及 `sass/previewer.scss` 的 200–500px 内容宽度、10px 内边距、5px 圆角、阴影和 5px 锚点间距。保留首段 `[n]` 回链。在已有 MIT `@floating-ui/react` 0.26.28 上实现原版优先上方、空间不足放下方的定位，并按实际视口避让、重算。不复制上游 `innerHTML` 或渲染回调；Apache-2.0 的复用来源见发行声明。无新包、图标或字体。
- 宿主保留已有 GFM 定义语法和出现顺序，不更改原文标号、文末脚注、导出或历史安全预览。富内容投影自同一份净化后的 HAST，不复制元素 ID 或源码位置，也不挂载图片加载器、任务切换、链接编辑、表格写入或代码工具。正文更新时旧卡片失效；缺定义不生成卡片。卡内可显式点击安全 HTTP(S) 链接，经已有打开链接命令，不在 WebView 内导航或自动加载外部资源。
- 宿主无障碍适配：Tab 聚焦编号也打开；↓ 进入卡片，Tab 可到其中的外链；Esc 关闭并在需要时恢复引用焦点。保持正文编号的 Enter／单击跳转；卡内 `[n]` 返回触发引用，文末多个 GFM 回链仍保留。防溢出、强制颜色与离开后隐藏不改变正文布局。没有触屏独立悬停入口；触屏点击继续走原跳转。
- 本机临时只读视图，不提供远程窗口 API。覆盖矩阵 `note.reading_ui.footnote_card` 记为 `system_limited`；获授权的 `notes_read` 仍可读取原文，无新增正文写入、保存、撤销或工具契约。

| 上游动作／预期 | MosaicMind 入口／结果 | 证据与状态 |
| --- | --- | --- |
| 默认悬停在引用上显示邻近卡片；标题、富文本、分行与 `[n]` 回链 | 分栏、阅读复用结构和几何；切换到另一引用显示正确定义，没有定义不触发 | 同夹具 `split-rich.png`、`reading-rich.png`／`reading-keyboard.png`；浏览器通过 |
| 普通点击跳至脚注，回链返回；重复引用共用定义 | 保留正文跳转，回链定位具体触发位置；ASCII、混合大小写与 Unicode 引用可用 | `checks.json`；浏览器及解析测试通过 |
| 上游聚焦不显示卡片，Esc 不关闭 | 宿主 Tab、↓、Esc；用原生锚点保持正常跳转及键序 | `reading-keyboard.png`、`reading-forced-colors.png`；浏览器通过，读屏待验 |
| 卡片随滚动重定位 | 窄窗、缩放防溢出，引用离开视口时不显示孤立卡片；旧快照不复用 | `reading-edge.png`、`reading-zoom.png`；浏览器通过 |
| 上游富内容是 HTML；其中允许链接 | 使用安全树投影，浏览器不发送外链或外图请求，显式打开链接只进入原宿主调用边界 | 浏览器通过；实际系统浏览器启动和触屏未测 |

## 复现与证据

```powershell
npm pack cherry-markdown@0.11.13 --pack-destination docs/audit
# 指定隔离 Playwright 依赖；如版本不匹配，用 MOSAICMIND_CHROMIUM 指定 Chromium 可执行程序。
$env:MOSAICMIND_BROWSER_NODE_MODULES='docs/audit/cherry-source-gap-2026-11-20/browser/node_modules'
node scripts/check-cherry-footnote-upstream.mjs docs/audit/cherry-markdown-0.11.13.tgz
node scripts/check-markdown-footnote.mjs
node scripts/check-markdown-footnote.mjs --negative-no-hover
npm test
python scripts/mcp-capabilities.py --check
```

- Cherry 4 个运行观测通过，原始截图与样式、定位记录在 `docs/audit/cherry-footnote-upstream-1795234492606/`。
- MosaicMind Chromium 合成验收 27 项通过，无控制台错误，证据 `docs/audit/cherry-footnote-1795235537779/`。负对照 `docs/audit/cherry-footnote-1795235543196/` 禁用真实悬停入口，在卡片未出现断言处失败。
- 既有对象与阅读回归 29 项、R02 折叠回归 27 项通过，证据 `docs/audit/cherry-code-fold-1795235571764/`、`docs/audit/cherry-code-fold-1795235580136/`。
- 工程：Vitest 151 个文件／1342 项通过，Lint、生产构建（含类型和许可证检查）、Rust `cargo check --locked --offline` 通过；MCP 矩阵生成与复核为 513 项，本能力不计工具覆盖。
- 浏览器不是原生读屏、WebView2 或真实系统外链验收；没有使用正式安装、真实笔记或真实外部网站代替。
