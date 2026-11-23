# Markdown · 正文选项卡

在 Markdown 原文写入下面的块；分栏和阅读预览显示为选项卡。每组默认显示第一页，点击标题或用 Tab 聚焦一组后按方向键切换。切换不写入 Markdown、版本或撤销历史，重新打开文档不记忆选中页。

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

首期仅支持文档顶层、闭合的 `:::tabs`，每组 1–10 个有标题的 `:: 标题`。正文可含代码围栏、标题、列表、引用、表格及引用链接。普通代码围栏内的标记保持字面。未实现空标题、嵌套组、对齐后缀、多列、时间线和工具栏插入；不接受任意 HTML，不将整个文档重写成序列化 Markdown。Markdown 原文和文档包保留原语法。独立导出 HTML 故意展开所有页，而不是复制预览的临时状态。

## 复现

```powershell
$env:MOSAICMIND_CHROMIUM='C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'
$env:MOSAICMIND_BROWSER_NODE_MODULES=(Resolve-Path 'docs/audit/cherry-browser-tools/node_modules').Path
node scripts/check-cherry-tabs-upstream.mjs docs/audit/cherry-markdown-0.11.13.tgz
node scripts/check-cherry-tabs-host.mjs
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
