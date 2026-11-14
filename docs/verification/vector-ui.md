# 界面绘制：按实际收益选择技术（2026-11-14）

正式架构采用混合绘制。正文、阅读、源码、历史差异、证据、表单和日期由成熟编辑器/原生 HTML/CSS 绘制；SVG 用于图标、导图形状/连线、知识图谱、时间线图形和明确有价值的状态。没有“全产品必须 SVG”或覆盖率目标，不将原生路径登记为临时豁免或迁移欠账。

当前决定、起始38项实验的逐文件处置和架构边界见 [收敛清单](rendering-convergence.md)；指标、样本、P50/P95及性能限制见 [受控 A/B](rendering-performance.md)。[原剩余台账](vector-ui-remaining.md)已改为当前技术边界与验收入口。

## 验证入口

- `node scripts/check-vector-ui.mjs`：生产构建、独立 Edge profile、合成 SQLite，原生字形/选择/复制/撤销、固定格式保存、模式切换、主题/高对比/窄屏缩放、表单日期、图谱/画布及独立导图。
- `--negative-control` 隐藏原生字形必须失败；`--graph-only --graph-negative-control` 隐藏图谱 SVG 必须失败；`--flow-only --flow-edge-negative-control` 隐藏真实 SVG 连线必须失败。不再要求原生区域“没有 HTML 像素”。
- `node scripts/render-convergence-browser.mjs native`：顺序生产 A/B操作/保存及原100k输入50ms、1MiB热打开2000ms、200实体相机50ms门槛。旧 SVG 对照使用审计中已固定的生产构建，不在正式产品保留切换开关。
- `node scripts/check-cherry-workbench.mjs`：正文全部既有专项，含图片/表格/目录/阅读增强/粘贴；生产 Worker 另行运行。
- `scripts/run-render-convergence-desktop.ps1`：先完成生产前端构建，再构建无打包独立身份 Release；写入前核实 PID/EXE/StartTime/appId/存储，合成数据、真实 UI 与原生 SQLite/回执，最后按身份正常关闭。不得用现用安装或真实库。

全部原始日志、截图、构建和测试夹具放 `docs/audit/`（忽略）。实际通过数量与证据见 [收敛结果](rendering-convergence.md#受控对比与证据)，未把 CDP composition 写成真人 IME/读屏验收。

## 历史证据

以下记录保留原轮次结果和失败，属于当时 SVG 实验的历史材料；其中“待迁移”“全部 SVG”等目标已由本次架构替代，不作为当前任务。

[宿主控件](vector-ui-controls.md)、[正文/日期续迁移](vector-ui-continuation.md)、[旧正文性能](vector-ui-editor-performance.md)、[字段光标](vector-ui-field-chrome.md)、[兼容正文](vector-ui-native-body.md)、[容器](vector-ui-surfaces.md)、[容器覆盖](vector-ui-container-coverage.md)、[图谱](vector-ui-graph.md)、[ReactFlow](vector-ui-flow.md)。原始历史证据不改写成当前实现通过。
