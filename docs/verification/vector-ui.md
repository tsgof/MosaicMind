# 界面绘制：按实际收益选择技术（2026-11-14）

正式架构采用混合绘制。正文、阅读、源码、历史差异、证据、表单和日期由成熟编辑器/原生 HTML/CSS 绘制；SVG 用于图标、导图形状/连线、知识图谱、时间线图形和明确有价值的状态。没有“全产品必须 SVG”或覆盖率目标，不将原生路径登记为临时豁免或迁移欠账。

当前决定、起始38项实验的逐文件处置和架构边界见 [收敛清单](rendering-convergence.md)；指标、样本、P50/P95及性能限制见 [受控 A/B](rendering-performance.md)。

## 验证入口

- `node scripts/check-vector-ui.mjs`：生产构建、独立 Edge profile、合成 SQLite，原生字形/选择/复制/撤销、固定格式保存、模式切换、主题/高对比/窄屏缩放、表单日期、图谱/画布及独立导图。
- `--negative-control` 隐藏原生字形必须失败；`--graph-only --graph-negative-control` 隐藏图谱 SVG 必须失败；`--flow-only --flow-edge-negative-control` 隐藏真实 SVG 连线必须失败。不再要求原生区域“没有 HTML 像素”。
- `node scripts/render-convergence-browser.mjs native`：顺序生产 A/B操作/保存及原100k输入50ms、1MiB热打开2000ms、200实体相机50ms门槛。旧 SVG 对照使用审计中已固定的生产构建，不在正式产品保留切换开关。
- `node scripts/check-cherry-workbench.mjs`：正文全部既有专项，含图片/表格/目录/阅读增强/粘贴；生产 Worker 另行运行。
- `scripts/run-render-convergence-desktop.ps1`：先完成生产前端构建，再构建无打包独立身份 Release；写入前核实 PID/EXE/StartTime/appId/存储，合成数据、真实 UI 与原生 SQLite/回执，最后按身份正常关闭。不得用现用安装或真实库。

全部原始日志、截图、构建和测试夹具放 `docs/audit/`（忽略）。实际通过数量与证据见 [收敛结果](rendering-convergence.md#受控对比与证据)，未把 CDP composition 写成真人 IME/读屏验收。

## 历史证据

2026-11-13～14 的分批 SVG 实验保留在[文档原件快照](maintenance.md#2026-11-18-整合)：控件/字段、正文/日期、容器、图谱与 React Flow 的十份旧页不再列为执行任务。[收敛清单](rendering-convergence.md)逐项记录哪些实验已退出、哪些图形保留及负例；当前使用下列边界验收。旧纯 SVG 通过项不计入当前实现。

## 当前绘制边界

| 原ID | 当前范围/技术选择 | 验收依据 |
|---|---|---|
| T1 | 时间线 SVG 图形 + 原生表单/CSS工具条 | 真实事件/来源、日期保存撤销重做、卡片隐藏像素 |
| D1 | 单个原生date，系统分段与日历 | 真值/闰日/范围/重置/清空保护，Repository日期历史 |
| F1 | 原生input/textarea/select；range/color/toggle保留小型SVG状态 | 原实例、ref/表单/密码/数字步进、键盘焦点、CDP组合/复制/撤销、主题像素 |
| E1 | CodeMirror/Cherry原生正文/选区/光标/IME与虚拟化 | 双输入四模式专项、原文/保存/CAS、100k/1MiB A/B、生产Worker |
| E2 | 原兼容textarea，删除全文显示镜像/滚轮接管 | 同一个textarea跨模式/历史，原活动段落高度桥接保留 |
| E3 | DOM阅读/数学/列表，Mermaid既有SVG图片 | 真实可见字形/图表、图片/表格/目录/阅读增强原专项 |
| E4 | 原TipTap/ProseMirror可读写 | 不转JSON，列表/引用/代码/规则可见，原会话/选择/复制/撤销 |
| L1 | 原生精确源码/历史差异 | 不分割/归一化原文，长文本精确DOM、原恢复/CAS回归 |
| L2 | 原生证据文本/mark | 可选择/复制、原mark焦点；不新增来源接口 |
| L3 | 原生恢复/JSON/快照文本 | 原Repository/快照回归与共用精确长文本检查 |
| S1 | CSS普通按钮/边框/背景/阴影；无测量的既有SVG面板底板保留 | 原主题/焦点/键盘和视觉截图；删除通用SVG frame观察适配 |
| S2 | 原CSS阅读背景/底板/halo | 文字/背景、图片真实像素及阅读增强原专项 |
| M1 | 独立导图SVG形状/线/状态；原生编辑/面板/CSS | 五形状/搜索/选择/隐藏层负例；原领域/Worker回归 |
| K1 | 知识图谱保留SVG | 原相机/触摸/键盘/选择/Repository关系历史、像素负例；200/480规模A/B，1000分页限制明确记录 |
| K2 | ReactFlow HTML节点/选择/控制条，SVG边/网格 | 真连接/拖动/持久化/锁定/选择、原生字形像素、SVG连线负例 |
| W1 | 固定Drawnix原绘制后端（SVG/HTML/CSS） | 沿[白板专项](whiteboards.md)，本次不改vendor或增加纯度迁移 |
| OS1/C1 | 系统窗口/IME候选/文件颜色日历弹窗；用户图像与导出内容 | 系统/内容的自然边界，真人IME/读屏/物理DPI不由自动化替代 |

1MiB多段编辑、既有250k批量输入、1000图谱分页、真人系统输入及T14发布阻断按事实保留；与“原生不是SVG”没有迁移关系。纯绘制不新增领域接口，不扩大AI上传/权限。
