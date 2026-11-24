# Markdown · 正文选项卡

在可写工作台选择「插入 → 正文选项卡」，或在命令面板执行「正文选项卡」。它会插入两页并选中第一个标题，直接输入可替换。光标或单一选区在普通段落／标题内时，模板接在整段之后；也可在顶层空行插入。不会覆盖选区文字、拆段、转换面板或在代码、详情、已有选项卡内嵌套。一次撤销移除整组。

也可以在 Markdown 原文写入下面的块；分栏和阅读预览显示为选项卡。每组默认显示第一页，点击标题或用 Tab 聚焦一组后按方向键切换。切换不写入 Markdown、版本或撤销历史，重新打开文档不记忆选中页。

```markdown
:::tabs
:: Windows

在 PowerShell 中运行安装程序。

:: macOS

打开安装映像。
:::
```

## 范围与上游对照

对照 Cherry Markdown **0.11.13**（Apache-2.0），固定提交 `3a5868d51ce28634cafbf4259e4ff6e3eb36fb57` 的 `core/hooks/Panel.js` 和 `sass/markdown.scss`；浏览器基线显式设置 `engine.syntax.panel.enableAlign`、`enableTabs`。复用的是该语法、布局及浏览器原生单选键盘行为，不纳入完整 Cherry 预览器或外部依赖。宿主通过现有 Markdown 管线构建受控节点，适配主题、窄栏、当前页下划线、高对比焦点和辅助技术分组名称。

| 上游观察／宿主新增要求 | MosaicMind 结果 | 状态 |
|---|---|---|
| 第一项默认选中、点击／方向键切换、多个组独立、标题可加粗 | 浅色分栏和 520 px 深色阅读实测；标签条保留 Cherry 布局，焦点可见 | 共同子集已验证 |
| 查找和目录打开目标 | 阅读查找及正文 `[toc]` 跳转仅揭示目标页，查找保留输入焦点；被动滚动同步不切页 | 宿主路径已验证 |
| 脚注回链返回被隐藏的引用 | 按 Enter 激活回链，会先切换目标选项卡或打开详情，再把焦点交回对应引用；不切换其他选项卡，不写原文 | 2026-11-23 浏览器已验证 |
| 不支持交互的输出保留全部文字 | HTML、打印输入、复制和 EPUB 按源顺序显示标题和每页正文，没有隐藏页或选项卡脚本；DOCX 保留独立标题和段落，RST 保留正文与表格文字 | 已验证输出，含原生 PDF；实体 Office 未验 |

首期仅支持文档顶层、闭合的 `:::tabs`，每组 1–10 个有标题的 `:: 标题`。正文可含代码围栏、标题、列表、引用、表格及引用链接。普通代码围栏内的标记保持字面。未实现空标题、嵌套组、对齐后缀和时间线；多列见[独立专项](markdown-body-columns.md)；不接受任意 HTML，不将整个文档重写成序列化 Markdown。Markdown 原文和文档包保留原语法。独立导出 HTML 故意展开所有页，而不是复制预览的临时状态。

## 插入菜单对照

Cherry 0.11.13 显式配置工具栏 `['align']`，浏览器基线确认「对齐 → 选项卡」会插入两页（`Align.js` / `Panel.js`）。经用户确认，宿主改用写作栏已有的「插入」菜单与中文「正文选项卡」，不新增顶栏按钮、弹窗或样式；只创建独立选项卡，不复用上游转换／拆除原面板的写入行为。保留两页起步和直接回正文编辑，使用宿主既有的保存与撤销链。

浏览器覆盖标准输入浅色分栏（键盘插入）与兼容输入深色窄窗（鼠标插入），验证 Esc 返回、CRLF、反向选区不丢正文、首标题焦点、一次撤销／重做、第二页可切换、代码与已有选项卡中拒写、阅读模式隐藏入口。原生验收与真实输入法见下。

- **Windows Release／WebView2（独立 appId）**：首次运行 18 条、正常重启 6 条断言通过，控制台错误 0。标准、兼容输入均验证具名菜单、键盘焦点与 Escape、首标题选中、一次撤销；另验证代码中拒绝、预览切页、阅读无写入入口、SQLite 原文及重启恢复默认页。两次均正常退出。证据 `docs/audit/cherry-tabs-insert-desktop-20261123122049/`。
- **真实微软拼音（隔离 Win11／WebView2 Release，标准与兼容输入）**：旧构建中，`compositionend` 比鼠标 `pointerdown` 早到，候选 `ni'hao` 被误提交；点击选项又写入第二组，两者都曾出现在隔离 SQLite（原负例证据 `docs/audit/cherry-tabs-insert-desktop-20261123122049/`）。修复后，输入 `nihao` 保持候选窗打开再点「插入」，菜单不打开，未确认的拼音不进入草稿／SQLite，返回原光标与编辑焦点。重新输入并按空格选「你好」可写入，一次撤销恢复原文；Enter 显式确认字面拼音也保留输入法原行为。之后单独操作可以正常插入模板。真实按键与鼠标、状态读取、基线事件顺序及截图见 `docs/audit/cherry-tabs-insert-desktop-20261123123705/vm-ime/` 及同目录的 HyperHand 证据（12 条断言通过）；同一 Release 常规桌面 18 条、重启 6 条再次通过。读屏语音、实体 DPI 和其他输入法未验。
- **高对比／低动效／短窗补验**：隔离 Edge `forced-colors: active` 与 `prefers-reduced-motion: reduce`，380 × 320 CSS px。菜单在视口内，通过键盘聚焦滚动到「正文选项卡」，焦点描边可见，目标无遮挡，外层页面无滚动溢出；Escape 返回触发器且不写入，Enter 正常插入。证据 `docs/audit/markdown-tabs-insert-1795409603483/forced-colors-*.png`。本轮隔离 Windows 控制服务不可达，未运行系统 DPI；浏览器媒体模拟不计原生高对比或 DPI 验收。

## 复现

```powershell
$env:MOSAICMIND_CHROMIUM='C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'
$env:MOSAICMIND_BROWSER_NODE_MODULES=(Resolve-Path 'docs/audit/cherry-browser-tools/node_modules').Path
node scripts/check-cherry-tabs-upstream.mjs docs/audit/cherry-markdown-0.11.13.tgz
node scripts/check-cherry-tabs-host.mjs
node scripts/check-markdown-tabs-insert.mjs
npm test -- src/editor/cherry/insertCompositionGuard.test.ts
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/run-markdown-chart-desktop.ps1 -Scenario tabs-insert -CdpPort 19924
node scripts/check-cherry-tabs-host.mjs --negative-all-panels # 应因非活动页可见而退出 1
npm test -- src/services/cherryTabs.test.ts src/services/cherryDetails.test.ts src/services/markdownFormatExport.test.ts
npm run test:markdown-format-render
```

- 上游 2 场景、宿主 3 场景均通过，无浏览器错误；证据 `docs/audit/cherry-tabs-upstream-1795355601160/`、`docs/audit/cherry-tabs-host-1795356058198/`。强制显示非活动页的负例命中可见性断言，日志 `docs/audit/cherry-tabs-browser-20261122-220057.log`。
- 2026-11-23 宿主复跑 **4 场景**通过。新增回链用例先将引用切至非活动页或关闭详情，再按 Enter 返回；修复前在非活动页断言失败，修复后两处引用均可见且获得焦点。截图和浏览器错误记录：`docs/audit/cherry-tabs-host-1795400998101/`。原脚注专项 27 项通过；隐藏非活动页及脚注悬浮负例仍能触发预期断言。
- 定向测试 23 项通过；覆盖 CRLF／BOM 偏移、文档级引用、围栏内 `:::`、非法生效场景和导出顺序。通用格式渲染 11 项通过，证据 `docs/audit/markdown-format-render-1795356095591/`。
- 相关浏览器回归：左侧目录 33 项、正文目录 32 项、快速导航 110 项、预览长代码折叠 27 项、源码折叠 8 场景、正文详情 4 场景通过。目录专项旧探针误滚兼容模式的局部输入层，未改造的 `ee0dde3` 也在同一断言超时；改为滚动真正的文档滚动容器，保留原断言。证据 `docs/audit/cherry-tabs-outline-baseline-retry.log`、`cherry-workbench-1795356482677/`、`cherry-workbench-1795356204877/`、`quick-navigation-1795356391343/` 和上述浏览器日志。
- 工程九项检查通过：类型、lint、生产构建、写作动作、能力矩阵、两个 Worker；全量 1,474 项及集成 132 项通过。证据 `docs/audit/checks-20261122-220116-b031ab38/`。
- 2026-11-23 已补跑[隔离 Windows Release／WebView2 专项](markdown-block-fold-and-details.md#复现与边界)：方向键选页、脚注回链、正常重启恢复默认页及原文不变均已验证。实际原生 PDF 的双页签完整性和文字层见[导出专项](markdown-conversion-export.md#2026-11-23-详情与选项卡补验)。实体读屏、实体 DPI、真实输入法及 Office 界面未验。

### Windows 系统缩放补验 · 2026-11-23

- 隔离 Win11 系统显示设为 125%，1024×768 虚拟显示面，WebView2 实测 `devicePixelRatio=1.25`，内容视口 820×544 CSS px，未使用浏览器页面缩放或设备模拟。原构建在短预览中按方向键后只滚入 1 px 原生单选输入，裁掉部分可见标签和焦点轮廓；修复后键盘聚焦使整个标签就近滚入视野，不改变选页语义或正文。
- 真实键盘复测：标准／兼容源码折叠标记可见，详情焦点轮廓完整。修复后选中 macOS 标签时整枚轮廓可见，脚注回链仍打开目标页并把焦点交给引用。断言预览和页面无横向溢出，合成库原文、revision 和版本数不变。探针 `scripts/check-markdown-disclosures-a11y.mjs` 可加最后一个参数 `1.25` 检查真实缩放及控件几何；证据 `docs/audit/cherry-disclosures-dpi-20261123/` 含失败基线及通过轨迹。
- 浏览器浏览专项 5 场景通过，新增短预览焦点完整性断言；全量测试 1,480 项、lint、隔离 Release 构建通过。未覆盖物理显示器、多屏 DPI 切换、其他系统缩放档位和实际读屏语音。
