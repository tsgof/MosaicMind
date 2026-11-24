# Markdown 正文时间线

在可写 Markdown 工作台选择「插入 → 正文时间线」，或从命令面板搜索「正文时间线」。插入 Cherry 的五状态模板并选中「时间线」标题；可直接改写标题和节点。插入在现有段落之后或顶层空行进行，不覆盖所选正文；围栏和已有面板内不插入，一次撤销移除模板。

```markdown
::: timeline 交付计划
:: [done] 2026-10-04 **立项**
  完成需求评审。
:: [doing] v1.2 联调
  正在验证关键流程。
:: [todo] 2026-12-01 上线
:: [error] 回滚演练
:: [milestone] 阶段验收
:::
```

节点按正文顺序呈现，不自动按日期排序，也不写入项目知识时间线。状态可省略（默认待办），兼容 `✓`、`~`、`★`、`!` 等 Cherry 别名；日期或版本号可省略。节点描述可保留普通 Markdown。只能识别完整的顶层块，围栏中的同名标记保留字面内容。Markdown 导出保留原语法；Word、打印、HTML、剪贴板和文本格式按顺序保留节点状态、日期、标题及描述，不要求这些格式重现动态视觉。

## 对照与边界

- 固定 Cherry Markdown 0.11.13（`3a5868d51ce28634cafbf4259e4ff6e3eb36fb57`，Apache-2.0），配置 `engine.syntax.panel.enableTimeline` 和 `toolbars.toolbar: ['timeline']`。同一夹具实测标题、状态、日期、说明和轨道；复用 `Panel.js` 的状态语义、`Timeline.js` 模板及 `sass/markdown.scss` 样式，适配宿主配色和减少动效。
- 入口归现有「插入」菜单及命令面板；沿宿主的单事务、只读/组合输入保护和边界规则，不替换选区、不引入上游编辑器或依赖。专用 MCP 模板命令尚未开放；有授权的客户端可用固定草稿范围的 `notes_patch` 写入同一正文语法，冻结 v1 格式 schema 不变。

## 验证

```powershell
$env:MOSAICMIND_CHROMIUM = 'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'
node scripts/check-cherry-body-timeline-upstream.mjs docs/audit/cherry-markdown-0.11.13.tgz
node scripts/check-markdown-body-timeline.mjs
node scripts/check-markdown-body-timeline.mjs --negative-hide-markers # 应因缺少可见节点而失败
node scripts/check-markdown-body-columns.mjs
npm test
npm run test:markdown-format-render
npm run typecheck
npm run lint
npm run build
python scripts/mcp-capabilities.py --check
```

- 上游实测渲染与工具栏插入，证据 `docs/audit/cherry-body-timeline-upstream-1795413401689/`。宿主 Edge 标准与兼容输入 **2 个场景通过**：宽分栏、500px 阅读、键盘或鼠标插入、标题选区、精确撤销、围栏拒写、减少动效和控制台无错误。证据 `docs/audit/markdown-body-timeline-1795413507694/`。
- 隐藏节点负对照按预期因可见节点不足被拒绝；选项卡回归 3 个场景、多列回归 2 个场景均通过。全量测试 **1,523 项**通过，含时间线状态别名、CRLF/BOM、语法边界、导出和 v1 保持；类型、Lint、生产构建、格式渲染及能力清单校验通过。
- 未为本功能重跑原生 Tauri/WebView2 桌面和读屏人工验收。
