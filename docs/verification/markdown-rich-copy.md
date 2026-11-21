# W03 · 整篇 Markdown 复制为富文本

**2026-11-21 · 已接入；Chromium 和隔离 Windows 系统剪贴板通过，Microsoft Word 未验。**

## 对照范围

- 固定基准：Cherry Markdown **0.11.13** 基础库，提交 `3a5868d51ce28634cafbf4259e4ff6e3eb36fb57`，用校验 SHA-512 的 npm 包。`copy` 不在库默认工具栏，显式配 `toolbars.toolbar: ['copy']`；`edit&preview`、`editOnly` 的实际按钮名为「复制内容」，`previewOnly` 顶栏隐藏。本对照不是 Cherry 桌面导出或侧栏其他命令。
- 复用顶栏按钮的原复制／对勾图形（`sass/icons/uEA51-copy.svg`、`uEA46-ok.svg`）及 `toolbars/hooks/Copy.js` 的等待／成功／复位顺序。Apache-2.0，来源见发行声明。宿主放在「查找」旁，以「复制整篇为富文本」区分选区复制；成功须等剪贴板承诺完成，失败显示原因并可重试。源码、分栏、即时编辑有入口；纯阅读不新增对照配置之外的入口。
- 点击时捕获活动草稿的同一份 `source`，不等待预览追上，也不自动保存。Worker 解析固定快照，HTML 复用导出序列化的独立剪贴板配置；`text/plain` 是原 Markdown（包括原空格和结尾换行，目标系统可转换换行编码），`text/html` 是安全片段及可移植的行内样式。一次 `ClipboardItem` 写两种格式，不接管 `Ctrl+C`，没有静默纯文本降级。切走文档且 HTML 尚未交付时不提交旧片段。
- 不复制编辑器 DOM、来源坐标、工具按钮、样式表、图像或资源地址；图片以替代文本占位，HTML 只保留安全 HTTP(S) 和现有文内锚点。数学使用公式源文本，Mermaid 保留代码，不读取受管图片或联网处理公众号适配。纯文本仍完整保留用户主动复制的原 Markdown。空文档/262144 UTF-16 以上原文、超过 2 Mi UTF-16 的 HTML 或 12 秒解析超时均失败；可用既有文档导出。
- 系统剪贴板只接收本机用户动作。`note.reading_ui.copy_rich_document` 在 MCP 矩阵是 `system_limited`；授权 `notes_read` 或现有快照导出是替代入口，没有新增写入、保存或撤销权限。

| 上游动作／预期 | MosaicMind 操作／结果 | 验证结论 |
| --- | --- | --- |
| 源码、分栏顶栏图标 → 处理 → 对勾；纯预览顶栏隐藏 | 原图标及状态顺序；保留键盘，禁用重复在途动作，失败不报成功 | 上游 3 个运行观测完成；浏览器证明键盘、加载、系统拒绝与重试 |
| 一次写 HTML 与原 Markdown | 标题、列表、粗体、表格、对齐、代码缩进和有效链接分别粘入富文本／纯文本目标 | Chromium 真粘贴；隔离 WebView2 写出 `HTML Format` 与 `UnicodeText`，另用 Windows Edge 离线双目标粘贴通过 |
| 全文复制，不修改编辑器选区或内容 | 原选区、版本、保存状态和普通 `Ctrl+C` 均不变；并行编辑不影响已点击快照 | Chromium 通过；去掉 HTML 表示后在双 MIME 断言处按预期失败 |
| 上游复制预览及处理图片 | 改用安全快照；占位，不加载图片，不泄露受管资源地址或安全内部 DOM | 清洗单测、浏览器离线流程通过；公众号和图片内嵌不支持 |

## 复现与证据

```powershell
npm pack cherry-markdown@0.11.13 --pack-destination docs/audit
$env:MOSAICMIND_BROWSER_NODE_MODULES='docs/audit/cherry-source-gap-2026-11-20/browser/node_modules'
# 浏览器路径如果与 Playwright 安装版本不匹配，用 MOSAICMIND_CHROMIUM 指定。
node scripts/check-cherry-rich-copy-upstream.mjs docs/audit/cherry-markdown-0.11.13.tgz
node scripts/check-markdown-rich-copy.mjs
node scripts/check-markdown-rich-copy.mjs --negative-no-html
npm test
python scripts/mcp-capabilities.py --check
```

- 上游 `docs/audit/cherry-rich-copy-upstream-1795236461379/`；MosaicMind Chromium **13 项**通过且无控制台错误，证据 `docs/audit/cherry-rich-copy-1795238192688/`。负对照 `docs/audit/cherry-rich-copy-1795237502062/` 执行实际工具栏操作后在缺失 HTML 断言失败。
- Windows 11 隔离 appId `com.mosaicmind.w03copy.smoke20261121`，独立 SQLite 与 Edge profile。原生证据 `docs/audit/w03-native-20261121/`：候选 EXE 哈希与进程身份、Windows 剪贴板格式、严格 UTF-8 片段（1369 字节）、双目标粘贴截图及 UIA 通过断言。`scripts/check-markdown-rich-copy-cf-html.ps1` 重验原始字节偏移、中文字、代码换行与原 Markdown；早期 ANSI 读取／源码中高亮标签导致的验证器误判已校正，最终原生断言通过。桌面候选先于最终超时错误的 `cause` 保留修订；最终工作树已重跑构建。验收后测试窗口和 VM 正常关闭。
- 工程：全量 152 个测试文件／1343 项通过；写作工作台浏览器回归 47 项通过（`docs/audit/cherry-workbench-1795237963036/`）。Lint、TypeScript／Vite 生产构建、Rust `cargo check --locked --offline`、MCP 514 项生成矩阵检查均通过。
- Word 未装在隔离 VM，未验证实际 Word / 微信公众号的排版、其他系统的剪贴板或真人 IME、读屏；未使用正式身份、真实笔记或外部网站替代验收。
