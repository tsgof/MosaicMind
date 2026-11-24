# Markdown 统一阅读增强（2026-11-11）

“页面与阅读 → 阅读增强”只选择关闭、自适应柔光玻璃、文字附近背景模糊、半透明底板、文字柔光之一。玻璃为首个推荐启用选项，旧效果在更多效果组；旧偏好不迁移为玻璃。参数分别保存，切换不清参数；只有选定模式绘制。底板、柔光沿用现有控件、CSS 与设置保存链，不重建编辑器。无背景图片时局部模糊提示选图后生效，不自行选图。2026-11-16 产品玻璃实现、独立 v3 契约与本轮验收见[自适应玻璃](adaptive-glass.md)，下列旧轮次结果不替代本轮通过项。

## 状态与兼容

- `readingEnhancement.mode` 是唯一模式权威，保存在原 `markdown.editor.appearance.v1` 设置记录；不新增正文权威或数据库迁移。旧值缺少模式时按底板 tone 非 off → 柔光 tone 非 off → 图片且旧 blur > 0 → 关闭映射；零浓度仍保留用户原先选定模式。旧 blur 超过新局部强度上限 32px 时映射取 32，原值完整保留。
- 原 `readingPlate`、`textHalo`、`backdrop.blur/tint` 均保留。新模式下旧全局模糊和遮罩始终不绘制，关闭也不恢复它们；饱和度、亮度、图片铺放及正文色调继续生效。兼容说明可在背景面板展开。首次后续保存写入明确模式，重启不重新启用保留的其他效果。
- UI 与新 `markdown_reading_enhancement_v2` 共用 `changeReadingEnhancement`。`patch.kind=mode` 显式切换；`blur/plate/halo` 仅改参数。沿用背景独立授权、session/version CAS、有界原回执、提交前取消、保存失败保留显示并显式 retry。保存已开始不伪造撤销，重载后须新查询。
- 旧 v1 输入、输出、描述符及 Action 枚举冻结。底板/柔光 v1 显式 tone 启停映射到唯一模式，非 tone 参数只修改保留值；旧查询对未启用模式返回 tone=off，其他参数保留。完整保留色调可由 v2 查询。旧背景工具修改 blur/tint 只保留旧参数，不恢复全局绘制。旧描述符的叠加/恢复文字是冻结历史语义，当前行为以本条兼容规则和 v2 为准。

## 绘制与资源

局部模糊使用同位置、同铺放的背景图绘制层，原生 CSS filter 只模糊该图片副本，再用常驻 SVG 文字行/块羽化蒙版裁切。前景、光标、选区、插图不进入滤镜。标准输入和预览读取可见 DOM 文本范围，顶层有序块二分定位；兼容 textarea 用脱离 DOM 的画布测量行宽、缓存行高前缀，不复制可编辑正文。滚动、布局、资源和字体更新合并至下一 rAF，不再等待 60ms 或逐帧替换 PNG URL；关闭/卸载清理 observer、事件、帧和缓存。蒙版几何和滤镜范围限视口，不逐键测量全篇。强度 0 不创建绘制层；柔光浓度 0 不挂载阴影状态。高对比模式停用装饰背景。

复用现有 Apache-2.0 Cherry、MIT CodeMirror 6.43.14 的宿主和可见行 DOM；无新依赖。浏览器没有 textarea 可见字形范围 API；通用 caret mirror 会复制正文，故用少量画布行宽适配，而非引入另一编辑器或第二正文副本。正文/保存/撤销/IME 协议不变。

## 验证及原始证据

### 2026-11-24 滚动截图采样复核

诊断复现了 3/255 通道差；对应四次采样的 SVG 蒙版路径、层几何和滚动位置完全相同（`docs/audit/paper-reading-1795499839625/blur-scroll-compatible-即时编辑-state.json`）。Playwright 默认隐藏光标会写入、恢复正文控件的行内样式，这些变化可唤醒局部模糊的 DOM 观察器。回归先聚焦模式按钮，再以 `caret: 'initial'` 采集滚动帧与稳定帧，展示截图放到断言后；产品绘制代码不改。

`node scripts/check-paper-appearance-regression.mjs scroll` 覆盖双输入 × 四模式，每模式 12 次正反滚动，仍要求两帧内更新蒙版、截图最大通道差 ≤1/255。最终滚动专项串行三次均 16/16；附加 `--blur-scroll-negative-control` 注入 60 ms 延迟，八组两帧断言均失败并退出 1。`--blur-scroll-diagnostics` 可留存蒙版与几何；日志见 `docs/audit/paper-scope/capture-final-*.log`。完整 `reading` 套件仍有一次 78/79，未将其标为稳定通过。用 `reading --blur-scroll-diagnostics --blur-scroll-viewport-capture` 改从固定视口裁片截图，也复现了 3/255。标准源码组不再滚动、蒙版路径／几何／滚动位置保持相同，两张相隔 180 ms 的稳定截图仍相差 3/255；滚动帧与第二张稳定截图则逐像素相同。该样本不能归因为蒙版延迟，证据在 `docs/audit/paper-reading-1795500537670/blur-scroll-standard-源码-{moving,settled,control,state}.*`。保留原像素阈值及间歇失败，不把浏览器采样差异直接当作产品绘制回归。本次只改浏览器验收脚本，不替代隔离 WebView2 和物理显示器人工验证。

### 2026-11-24 隔离 WebView2 Release 滚动

`powershell -NoProfile -ExecutionPolicy Bypass -File scripts/run-glass-desktop.ps1 -ReadingScroll -CdpPort 19939`：独立 Cargo 输出、独立 EXE/appId/存储，核对 PID、EXE、StartTime、应用身份和数据库路径后，才创建合成笔记、导入合成背景并操作。默认 Release 输出被现用进程占用，构建拒绝覆盖；未关闭该进程，改用独立构建输出。两次合成笔记均在正常退出前核对已保存，无强制终止。

- 首跑 **15/17**：八组两帧蒙版更新和 WebView2 输入滚轮均通过；两种输入的分栏截图各有 164/574692 像素超过原 1/255 阈值，最大差 2/255；其余六组像素一致。见 `docs/audit/adaptive-glass-desktop-20261124142202/`。
- 新 appId 诊断复跑 **17/17**，控制台错误 0；八组的滚动帧、稳定帧和再次稳定帧逐像素相同，采样状态一致。见 `docs/audit/adaptive-glass-desktop-20261124142953/` 中的 `reading-scroll-desktop-results.json`、`reading-scroll-webview2-wheel.png` 和 `blur-scroll-*-state.json`。
- 冷启动复核 **5/5**，控制台错误 0。核对第二轮 EXE 的 SHA-256 和前次正常退出、合成正文已落盘的回执后，以相同 appId 和独立数据库重新启动；PID 与 StartTime 重新核验。`node scripts/check-appearance-desktop.mjs <新进程清单> reading-scroll-restart` 不重新设置外观：正文逐字一致，实际 CSS 使用 SQLite 中保存的图片和模糊强度，仅局部模糊绘制，首次滚轮后蒙版更新。再核对正文落盘并正常退出。截图、身份、结果及退出回执见同一证据目录的 `reading-scroll-restart-*`、`verified-identity-reading-scroll-restart.json`、`close-reading-scroll-restart.log`。
- 结论：隔离桌面能复现长文滚动、WebView2 滚轮输入及冷启动回读，未观察到两帧蒙版超时；像素检查两次结果不同，不标记为稳定通过。保留 1/255 阈值。未验物理屏幕观感、真实 IME、系统图片选择对话框及完整桌面外观套件。

### 2026-11-15 滚动模糊层更新

移除蒙版更新的 60ms 定时器及 canvas PNG 编码/图片地址替换，改为稳定 SVG mask 引用、单个可见文字区域 path 与原生羽化滤镜；滚动按 rAF 合并。强度变化只更新 CSS 滤镜，不重建蒙版观察链。原生正文、选区、滚动和撤销协议不变，无新增工具或修改 AI/MCP 契约。

`node scripts/check-cherry-workbench.mjs --blur-scroll-only` 覆盖两种输入 × 四种显示模式，每种连续正反滚动 12 次，验证移动样本在两帧内更新蒙版，并对比采样画面与 180ms 后的正文区域像素。17 项通过，八组像素最大通道差均为 0，证据 `docs/audit/cherry-workbench-1794719146921/`；附加 `--blur-scroll-negative-control` 注入原 60ms 延迟后首组失败，证据 `docs/audit/cherry-workbench-1794719131210/`。该脚本同时接入阅读增强浏览器回归。初版脚本误切换已启用阅读模式、选错即时编辑滚动元素及撞到滚动底部的失败原样留存，不将这些失败当作产品复现。真实 WebView2 GPU/物理显示器连续滚轮观感仍需桌面人工验证。

阅读增强完整回归 179 项通过（含上述滚动检查、模糊像素、字形核心、MCP/UI 同步、选区和原撤销链），证据 `docs/audit/cherry-workbench-1794719193003/`。局部图片细节均差 16.92 → 2.50，远处取样像素精确不变。typecheck、lint、相关单测 8/8、Tauri Release 构建通过，产物 `src-tauri/target/release/mosaicmind.exe`；本轮未启动默认身份桌面应用。

### 2026-11-15 滑条鼠标坐标修复

模糊强度/扩散范围的 SVG 轨道铺满容器，但外观标签的 `justify-content: space-between` 使内部自动网格列保持原生 129px 宽度，鼠标命中区域与绘制宽度不一致。`vectorPaintInput.css` 显式设置 `minmax(0, 1fr)` 列，让原生控件和 SVG 使用相同宽度；继续复用原生鼠标、键盘与已有设置/AI handler。

`node scripts/check-cherry-workbench.mjs --range-pointer-only` 使用真实鼠标在两条可见轨道的 20%/80%/50% 点击、抓取圆点及拖至 90%，并验证 Home/End；覆盖深浅主题及 1280/760/560px 窗口。旧实现在首个 20% 点击即失败（轨道 288px、原生控件 129px），证据 `docs/audit/cherry-workbench-1794718115249/`；修复后首轮 85 项通过，证据 `docs/audit/cherry-workbench-1794718388336/`。该鼠标检查同时接入原阅读增强浏览器/桌面共享验收，不再仅靠键盘设置参数。物理 DPI 与真实桌面鼠标人工验收仍待验证。

修复后最终滑条矩阵（含 560×600 小窗口滚动）85 项通过，证据 `docs/audit/cherry-workbench-1794718580491/`；阅读增强浏览器回归（含实际像素、MCP/UI、正文/选区/撤销）163 项通过，证据 `docs/audit/cherry-workbench-1794718408195/`。typecheck、lint、VectorPaintInput 单测 2/2 和 Tauri Release EXE 构建通过；未启动真实桌面应用。

2026-11-11 原始日志、身份、合成图片、原始截图、坐标与指标在已忽略的 `docs/audit/reading-enhancement-20261111/`。浏览器完整证据：`docs/audit/cherry-workbench-1794399309233/`。最终像素矩阵：`enhancement-final-pixels-1794399807238/`；取样坐标见 `regions.json`，不是只检查 CSS 或设置值。

| 检查 | 结果 |
|---|---|
| 类型、lint、生产构建、两个生产 Worker、写作包契约、能力清单、集成测试 | 通过 |
| 全量前端 | 1104/1104（最终显式两 worker）；v1 黄金 schema 测试不更新，新增 v2 独立黄金样本 |
| Rust lib | 独立临时目录串行 107/107 |
| 完整 Edge 工作台 | 200 项，控制台错误 0；两条输入、四种显示方式、主题/高对比/窄屏、UI/MCP 同步 |
| 最终 Release / WebView2 149 | 阅读增强 44 项、原外观 26 项，错误 0；含实际像素、零强度、扩散/强度、滚动、实例/原文/选区/undo/redo及 SQLite 回读 |
| 最终 EXE：外部 MCP SDK → stdio EXE → named pipe → renderer | 14 项通过；发现、独立授权、参数与模式分离、原回执、冲突、撤权、旧工具互斥及真实 UI 同步 |
| 最终 EXE：真实系统选图及正文插图 | 7 项通过；背景/受管插图均走 Windows Open；7560 个完整插图像素精确不变 |
| 最终 EXE：正常关闭、重启 | 模糊/关闭各 10 项，共 20 项；两次均非强杀；每种状态的 423320 个正文区域像素与重启前精确相同，原文及全部模式参数一致 |

绘制探针在实施前于独立 WebView2 验证：附近图片横向相邻像素平均差 28.61 → 7.26，远处不变，1702 个 3×3 不透明字形内部像素不变。最终 Release 同口径局部细节 27.99 → 4.09；远处取样 30.7375 → 30.7375，最大通道差 0；4018 个 3×3 字形核心和 4580 个五点不透明十字核心均不变。细笔画使用五点核心，避免因没有 3×3 实心方块而冒报未验证。

WebView2 柔光归零与最初关闭帧有 465/420690 像素（0.111%）单通道最大差 1/255，核心不变；随后关闭对照帧同样仅有此量级取整差。验收限差幅 ≤1/255、面积 ≤0.2%、核心完全不变；浏览器 CPU 路径要求精确相同。不把真实效果的数十级通道差和数十万像素变化归入误差。原始关闭/模糊/底板/柔光/零值/再次关闭帧及各矩阵指标全部保留。

原始整数像素裁片另存 `raw-pixel-crops/`（21 张及来源/坐标/SHA 清单）。四张完整实机截图为 `final-comparison-{off,blur,plate,halo}.png`；无缩放正文裁片拼图为 `four-mode-comparison.png`。正文插图初次按元素截图时，分数坐标向外取整多含顶端一行背景，差异仅此 120 像素；原图与差异图保留。最终按图片边界内完整像素取样，7560 像素最大差 0，不把边界外背景当正文插图。

中间失败保留：首次探针细字体核心不足；旧柔光裁片未覆盖粗标题；远处 ROI 先取到滚动条或实际邻近羽化区，后按同场景短行右侧取样；原生并行有 4 个已有数据库文件清理占用（OS 32），独立目录串行复跑通过；工程复查并行前端 5 个超时，复跑通过，不扩超时或改业务断言。资源脚本先后修正等待准备确认、成功插入自动隐藏窗口及前次结果待关闭的流程假设；重启脚本按 aria-pressed 识别阅读预览切换钮。均保留失败日志，不据此改变产品流程。

## 交付边界

EXE 为独立 appId `com.mosaicmind.releasesmoke.appearance20261111193000` 的未安装试用构建，数据位于 `%APPDATA%` 下同名目录，不会自动载入原笔记。未提交、未安装、未发布，不解除既有 T14 阻断。

实际启动并两次正常关闭/重启的交付件：`docs/audit/reading-enhancement-20261111/MosaicMind-ReadingEnhancement-final.exe`，SHA256 `4E597C58C75C38F025B5A1BC05D1DB73A079A9348DECD8D6727440BC1799CCB9`。汇总及各项原始证据入口见同目录 `final-summary.json`。

真实系统 IME 候选窗完整矩阵、125%/150% 物理 DPI、读屏、OS 磁盘满/ACL、长文完整性能专项和干净安装/升级仍未验证。本轮故障注入覆盖设置保存失败/重试和权限/取消，不替代这些系统人工验收。真实模型会话不等于本轮 SDK 跨进程验证。


## 当前阅读增强回归命令

统一阅读增强：浏览器 `node scripts/check-cherry-workbench.mjs`（`--reading-plate-only` 聚焦底板/柔光/增强）；桌面 `node scripts/check-appearance-desktop.mjs <隔离身份清单> enhancement-final`，同身份正常关闭重启用 `enhancement-restart`。`check-reading-enhancement.mjs` 覆盖互斥、真实图片细节/字形内部像素、零强度与关闭对照、两条输入和四显示模式、滚动、主题/高对比及实例/选区/撤销；每次 final 原始像素保存在独立时间目录。

桌面先用同一身份 `after-final` 跑默认色/真实 Windows 背景选图，再用 `check-reading-enhancement-resources.mjs <清单>` 验证明确确认的正文插图像素，`check-reading-enhancement-mcp.mjs <清单>` 验证真实 SDK/stdio/named pipe 与 UI 同步。正常关闭使用 `close-appearance-desktop.mjs <清单>`；它会先核 PID/EXE/StartTime/appId/存储和合成正文落盘，不强制结束进程。旧 `plate/halo` 阶段仅作历史复现，不作为当前互斥规则的验收入口。迁移和像素误差口径见上文。

正常重启像素对照：运行 `node scripts/check-reading-enhancement-restart.mjs <清单> blur-before`，经上述关闭入口正常退出后启动同一 EXE，更新清单中的 PID/StartTime，再运行 `blur-after`；关闭模式按 `off-before` / `off-after` 同样执行。对照原文、全部模式参数、真实正文区域像素和不透明字形核心；不通过重新设置模式来冒充重启恢复。
