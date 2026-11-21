# W01 · 粘贴后切换格式

2026-11-20 · **已接入；通过浏览器与隔离桌面合成专项，实际剪贴板和人工验证待补。** 不引入第二正文权威，不改变保存协议或冻结 MCP 工具。

## 固定宿主、来源与复现

- `Tencent/cherry-markdown` 基础库 **0.11.13**；npm `gitHead` 与源码检出的 `3a5868d51ce28634cafbf4259e4ff6e3eb36fb57` 一致。使用原版 `dist/cherry-markdown.js` 和 CSS，独立 Edge profile，`locale=zh_CN`、`convertWhenPaste=true`；`edit&preview` 浅色 1200×760、`editOnly` 深色 640×560。不是 Cherry 桌面端或 Milkdown。
- `Editor.js#formatHtml2MdWhenPaste` 转换并选中本次插入，随后调用 `utils/pasteHelper.js`；`initBubble` 直接创建浮层、两个控件和标题，样式来自 `sass/components/bubble.scss` 及原主题变量。源码头和根 LICENSE 确认 Apache-2.0；本轮只在隔离验证目录运行发布包，未引入生产 npm 依赖。宿主只取气泡 DOM、必要规则及变量；版权与来源进入产物第三方声明，不复制字体、图标或引入另一个 Cherry/CodeMirror 运行时。
- 在仓库根运行（Playwright 目录见[开发指南](../DEVELOPMENT.md#启动与检查)）：

  ```powershell
  npm pack cherry-markdown@0.11.13 --pack-destination docs/audit
  node scripts/check-cherry-paste-upstream.mjs docs/audit/cherry-markdown-0.11.13.tgz
  ```

  [探针](../../scripts/check-cherry-paste-upstream.mjs)验 tarball SHA-512，使用合成笔记和 `DataTransfer`，输出 `observations.json`、截图及进程身份。不会读取系统剪贴板，也不启动 Tauri 或访问实际笔记库。

## 动作对照

| 上游动作／实际结果 | MosaicMind 入口／当前结果 | 证据（上游观察编号及本地 W01） | W01 状态 |
|---|---|---|---|
| 粘贴 `<b>粘贴重点</b>`／`粘贴重点`：默认插入 Markdown 并选中；源码栏中央原气泡，左 `TEXT`、右 `Markdown`，选中项改变底色与文字色 | 正文 Ctrl+V 默认 Markdown，同一历史；候选不同时选中插入，在源码栏中央展示同结构、顺序和 218×48 常规尺寸。Ctrl+Shift+V 仍是事前纯文本 | `01`、`02`、`06`；`w01-split-light-*`、`w01-live-compatible-dark-640` | 已对齐（浏览器） |
| 反复点击两个选项只替换原范围；当前选项不写正文；格式相同不显示。正文焦点下移光标或继续输入会关闭，滚动偏移随源码栏移动 | 两选项重复切换不追加，当前选项不写历史。移动选区、编辑、切换模式或离开正文关闭；滚动重算位置，出视口隐藏 | `02–03`、`07–11`、`14–19`；浏览器范围/陈旧按钮、滚动及撤销断言 | 已对齐（浏览器）；越出视口时隐藏 |
| 记住选项：点 `TEXT` 后重开新编辑实例，下一次富粘贴自动改为纯文本；空/缺 `text/plain` 仍显示 `TEXT`，点后移除刚插入的内容 | 每次默认 Markdown；缺少、为空或无法安全转换为有效补丁的文本不显示浮层，不改原粘贴和资源确认 | `06`、`12–13`、`22`；浏览器相同、缺失和再粘贴断言 | 已批准差异 |
| 上游控件为不可 Tab 聚焦的 `span`。鼠标点击后正文失焦，本轮直接 Ctrl+Z 无效；正文聚焦且快速切换后，一次撤销回到粘贴前。在正文聚焦时 Esc 收拢选区并关闭 | 使用原外观的原生按钮；Alt+Shift+F10 聚焦，Tab 移动，Enter/空格选择，Esc 返回正文不改内容。鼠标不夺焦，每次实际切换独立撤销 | `04–05`、`07–08`、`14–17`、`20–21`；浏览器焦点和逐次撤销断言 | 已批准差异 |

## 已确认的宿主适配

**复用原气泡的结构、样式、顺序、选中效果及源码栏定位，不另做弹窗或工具条。** 上游没有独立导出的 UI 组件；`pasteHelper.js` 把 DOM、全局单例、`localStorage` 和内部 CodeMirror 写入耦合在一起，不能整件挂到现有宿主。已提取气泡并接入现有局部补丁事务，没有挂上游粘贴监听、转换、文件上传或写入函数。

- 首次与每次新粘贴都默认 Markdown；不记住上一笔选择。只有本次剪贴板提供了非空且不同的纯文本结果才显示两按钮。切换不重读剪贴板，也不持久化 HTML 或临时候选。
- `TEXT`／`Markdown` 保持原样，补键盘入口、可访问名称、可见焦点和 Esc 回正文，不拦截 Tab 导航或 IME。初次粘贴与每次实际格式切换各自可撤销；不会把切换与后续输入合成一个撤销。
- 只在同一活动文档、会话、版本、选区和原片段仍匹配时允许局部替换；变化后关闭，不猜测重定位。不绕过资源确认或保存/恢复。AI/MCP 不读取系统剪贴板或临时气泡；继续使用显式 HTML 的 `markdown_rich_paste_v1`／固定原文补丁，系统限制与替代入口登记在 `note.paste.clipboard`，由用户验收；只有出现独立批准的剪贴板能力才复查该边界。

## 验证入口

```powershell
npm test -- src/editor/richPaste.test.ts src/editor/cherry/richPaste.test.tsx src/application/markdownRichPasteTool.test.ts
node scripts/check-cherry-workbench.mjs --rich-paste-only
node scripts/check-cherry-workbench.mjs --rich-paste-only --paste-switch-negative-control
powershell -ExecutionPolicy Bypass -File scripts/run-markdown-chart-desktop.ps1 -Scenario paste-switch
```

浏览器含标准分栏、兼容分栏和即时编辑、原文和预览同步、重复切换/回滚、过期同长度选区、模态/表格/合成 composition、浅深色、窄窗口、滚动、高对比和减少动效。负例仅在浏览器移除快照选区守卫，必须在陈旧按钮会写正文的断言失败。桌面脚本验证独立 appId／EXE／PID／启动时间／数据库，注入合成粘贴事件并检查真实 SQLite 保存、正常关闭和重启；不操作系统剪贴板。

## 证据与边界

- 上游探针：22 条观察，浏览器错误 0；`docs/audit/cherry-paste-upstream-1795175678814/`。
- 领域、挂载和既有 MCP 工具：3 文件 13 项通过。浏览器富粘贴专项 59 项通过、控制台错误 0；`docs/audit/cherry-workbench-1795177919896/`。移除选区守卫的负例按预期在禁止陈旧写入的断言失败，见 `docs/audit/cherry-workbench-1795177939322/failure.json`。
- 首轮隔离桌面发现兼容分栏的 `.cm-scroller` 隐藏，造成候选不可见；`docs/audit/cherry-paste-switch-desktop-20261120202213/tables-desktop-failure.json`。已改用实际 textarea 视口，并纳入浏览器回归。
- 最终隔离桌面 Release：10 项交互／SQLite 检查、4 项重启检查通过，两次均正常关闭，无控制台错误。产物和结果见 `docs/audit/cherry-paste-switch-desktop-20261120202756/`。
- typecheck、lint、写作契约、MCP 覆盖生成检查、生产构建均通过。前端全套首次 1329 通过、5 失败（含超时和未找到目标 UI）；降低并发后 147 文件、1334 项全通过。原生 lib 串行 113 项通过；日志见 `docs/audit/w01-engineering-20261120202258/`。
- 未用真实 Word／网页经系统剪贴板操作，未做真人中文候选、真实读屏、物理 DPI 或上游与本项目长段滚动逐帧对照。不宣布完整对齐或解除发布阻断。
