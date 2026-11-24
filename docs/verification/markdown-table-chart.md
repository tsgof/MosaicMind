# 表格生成 Mermaid 图表

2026-11-18 · [Cherry 差距报告](../research/CHERRY_FEATURE_GAP_2026-11-18.md)续做。

## 使用与边界

1. 打开正文中某张顶层 GFM 表格的「可视表格」面板；先应用或放弃待提交的单元格修改。
2. 打开「从表格生成图表」，选择柱图、折线图或饼图，以及两列不同的类别和数值。首行为列名；数据 1–24 行，类别须为唯一且安全的短纯文本；数值须为普通十进制、绝对值不超过十亿、最多六位小数。饼图不接受负数或全零。不会跳过错误行或从行内 Markdown 猜数。
3. 预览在本机渲染，可展开数据明细；渲染失败、选项变更或正文过期均不可插入。显式确认才在表格下方插入一个围栏块，再修改表格不会更改图表。正文原有字节、表格和其余文本不变；同编辑会话一次事务、一次撤销，沿原保存链，不主动保存。

如需手动更新相邻的已有图表，见[按当前表格重新生成](markdown-table-chart-refresh.md)；新图也可选择[实时联动](markdown-table-chart-linked.md)。

复用锁定 Mermaid 12.3.0（MIT）及既有 SVG 清理、图表预览和导出渲染；复用现有 GFM 源位置与编辑器 patch。只借鉴 Cherry 工作流，无新增依赖、外发、第二份正文、迁移或导出格式。表格单元格定位修复了行末管道后有空格时把管道读入最后一格的问题。PDF 文字层和打印边界见[格式转换](markdown-conversion-export.md)。

## AI / MCP

`markdown_tables_v1` 查表起点；`markdown_table_chart_preview_v1` 在固定活动草稿上返回 Mermaid 源码、标签/数值与 UTF-16 插入点，要求 `read + draft_read`。`markdown_table_chart_insert_v1` 在同一会话、版本、revision 和原文上重新验证，且要求 `edit` 和与预览完全一致的 `reviewedMermaid`。返回原 `notes_patch` 事务回执，原 `operationId` 重试不再插一次；工具不替代用户授权。任务控制用 `operations_*`；生成品是普通 Markdown 代码块，修改/删除沿 `notes_patch`。既有 v1 未改。[覆盖矩阵](../mcp/capabilities.csv)保留部分接入状态。

## 标题背景验收更新

按 [DESIGN](../../DESIGN.md)，文档命名与 Markdown 背景分离，过去要求「标题与正文共享背景层」的断言已不适用。`--title-backdrop-only` 保留入口，覆盖命名控件在正文区外、两张背景替换的实际窗格像素、四模式/双输入、清除、标题/原文/选区/实例保留；注入不可见图层须拒绝。旧截图仍属原布局历史证据。[原专项](markdown-object-actions.md)保留此前遇到的标题等待失败。

## 验收

```powershell
# 使用仓库开发配置中的独立浏览器运行时
$env:MOSAICMIND_BROWSER_NODE_MODULES = "$PWD/docs/audit/browser-runtime/node_modules"
node scripts/check-cherry-workbench.mjs --tables-only
node scripts/check-cherry-workbench.mjs --tables-only --chart-paint-negative-control
node scripts/check-cherry-workbench.mjs --title-backdrop-only
node scripts/check-cherry-workbench.mjs --title-backdrop-only --title-backdrop-negative-control
node scripts/check-cherry-workbench.mjs
node scripts/check-image-theme.mjs
node scripts/check-image-theme.mjs --plate-sampling-negative-control
# 独立 appId、Release 与合成库；带 SDK 和正常重启，不启动现用应用
& scripts/run-markdown-chart-desktop.ps1
```

负例只注入隔离浏览器：透明空 SVG 应被真实绘制像素断言拒绝；不可见背景层应被正文像素断言拒绝。

### 2026-11-18 实测

| 验证 | 结果（原始材料在本机 `docs/audit/`） |
| --- | --- |
| 图表、链接及表格定向 | 32 项通过，`cherry-continuation/chart-unit-rerun.log` |
| Edge 表格/图表、标题背景 | 分别 42、37 项通过，控制台错误 0；`cherry-workbench-1794985281475/`、`cherry-workbench-1794985123061/`，含 560px 浅色饼图。两个负例均命中对应像素断言，见 `cherry-continuation/{chart,backdrop}-negative.log` |
| 独立 Release / WebView2 / MCP SDK | 38 项通过，正常关闭再启动另有 6 项通过；`cherry-chart-desktop-20261118150825/`。含预览/插入/撤销、SDK 发现和原回执幂等、过期拒绝、SQLite 回读与重启渲染，两次进程身份、独立存储与正常关闭回执齐全 |
| 工程 | typecheck、lint、仓储集成 131 项、生产构建、两个 Worker、写作入口和 MCP 覆盖检查通过，见 `checks-20261118-150502-9de7118c/`；前端全量以三 worker 重跑 140 文件／1281 项全部通过，见 `cherry-continuation/full-unit-three-workers.log` |
| 既有格式导出 | 首轮 Vite 动态加载 `html2canvas` 失败，原命令重跑通过，见 `cherry-continuation/format-render-rerun.log`。该次为旧栅格版本；现行 PDF 另见[格式转换专项](markdown-conversion-export.md)。 |

最初全量 Cherry 浏览器越过原标题超时，执行 229 项后停在阅读底板的固定字色断言（`cherry-workbench-1794985442431/`）。`--reading-plate-only` 也复现；默认开启的图片自动配色对实际预览段落绑定前景色。固定色的底板/柔光/阅读增强检查通过真实开关隔离自动配色，保留原字色及像素断言；阅读增强分组 179 项、全量 Cherry Edge 391 项重跑通过，浏览器错误 0（`cherry-workbench-1794986353911/`、`cherry-workbench-1794986559441/`）。另用自动配色套件检查两者组合：等待当前浅色底板的前景绘制完成，实际正文对实测背景为 9.44:1；底板渐变、无模糊、透明度及关闭配色后的原字色均有校验。25 项通过（`image-theme-browser-1794987141002/`）；只在隔离浏览器移除底板采样后为 2.08:1，被 4.5:1 断言拒绝（`image-theme-browser-1794987160718/`）。保留产品默认设置与绘制逻辑。

本次隔离桌面只重验表格与图表，未重跑原生系统选图、桌面外观专项。真人中文 IME、物理 DPI、系统读屏、真实模型跨进程调用仍待专门验收；SDK 结果不替代真实模型，也不解除正式发布阻断。
