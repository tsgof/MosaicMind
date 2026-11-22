# R05 · Mermaid 图表内「预览／源码」

2026-11-21 · **只读页签已接入。** 不写图表布局、尺寸或对齐，不改变 Markdown 的存储格式。保留[放大与返回围栏](markdown-mermaid-viewer.md)。

后续新增的[持久布局](markdown-mermaid-layout.md)走独立的显式应用入口；页签本身仍只读。

## Cherry 对照

固定 Tencent Cherry Markdown 0.11.13／`3a5868d51ce28634cafbf4259e4ff6e3eb36fb57`，用完整浏览器构建自带 Mermaid，显式开启 `codeBlock.mermaid.showSourceToolbar`（默认关闭），`zh_CN`，分栏与 `previewOnly`。采用 Apache-2.0 的 `CodeBlock.js` 工具条结构、`sass/markdown.scss` 几何和主题配色、复制及成功图标路径。保留项目原有的经清理 SVG 图片、右侧放大与定位；不采用上游布局写回或内嵌 SVG DOM。

| 原版动作／结果 | MosaicMind 动作／结果 | 验收 |
|---|---|---|
| 每图上方从左到右「预览／源码」，默认预览；127px 切换条，60px 按钮，滑块 2px → 65px | 同顺序和尺寸；增加语义 tablist、方向键、Home/End、键盘焦点轮廓和高对比，系统减少动效时无滑动 | 同夹具对照、几何、鼠标与键盘 |
| 两个重复图表只切换所点的一个；源码带行号可查看；悬停可复制 | 源码只读，复用既有高亮器的 JavaScript 回退规则；复制只取所选图文本，不含围栏或行号；过期预览拒绝复制 | 独立多图、精确剪贴板、过期拒绝、源码长度预算 |
| 源码切回预览，正文不改；深色窄窗及只读阅读可切 | 同；已生成图像复用，预览结果过期不显示；图表无效仍可读源码。保留既有放大、回焦与返回正文围栏 | 窄窗、渲染失败、异步旧结果、原功能回归 |

切换只改本窗口显示，不增加保存、撤销或文档偏好。剪贴板由用户明确触发，来源为当前预览会话、版本和已解析 Mermaid 源文本；不读取剪贴板或对外发。`note.mermaid_ui.tabs`、`note.mermaid_ui.copy_source` 按本机窗口例外记录，授权外部读取用 `notes_read`，不改工具 schema。超大图仍可看完整纯文本：单块 16384 UTF-16 以上不做高亮，超过 4096 行不显示行号；图像继续沿原渲染预算和净化。导出沿原文产生，不带页签。

## 复现与证据

```powershell
node scripts/check-cherry-mermaid-tabs-upstream.mjs docs/audit/cherry-markdown-0.11.13.tgz
node scripts/check-markdown-mermaid-tabs.mjs
node scripts/check-markdown-mermaid-tabs.mjs --negative-no-mouse-switch
node scripts/check-cherry-workbench.mjs --mermaid-only
powershell -ExecutionPolicy Bypass -File scripts/run-markdown-chart-desktop.ps1 -Scenario mermaid-tabs
```

- 上游 **5 条观察**、控制台错误 0：`docs/audit/cherry-mermaid-tabs-upstream-1795251371645/`。MosaicMind **13 项**、控制台错误 0：`docs/audit/mermaid-tabs-1795252144968/`，含各状态截图；关闭鼠标绑定后在目标断言失败：`mermaid-tabs-1795252158873/`。已有缩放及正文定位专项 **21 项**通过：`cherry-workbench-1795252150508/`。
- 隔离 Windows Release **7 项**、正常重启 **4 项**通过，控制台错误 0：`docs/audit/cherry-mermaid-tabs-desktop-20261121171233/`。验证两张重复图独立、WebView2 的剪贴板读回是所选图原文、预览图像复用，重启回默认页签而原文不变。测试窗口以隔离 WebView 焦点仿真及该合成来源的剪贴板权限运行；两次均正常退出。首轮未仿真焦点时复制未成功；通用 chart 流程另在启动表格图表面板前超时，均未计入通过证据。
- 全量前端 158 文件、1413 项通过；类型检查、lint、生产 Release 构建和能力矩阵通过。本轮未增加依赖或改动冻结协议。
- 真人读屏和物理触屏未验；不把浏览器键盘和媒体仿真计为系统人工验收。持久尺寸/对齐未实施。
