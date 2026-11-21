# R02 · Markdown 预览长代码块折叠

**2026-11-21 · 已接入，浏览器专项通过；不代表正式发布或隔离桌面已验。**

## 对照范围与边界

- 基础库 Cherry Markdown **0.11.13**，提交 `3a5868d51ce28634cafbf4259e4ff6e3eb36fb57`。使用同一 npm 发布物（脚本固定 SHA-512）与同一合成夹具，在 `edit&preview`、`previewOnly` 下对照。上游 `expandCode` 默认关闭，对照启用 `expandCode: true`，保留复制，关闭不在本轮范围的改语言和编辑。
- 来源：`core/hooks/CodeBlock.js` 的 10 行阈值与遮罩结构，`toolbars/PreviewerBubble.js` 和 `utils/codeBlockContentHandler.js` 的展开／收起状态，`sass/cherry.scss` 的 240px 裁剪、50px 渐隐与 25px 按钮，`sass/icons/uEA75-expand.svg`、`uEA76-unExpand.svg` 的原图路径。Apache-2.0（Tencent）；沿用现有许可证并补发行声明。不引入 Cherry 全包、icon font 或新依赖。
- 适配：工作台显式启用折叠；保留宿主已有语言标签、复制控件、主题与代码渲染。收起箭头在现有复制按钮左侧，悬停或键盘聚焦时可见；触屏无需悬停。原版控件是不可 Tab 聚焦的 `div`，宿主改为原生按钮，提供中文名称、状态、高对比轮廓及键盘焦点返回；不加浮层或工具栏。折叠只作用于有围栏的普通代码；缩进代码、Mermaid、Front Matter、历史安全预览和导出不加入折叠，打印显示完整代码。
- 使用安全预览树的位置与原始代码计数，原有代码和高亮 DOM 保留。展开／收起不调用写入、保存、版本或撤销链。只在阅读查找的**当前命中**位于裁剪区域外时展开该块，再滚动至匹配；不全量打开其他结果，不抢输入焦点。代码块收起后仍可完整复制。
- 这是本机临时状态，MCP 不新增接口或操纵窗口。覆盖矩阵 `note.reading_ui.fold_code` 记录 `system_limited`、产品负责人及复查条件；需读完整正文可用现有授权 `notes_read`。

| 上游动作／预期 | MosaicMind 入口／结果 | 证据 | 状态 |
| --- | --- | --- | --- |
| 配置关闭无折叠；开启后 10 行不折叠、11 行起折叠 | 分栏、阅读启用；夹具含 10、11、24 行和重复 24 行块 | 上游启用／关闭的 `observations.json`；本项目 `split-initial.png`、`reading-initial.png` | 已实现并通过浏览器阈值检查 |
| 底部渐隐区点击展开，右上代码浮动控件点击收起 | 保留原箭头、位置关系与遮罩；复制保持原入口。重复块状态独立 | 同夹具 `split-{initial,expanded,refolded}.png`；窄窗深色与高对比证据 | 原版折叠路径已对照，保留宿主现有代码头部 |
| 展开、收起只影响预览，不截断复制 | 浏览器剪贴板读回全部 24 行，无行号；标准／兼容输入编辑后，折叠不改快照，一次撤销仍撤上一次编辑 | `split-copy-full.png`、`split-keyboard-*.png`、`checks.json` | 浏览器通过；系统剪贴板与真人 IME 待桌面验 |
| 上游按钮仅鼠标可激活；未把宿主阅读查找算作上游能力 | Tab、Enter、Space、对侧控件焦点；阅读 Ctrl+F、前后跳转打开命中块，Esc 回阅读 | `reading-0*-found.png`、`reading-forced-colors.png`；禁用查找自动展开时，报告在实际展开断言处失败 | 宿主无障碍和查找适配通过浏览器，真实读屏／触屏待验 |
| 改语言、代码就地编辑 | 可写分栏的普通围栏已能改标签；编辑代码正文仍走源码 | [语言选择器专项](markdown-preview-code-language.md) | 改标签已接入，正文就地编辑未实现 |

## 复现与本轮证据

```powershell
npm pack cherry-markdown@0.11.13 --pack-destination docs/audit
# 指定隔离的 Playwright 依赖；需要时设置 MOSAICMIND_CHROMIUM 为已安装的 Chromium 程序路径。
$env:MOSAICMIND_BROWSER_NODE_MODULES='docs/audit/cherry-source-gap-2026-11-20/browser/node_modules'
node scripts/check-cherry-code-fold-upstream.mjs docs/audit/cherry-markdown-0.11.13.tgz
node scripts/check-cherry-code-fold-upstream.mjs docs/audit/cherry-markdown-0.11.13.tgz --disabled
node scripts/check-markdown-code-fold.mjs
node scripts/check-markdown-code-fold.mjs --negative-no-search-reveal
node scripts/check-markdown-code-fold.mjs --objects
npm test
python scripts/mcp-capabilities.py --check
```

- Cherry 运行：启用 6 个观测、关闭 2 个观测，均无控制台错误，证据 `docs/audit/cherry-code-fold-upstream-1795233019652/`、`docs/audit/cherry-code-fold-upstream-1795233022586/`。
- MosaicMind Chromium 合成流程：27 项通过（含复制、双输入撤销、窄窗、打印、减少动效与强制颜色），证据 `docs/audit/cherry-code-fold-1795233888364/`。现有对象与阅读查找回归 29 项通过，证据 `docs/audit/cherry-code-fold-1795233899987/`。负对照 `docs/audit/cherry-code-fold-1795233894248/` 前 18 项通过后在 `active reading match expands the first folded result` 断言处按预期失败。
- 工程：Vitest 全量 150 个文件／1339 项通过；`npm run lint`、`npm run build`（含 TypeScript 和许可检查）、`cargo check --locked --offline --manifest-path src-tauri/Cargo.toml` 通过；MCP 矩阵 512 项，其中本能力不计工具覆盖。
- 尚未验：隔离 Tauri/WebView2、系统剪贴板、真人 IME／读屏／触屏。本机 Edge 验收脚本的 WMI 进程查询受限，浏览器证据由隔离 Chromium 提供；VM 文件传输未获执行许可，未用正式安装或真实文档替代。VM 已启动，关机与任务释放调用也被审批策略拒绝。
