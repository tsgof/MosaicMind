# W05 · 打字机视口

2026-11-21 · **已接入。** 「外观 → 打字机模式」默认关闭，开启后在可写的源码／分栏中把光标所在的视觉行维持在编辑区从上往下约 **40%** 的位置。手动滚开、查找、目录跳转或阅读往返不被拉回；再次键入或用方向键移动光标时恢复锚定。该偏好只保存在本机，不写文档；不改变「专注写作」或即时／阅读模式。

## 原版对照与确认范围

以 `cherry-markdown@0.11.13`、`3a5868d51ce28634cafbf4259e4ff6e3eb36fb57` 的校验发布包为准，用同一合成文档实测 1200×700 浅色分栏与 640×560 深色源码。原版只有 `setWritingStyle('typewriter')` API，工具栏切换前后不变；同提交的桌面适配默认 `normal`。没有移植 `focus` 遮罩或另做工具栏。开关使用宿主原外观设置和持久化逻辑，缺省或不合法旧设置回退到关闭。

| 上游动作／实际结果 | MosaicMind 行为 | 证据与范围 |
| --- | --- | --- |
| 首尾留白分别是 40%／60%，光标所在视觉行约 40%；启用／关闭不改正文 | 保留原几何，直接调整现有 CodeMirror 滚动区或兼容 textarea，不增滚动容器；关闭移除留白，不把光标带回旧位置 | 浏览器两种输入的文首、文尾和开关；Windows 实际 textarea 首尾／重启 |
| 同一软折行段落的不同视觉行、方向键、键入与撤销可重新锚定 | 测量真实视觉行；CodeMirror 虚拟视口暂不稳定时先根据已有行块估算，再用真实光标坐标校正。只滚动，不重写选区、原文或历史 | 两种输入、640px 深色、减少动效，无平滑滚动 |
| 手轮离开后不主动拉回；查找命中却会重新锚定 | 手动滚动、查找、目录和阅读返回对滚动拥有优先权；合成组合输入不响应锚定。首期不覆盖即时／阅读／只读 | 用户确认差异；双输入下手轮、查找、目录、阅读往返、模式与合成 IME 实测 |
| 分栏滚动联动 | 沿用现有同步与反向写入保护；同步基于真实内容，排除临时上下留白，设置／尺寸导致的瞬时布局变化不移动预览 | 标准和兼容输入下，源码滚到末尾带动分栏，手动滚预览也带动源码并保持稳定 |

40% 比例及留白来自 Cherry `Editor.js` 的 `refreshWritingStatus`／`scrollCursorToCenter`，Apache-2.0 记录于 `public/EDITOR-THIRD-PARTY-NOTICES.txt`；不安装上游光标监听器、运行时或新依赖。`workbench.local_view.typewriter` 是本机选项例外，不开放远程光标和窗口控制，不扩充冻结 v1。

## 复现与证据

```powershell
node scripts/check-cherry-typewriter-upstream.mjs docs/audit/cherry-markdown-0.11.13.tgz
$env:MOSAICMIND_BROWSER_NODE_MODULES = (Resolve-Path docs/audit/cherry-browser-tools/node_modules).Path
$env:MOSAICMIND_CHROMIUM = 'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'
node scripts/check-cherry-typewriter-host-baseline.mjs # 接入前对照；默认关闭基线
node scripts/check-markdown-typewriter.mjs
node scripts/check-markdown-typewriter.mjs --negative-disable-anchor # 应在文尾位置断言失败
powershell -ExecutionPolicy Bypass -File scripts/run-markdown-chart-desktop.ps1 -Scenario typewriter -CdpPort 19936
npm test
npm run lint
python scripts/mcp-capabilities.py --check
```

- 原版 **14 个观测点／14 张截图**，控制台错误 0：`docs/audit/cherry-typewriter-upstream-1795262635541/`。原版首行、末行和查找命中均约 40.08%，窄窗约 40.10%。接入前同夹具双输入 **6 个观测点／8 张截图**：`docs/audit/cherry-typewriter-host-baseline-1795262704908/`。
- 宿主浏览器 **8 组检查／10 张截图**，控制台错误 0：`docs/audit/markdown-typewriter-1795263965964/`。负对照仅在浏览器去掉锚定滚动，末行实际落到约 97.6%，在位置断言按预期失败：`docs/audit/typewriter-negative-20261121.log`。
- 隔离 Windows Release／WebView2 **8 项**、正常重启 **6 项**，控制台错误 0：`docs/audit/cherry-typewriter-desktop-20261121202631/`。使用独立 appId 和单个合成 SQLite 笔记，验证开关默认值、首尾锚点、阅读模式不启用、偏好重启仍开启，文档原文与 revision 不变；两次进程都正常退出。
- 工程：`npm test` **161 个文件／1,429 项通过**（`docs/audit/typewriter-npm-test-20261121.log`）；lint、TypeScript／Vite 生产构建、Rust Release 与 MCP 清单检查通过。
- 真实中文 IME 候选窗、读屏、物理 DPI 与实体滚动条拖动未做人工验收。本项不代表正式发布验收。

### 2026-11-22 兼容输入续测

修复[原生选区与只读投影争用](markdown-selection-toolbar.md#2026-11-22兼容输入选区回归修复)后，既有打字机专项连续多次 8 组全过，包含兼容输入软换行 40% 锚定；最后一轮证据 `docs/audit/markdown-typewriter-1795329723005/`。本轮未再改打字机算法、重新跑打字机桌面全套或扩大人工验收范围。
