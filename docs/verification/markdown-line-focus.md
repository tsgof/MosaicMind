# Markdown · 聚焦当前行

2026-11-22 · 工作台已接入；隔离浏览器已验，不是原生桌面发布验收。

在「外观 → 聚焦当前行」开启（默认关闭）。可写源码和分栏左侧保留光标所在的**视觉行**原有颜色，渐淡上下正文；软换行时只保留当前屏幕行。行号、折叠按钮、工具栏和右侧预览不受影响。查找、非空或多个选区、输入法组合过程中，以及光标不在视口内时暂停；系统强制颜色或偏好更高对比度时不淡化。即时编辑、阅读和只读不启用。

此开关与「打字机模式」和收起侧栏的「专注写作」互不依赖。它是本机外观设置，不编辑 Markdown，不移动光标，不主动滚动，不进入撤销、版本、导出或远程动作。`workbench.local_view.line_focus` 登记为本地展示例外，不新增工具。与 Cherry Markdown 0.11.13（`3a5868d51ce28634cafbf4259e4ff6e3eb36fb57`）`Editor.js` 的 `refreshWritingStatus` 对照，沿用按光标屏幕位置划分清晰带的行为；不安装上游监听器或注入样式表规则，复用工作台 CodeMirror 与原生 textarea 测量逻辑。淡化只作用于正文绘制层，保留原主题颜色。

## 复现与结果

```powershell
$env:MOSAICMIND_CHROMIUM = 'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'
node scripts/check-markdown-line-focus.mjs
node scripts/check-markdown-typewriter.mjs
npm test
npm run typecheck
npm run lint
npm run test:markdown-format-render
npm run build
```

- 行聚焦专项 **24 项**通过、浏览器错误 **0**：浅色标准输入、520px 深色兼容输入及含折叠节点的兼容投影；键盘开关、软换行、分栏、非空选区、查找、手动滚开与返回、模拟组合输入、强制颜色、与打字机同时开启、即时编辑及阅读不淡化。证据 `docs/audit/markdown-line-focus-1795350166838/`。
- 打字机回归 **8 组**通过：`docs/audit/markdown-typewriter-1795350044136/`。本机外观设置测试覆盖旧值默认、非法值回退及从持久化重载；`npm test` **163 文件 / 1,439 项**通过。集成测试 **132 项**、类型、lint、写作动作契约、能力矩阵、两个生产 Worker、格式渲染及生产构建通过：`docs/audit/line-focus-engineering-20261122202110/`。
- 同轮复核已有源码块折叠和正文详情：Cherry 与宿主折叠 **2 + 8** 个观测、详情 **2 + 4** 个观测通过。证据 `docs/audit/cherry-source-fold-upstream-1795349307303/`、`docs/audit/cherry-source-fold-host-1795349313200/`、`docs/audit/cherry-details-upstream-1795349323932/` 和 `docs/audit/cherry-details-host-1795349326742/`。
- 未补跑 Tauri / WebView2 专项、实体读屏、真实中文输入法及物理 DPI；源码块折叠与详情仍保留各自[桌面和原生 PDF 待验边界](markdown-block-fold-and-details.md#复现与边界)。
