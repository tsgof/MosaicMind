# 图片与指定主题自动配色接入

日期：2026-11-17。实现依据：[计算方案](../research/IMAGE_THEME_COLOR_SCHEME.md)。算法标识 `image-theme-u4-h4/1`；这是产品接入记录，研究报告的130输入不计为本轮产品通过数量。原T14发布阻断保留。

## 入口与实现

- Markdown工具栏「文字颜色 → 背景」提供自动配色开关、指定主题色、真实计算状态、取消与失败重试。默认开启，未选择图片/种子时沿原主题；手动文档/行内颜色优先。配色作用于窗口语义token，保留原有背景、底板、玻璃、柔光参数，不改正文/编辑器会话或导出。
- `src/theme/palette.ts`：固定64×48全图显示采样、确定性QuantizerMap/Score、连续彩度限制、语义色表、H4加权明度搜索。以原模式底色合成透明像素，不按图名设规则。
- `runtime.ts`：复用缩略图租约；SHA-256绑定缩略解码像素与尺寸，缓存再绑定模式基线/指定主题/算法版本，最多8套色表。换图/主题/模式递增代次，发布前核对；取消/失败保留上次确认色，关闭/无图无种子恢复原窗口token，卸载释放租约/监听/缓存。
- `material.ts`：按窗格/cover、contain、tile/位置采样，复用当前底色与滤镜，读取已有玻璃颜色/模糊或阅读底板；普通背景色层在不透明Canvas条带完整合成后读回，保留样本权重。材质采样每组192点、最长边512，是显示近似，不能保证浏览器滤镜、边缘插值或每个位置完全一致。
- `roles.ts` / `foreground.ts`：源码使用注册语义类，覆盖普通/次要文字、标题、链接、强调、引用、代码语法、Alerts；实际列表点、引用侧线、分隔线、表格边框及VectorToggle可见SVG参与配色。同角色/材质/原alpha/阈值共享结果；文字4.5、标志3的诊断不会互用缓存。SVG禁用透明度保留。只维护自有CSS变量/颜色绑定，卸载撤回，不复制正文或接管IME。
- 持久化沿 `markdownSettings` 原设置队列与会话版本。窗口深浅模式仍沿既有入口；全图种子不因视口改变。前景在布局、滚动、渲染、背景参数改变后重新采样，80ms合并；扫描上限12000文本节点，超出明确记诊断。颜色不写入数据库正文或正文撤销栈。

## UI / AI / MCP

独立 `image_theme_v1` 使用 `imageThemeTool.ts` 的严格schema，沿既有独立背景授权、原principal/generation、设置sessionId/expectedVersion CAS与有界原operationId回执；不扩写冻结旧工具。UI和工具共用 `changeImageTheme`。

`get`返回设置、计算状态/代次、设置快照版本、输入指纹、模式、种子来源/Cmean/Ceff、token及最多128组前景诊断和覆盖限制；不返回图片、路径或正文。`change`区分settings/cancel/recompute；reset恢复默认设置，retry重试设置保存，计算失败使用recompute。取消只取消计算，不伪称已提交设置回滚。重启恢复设置，原窗口任务/操作会话不跨重载重建。

覆盖清单新增6动作，当前461动作/158项部分接入/42工具，严格完成仍为0；完整模型会话没有因SDK通过而登记完成。

## 本轮证据

| 验证 | 结果与入口 |
| --- | --- |
| 工程 | `scripts/run-checks.ps1 -Full`：typecheck/lint/1251项前端/集成/构建/两个Worker/Rust 111项/Release，11项命令全部退出0；结果目录见本机 `docs/audit/checks-20261117-184604-4db88a22/` |
| 新增计算/领域回归 | 9项：确定性/透明隐藏RGB/近灰/主题优先/部件对比度/H4权重；待解码新图期间改模式与主题、旧结果拒绝、取消/坏图/恢复；授权/版本/幂等/存储失败重试与恢复、MCP发现/返回校验 |
| 实际Cherry浏览器 | `node scripts/check-image-theme.mjs`：23项，四模式×双输入、同实例/原文/选区、手动色、SVG像素、取消重算、主题优先与UI同步、模拟composition期间延后DOM绑定/结束恢复；`docs/audit/image-theme-browser-1794912651067/` |
| 像素 | 上述同部件主题下比较前景绑定前后：17205个像素变化，SVG区域312个变化；964649个背景对照像素，变化0。原PNG与指标保留在同目录 |
| 负例 | `node scripts/check-image-theme.mjs --negative-control`冻结前景实际换色，必须退出1；本轮被“real foreground pixels change”拒绝，不能以设置变化冒充绘制通过 |
| 独立Windows Release | `powershell -File scripts/run-image-theme-desktop.ps1`：新appId/合成库/系统选图；初次4项、重启6项、真实SDK13项；侧栏258px/检视器290px可见，正常关闭后恢复全部外观设置 |
| SDK与身份 | `docs/audit/image-theme-desktop-20261117184355/`：PID/EXE/StartTime/appId/存储核验、同EXE stdio→named pipe→handler、独立授权/撤权、幂等/冲突、计算查询/取消/重算和实际UI；两次正常关闭，无强杀，不写真实库 |

组合态保护追加后再次通过typecheck/lint、相关28项及23项浏览器检查；最终源码另跑 `npm test`：135个文件/1251项全部通过，日志为 `docs/audit/image-theme-final-test.log`。模拟composition只验证延后机制，不替代真人输入法。

首轮完整回归曾因jsdom缺少ResizeObserver/matchMedia失败，补浏览器能力检测后保留原色；另一次两个旧富文本异步打开用例超时，独跑11项及后续完整1251项通过。保留原失败日志，不将其删除或改成通过。

## 覆盖限制与复查

| 边界 | 原因/替代入口/复查条件 |
| --- | --- |
| 字形柔光、局部模糊、嵌套背景图/渐变、组透明度/混合/前景滤镜 | 未提供准确材质求解时保留已有前景并在查询/UI披露；可沿原阅读增强调节。验收人：用户；复查条件：对应原生材质像素适配通过 |
| 数学/KaTeX、Mermaid、内联SVG | 各自绘制器与手动色范围未完整注册，保留已有颜色；仍可正常阅读/编辑。验收人：用户；复查条件：各绘制器角色和可见像素专项 |
| 导航、普通工作台组件 | 沿语义token更新；导航短线保持原定位/滚动规则，独立卡片不参与正文H4采样。已有特殊私有颜色不冒充全量覆盖；复查条件：按部件新增像素证据 |
| 旧TipTap、独立导图/白板、系统窗口、导出 | 保留原内容/样式及各自入口；不转换旧文档。验收人：用户；复查条件：分别完成领域颜色注册、系统支持与独立导出契约 |
| 人工与性能 | 未补真人IME候选窗/物理DPI/读屏、长文配色性能、大图峰值/色彩管理或完整真实模型会话。沿原人工验收清单，不解除T14阻断 |

复用 `@material/material-color-utilities@0.4.0`（Apache-2.0，Material Foundation GitHub）；依赖精确锁定，许可证由现有 `editor-license-notices.mjs` 收录到随包第三方声明。通过官方DynamicScheme构造参数替换研究中的只读色板赋值；Vitest内联该包以适配其分发产物中的无扩展名ESM导入，不修改node_modules。连续彩度/角色映射/材质适配属于本项目代码，不宣称MCU官方策略。
