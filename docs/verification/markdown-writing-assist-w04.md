# W04 · 空行工具栏、斜杠和语法候选

2026-11-21 · **已接入确认范围。** 在源码／分栏把光标放到真正的顶层空行，显示 Cherry 七按钮工具栏；`Alt+F10` 进入，方向键切换，Esc 关闭并回到正文。在顶层开头键入三个反引号后可继续键入语言前缀，方向键选中再按 Enter，或直接点击一项。补全会把光标放入代码正文；一次撤销只撤回补全，不撤回手输的反引号和前缀。

## 2026-11-22 配色修复

空行插入和写作候选共用文档的配色角色：跟随深浅主题和图片自动配色；纯色文档使用所选底色；手动文字色优先，必要时只换控件底色以保持可读。保留原按钮、图标形状和键盘顺序，空行高亮叠染当前背景；绘制光标使用文档文字色。强制颜色使用系统色，未改文档背景或正文原文。

`node scripts/check-cherry-writing-assist-host.mjs` 31 组、`node scripts/check-image-theme.mjs` 25 项通过。前者含两张合成图片换色、手动色冲突、候选选中态对比、实际 SVG 像素、空行高亮与光标；附加 `--color-negative-control` 锁定固定色后按预期失败。证据 `docs/audit/cherry-writing-assist-host-1795345083686/`、`docs/audit/image-theme-browser-1795345015808/`。 隔离 WebView2 首次 8 项、重启 4 项通过，无页面错误；通过真实外观控件设置深底浅字，核对 SVG 实际填色和原文无改写，完成后正常关闭。证据 `docs/audit/cherry-writing-assist-desktop-20261122185923/`。真实输入法、读屏和物理 DPI 不在本次验收范围。

## 上游对照与已确认差异

固定基础库 **0.11.13**、提交 `3a5868d51ce28634cafbf4259e4ff6e3eb36fb57`，校验发布包 SHA-512，默认 `toolbars.float`／`editor.showSuggestList`、`zh_CN`。双方使用同一合成 Markdown，1200×700 浅色分栏和 640×560 深色源码。本项不是桌面 Milkdown 斜杠菜单。

| 上游动作／预期 | MosaicMind 入口／结果 | 状态与证据 |
| --- | --- | --- |
| 真空行单光标出现，纯空格、选区和多光标时隐藏；围栏正文的空行也会出现 | 保留七按钮及分隔线的顺序、原 SVG、同行布局；仅顶层真空行出现，不在已识别的代码、列表延续、引用、HTML 或 Front Matter 内抢写 | 原版 `01`–`06`，宿主标准／兼容、边界单测；触发范围为已确认差异 |
| H1/H2/H3、清单、引用、代码块写入原版示例模板 | 同一按钮调用宿主标题、任务列表、引用和围栏命令；不插示例文案或已勾选清单；单次撤销 | 两种输入逐个点击和撤销；模板为已确认差异 |
| 表格按钮出现 9×9 选择网格；即时选择 1×1；开网格不写正文 | 复用 [T04](markdown-table-size.md) 网格和固定快照，选中才提交；Esc 取消不改原文及版本 | 双输入的选择、取消、插表和一次撤销 |
| 三反引号触发 132 项；`js` 缩为 7 项，默认不预选，方向键循环选中，Enter／点击补齐围栏并把光标置于其中 | 保留原候选顺序、前缀过滤、列表样式和定位；完整 132 项含 `mermaid`，不改变 R02 对既有代码块的语言选择边界 | 原版 `language-*`；宿主标准／兼容按键及鼠标、隔离 WebView2；一次撤销、重做及重启原文 |
| `/` 在空行、围栏和 URL 末尾触发，含九项 | 只在顶层真空行触发，复用候选样式、图标与顺序。面板使用 GFM `> [!NOTE]`；不展示宿主未渲染的「手风琴」 | 用户确认触发差异；双输入命令、选区、验渲染与撤销 |
| 单／双反引号及 `、` 等标点有附加候选 | 普通正文显示相关替换／成对候选；块级模板只在有效顶层空行；IME 只在提交原文后判断，确认才替换 | Chromium 输入事件覆盖两种输入；不等于真实 Windows 候选窗验收 |
| 未选中时 Enter 只关候选；Esc 不关空行栏 | 未选中时 Enter 正常换行；Tab/Shift+Tab 不接受候选，沿用宿主行为。空行栏支持 Alt+F10、方向键、Home/End 和 Esc 回焦，候选 Esc 不改原文。即时／阅读、只读、组合输入和弹窗不抢操作 | 已确认差异；双输入、窄窗、深色、高对比／减少动效模拟与合成 composition |

原版 `FloatMenu` 经过 `Toolbar`／`HookCenter` 直接分派；`Suggester` 依赖 Cherry 事件、候选 HTML 与 `replaceRange`。本实现只移用 `sass/cherry.scss` 的布局和控件样式、`sass/icons/` 的已有按钮 SVG 和 `uEA0B-code`、`uEA10-link`、`uEA64-tips`，以及 `SuggestList.js` 对应的候选和键盘行为。Apache-2.0 来源见 `public/EDITOR-THIRD-PARTY-NOTICES.txt`；无第二编辑器、图标字体或运行时依赖。

候选只读当前 CodeMirror 状态；选择时校验编辑器、会话、版本、原文和选区，通过原有宿主类型化原文补丁提交，未改换行保真、保存、并发或撤销协议。打开、取消、切显示模式不写正文。AI/MCP 的 `workbench.local_view.writing_assist` 是窗口例外，不支持远程操纵焦点或候选；修改正文继续用已授权的 `markdown_format_v1`／`notes_patch`，不扩充冻结 v1。

## 复现与证据

```powershell
node scripts/check-cherry-writing-assist-upstream.mjs docs/audit/cherry-markdown-0.11.13.tgz
$env:MOSAICMIND_BROWSER_NODE_MODULES = (Resolve-Path docs/audit/cherry-browser-tools/node_modules).Path
$env:MOSAICMIND_CHROMIUM = 'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'
node scripts/check-cherry-writing-assist-host.mjs
node scripts/check-cherry-workbench.mjs --table-size-only
node scripts/check-cherry-workbench.mjs --writing-prototype
powershell -ExecutionPolicy Bypass -File scripts/run-markdown-chart-desktop.ps1 -Scenario writing-assist -CdpPort 19936
npm test
npm run lint
python scripts/mcp-capabilities.py --check
```

- 上游 40 个带断言的观测点、19 张截图，`docs/audit/cherry-writing-assist-upstream-1795260151115/`。接入前有 4 张同夹具宿主对照 `docs/audit/cherry-writing-assist-host-1795260143513/`。
- 宿主浏览器 **13 组检查、18 张截图**，无控制台错误：`docs/audit/cherry-writing-assist-host-1795261704896/`。既有表格尺寸 **19**、写作栏 **47**、源码查找 **29**、富粘贴 **59** 项浏览器回归分别通过。
- 隔离 Windows Release／WebView2 **7 项**、正常关闭后重启 **4 项**，无控制台错误：`docs/audit/cherry-writing-assist-desktop-20261121194717/`。记录了独立 appId、进程和产物身份，使用合成 SQLite 笔记核验补全、一次撤销、重做、持久化及正常重启；两次均正常关闭。
- 工程：`npm test` **161 个文件／1,429 项通过**（`docs/audit/cherry-writing-assist-full-serial-20261121.log`）；lint、TypeScript／Vite 生产构建、Rust Release 及 MCP 覆盖矩阵一致性检查通过。
- 未用真实资料或正式用户库。真实中文 IME 候选窗、人工读屏和物理 DPI 仍待人工验收；本项不代表正式发布验收。

## 2026-11-22 斜杠和标点扩展

- 标准和兼容输入都用真实键鼠确认斜杠模板，超链接选中标题，面板能渲染，Esc 不写、未选中 Enter 仍换行。围栏／URL／正文无斜杠候选。单／双反引号可选择行内代码或开围栏，顶层三个反引号仍接入 132 项语言候选。
- Browser CDP 发送组合更新及提交，期间无浮层，提交 `【` 后打开显式候选，选择 `[]` 后光标置于括号内，一次撤销回 `【`。浏览器组合驱动不替代真实系统候选窗；后续 [W04／W07 隔离桌面续验](markdown-w0407-native.md) 已补 WebView2 落盘、重启和兼容输入微软拼音。人工读屏、物理 DPI 未验。
- 本轮浏览器 `node scripts/check-cherry-writing-assist-host.mjs` **21 组检查**、控制台错误 0；证据 `docs/audit/cherry-writing-assist-host-1795333737044/`。项目全量 Vitest **162 个文件／1436 项**、lint、前端生产构建（含类型）、Cargo check、MCP 矩阵检查通过。
