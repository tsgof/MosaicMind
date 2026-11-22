# 正文自适应柔光玻璃（2026-11-17）

已增量接入真实 Cherry 编辑器。入口：文字与背景 → 背景 → 阅读增强，关闭之后的首个启用选项为“自适应柔光玻璃（推荐）”；旧模糊、底板、柔光在“更多效果”选项组，参数和键盘入口保留。默认仍关闭，旧偏好不自动切换。按用户要求分阶段提交并构建本地 EXE，未安装、未发布；既有 T14 阻断不变。

## 2026-11-22 字形审计复核

旧断言用同一个 RGB 比较玻璃开关前后两帧，但 Edge 实拍中标题前景由 `(117,116,116)` 变为 `(94,94,94)`，正文也会自适应变色。现有分帧覆盖率断言保留；另要求标题的实心十字笔画在相同坐标精确匹配各帧前景。实测 **447/447**，正文近实心检查 **915/937**；注入 `--glyph-negative-control` 后标题实心笔画 **0/447**，检查按预期失败。未更改玻璃底板、透明度或模糊参数。

导航等待有效映射，不再误发通知触发重算。Edge 完整专项 233 项通过：`docs/audit/adaptive-glass-browser-1795342185339/`。

## 2026-11-17 清晰度调节

### 正文外侧自适应留白

后续视觉调整将固定32/20px留白替换为可用正文视口高度的4%/2.5%，顶部限12–48px、底部限8–32px；各窗格左右为自身网格宽度的2%，限8–32px。用户正文宽度仍限制列内居中宽度，大窗额外列内留白不属于外侧间距上限。纯CSS布局复用现有玻璃尺寸观察，不增加设置、持久化状态或工具契约。

本轮 `node scripts/check-adaptive-glass.mjs` **129项通过**、错误0，证据 `docs/audit/adaptive-glass-browser-1794884603125/`。覆盖560×400到3200×2200、四模式、不等宽分栏、上下界、开关不移位及原图/对比度/清晰字形回归；截图 `spacing-small.png`、`spacing-medium.png`、`spacing-large.png`、`spacing-unequal.png`。`--spacing-only --spacing-negative-control` 注入固定留白后退出1，正例入口 `--spacing-only`。首次下限断言未区分单/双栏、后续清晰度截图受前序滚动影响的失败记录保留；改为分栏核下限并隔离截图前置状态后全量通过。类型/lint/生产构建、相关16项测试通过。此轮未重跑隔离桌面、真实IME和物理DPI，原桌面结论不充作本轮布局验收。

入口：文字与背景 → 背景 → 自适应柔光玻璃 → 玻璃清晰度。0 更柔和，100 背景细节最多，50 为原自动基准；可恢复自动。滑杆只改变原自适应模糊（最终 0–32px），不降低对比底板不透明度，不改变正文/插图/选区。纯色低细节不叠加强模糊；无图时滑杆禁用，保留值并使用实色回退。新增 `glassClarity` 保存在原外观记录，旧配置默认为50，不变更原模式。调整经rAF合并，复用已解码图片，不重新解码或重建编辑器。

UI 与 AI/MCP 共用 `changeGlassClarity`。新独立 `markdown_glass_clarity_v1` 支持 get/change/reset/retry，严格0–100整数、独立背景授权、原session/version CAS、取消/撤权与固定回执；不修改v1/v2/v3原schema、描述符和黄金样本。旧v3只管理原模式参数，清晰度由新工具查询。覆盖清单更新为455动作、152 partial、41工具，严格完成0。

- 工程：类型、lint、生产/Tauri Release构建通过；前端 **1242/1242**（132文件）。新工具4项测试包含存储失败/原回执/retry、旧配置、重载、权限、撤权、取消和CAS，日志 `docs/audit/glass-clarity-tests.log`、`glass-clarity-tool-tests.log`、`glass-clarity-lint.log`。本轮没有Rust改动，未重跑Rust lib。
- 产品浏览器 **106项**、错误0：`docs/audit/adaptive-glass-browser-1794883029220/`。新增两端真实像素、键盘Home/End、恢复自动、窄窗、无图禁用和MCP同步；完整背景矩阵仍覆盖原默认50。清晰度0/100的区域最低对比 **8.34/5.19**，461个字形不透明核心变化0，158628个区域外像素变化0；相邻像素均差 **0.18→4.98**。样本区域为本轮原图平铺/右侧的正文玻璃内部24px，前景实色；不代表所有清晰度×所有背景的完整交叉矩阵或整应用无障碍认证。
- 负例：`node scripts/check-adaptive-glass.mjs --quick --clarity-negative-control` 固定真实滤镜为24px，滑杆数值仍变化，但背景细节像素检查拒绝，退出1；日志 `docs/audit/glass-clarity-negative.log`。
- 隔离WebView2：`docs/audit/adaptive-glass-desktop-20261117103709/`，独立appId尾缀20261117103709，逐次核PID/EXE/StartTime/数据库。初始20项、SDK19项、重启前5项、重启7项通过，错误0；真实原图柔/清两端最低 **6.23/5.20**，字形核心变化0。SDK设置75同步UI并保存，正常重启后SQLite、UI滑杆与全部设置一致。两次通过轮次和一次选图失败轮次均正常关闭，未强杀。

首轮系统选图对话框在取控件前失效，未进入功能验收；`initial-failed-picker.log/json`保留。正常关闭后，复用同独立EXE/合成存储重试真实系统选图通过；未扩大PID范围或回退真实应用。截图 `clarity-controls.png`、`clarity-controls-narrow.png`、`clarity-soft.png`、`clarity-sharp.png`，桌面 `mcp-ui-clarity.png`。复现仍用既有浏览器/隔离桌面入口，原人工IME、物理DPI、OS故障、真实模型和长时性能待验项不变。

## 2026-11-17 视觉调整

按用户反馈移除 Markdown 编辑区独立标题输入栏及标题玻璃带，保留工作区重命名入口。各窗格仅绘制正文圆角矩形（16px），顶部留 32px 清晰背景，底部留 20px；各种效果共用阅读视口间距，切换时不移动正文。正文内 Markdown 标题保持原样，不新增设置或改工具契约。

本轮 `node scripts/check-adaptive-glass.mjs` 再次 **98 项通过**，错误 0，包含双输入四模式、小窗、滚动、原图与完整背景矩阵、真实像素及 MCP。最新证据：`docs/audit/adaptive-glass-browser-1794882076526/`，截图 `original-light.png`、`original-dark.png`、`narrow.png`。上方留白加入开关像素对照，圆角/标题缺失/上方留白加入几何检查；`--layout-negative-control --quick` 恢复直角后按预期退出 1。仅比较一致预览焦点的截图，避免把底部原生焦点环变化误算材质泄漏。

前端全量 **1237/1237**（131 文件）通过，日志 `docs/audit/glass-ui-20261117-tests-final.log`；相关编辑器/领域测试 30 项、应用重命名/快捷键/删除测试 17 项也分别通过。移除标题后，旧 UI 测试改走真实重命名对话框，保存和快捷键断言保留；粘贴测试改用搜索框，修正原先搜索框文件粘贴被正文接管的问题。类型、lint、生产构建通过。此轮未重跑隔离桌面/真实 IME，下面 2026-11-16 的桌面与像素数字保留其原轮次含义，不能证明新布局已通过桌面验收。

## 实现与兼容

- `AdaptiveGlass.tsx` 只读窗格边界及 computed 前景色，不读取正文来生成材质。背景图片 → 独立玻璃层 → 原生正文。每个可见窗格及其原生滚动条各自覆盖，窗格外留白背景清晰；正文宽度只限制文字。玻璃尺寸限定视口，不随文档高度增长。16px 圆角，无高光、折射、色散和阴影。前景、插图、光标、选区及 IME 不进入滤镜。
- `editor/glass/` 对已获授权、由原选图流程压缩保存的嵌入图片解码。最大边 512px 缩略图只回读一次，复用 RGBA；空闲最多缓存两张，换图/卸载释放 lease，未完成解码取消，旧异步结果不能更新新图片。没有新增图片网络入口或第三方依赖。
- 每区取包含 48px 邻域的 36×28 样本。映射复用当前背景的 cover/contain、320px 平铺和五种 position，包含负剩余空间、透明像素与 contain 留白，按 CSS 顺序计算饱和度/亮度。布局、主题、前景和图片变化合并 rAF 更新；内容高度、连续输入和滚动不引发静止背景采样。Observer、字体/媒体监听和帧均在 effect 清理。
- 环境色以 6% 混入可读底色；按样本明暗范围使用 0 或 8–24px 原生 `backdrop-filter`。自动求不透明度，常规正文目标 4.9，再留 3.5% 余量；自定义中灰前景使用其可达目标（下限仍高于 4.5），必要时换用相反底色或实色底板。无图、加载中和失败时直接使用可读实色底板，不替用户选图。高对比模式停用装饰，减少动态效果下无过渡。
- 沿用唯一 `readingEnhancement.mode` 和 `markdown.editor.appearance.v1` 记录；旧参数和迁移规则不变。不新增迁移、不保存派生 tint/alpha/blur，不写 Markdown，不重建编辑器或改保存回执。新增设置只扩展持久模式表示。
- UI、内部调用与 MCP 共用 `changeAdaptiveEnhancement` / `adaptiveEnhancementHandler`。独立 `markdown_reading_enhancement_v3` 提供 get/change/reset/retry、严格 schema、原 session/version CAS、背景独立授权和有界原回执。环境色与对比度仍自动适配，清晰度通过独立滑杆调节；旧参数编辑仍不会切换模式。reset 只关闭材质，保存失败显式 retry。
- v1/v2 schema、描述符、枚举及原黄金样本冻结。玻璃状态下旧底板/柔光 v1 与增强 v2 的新查询/修改/reset/retry 使用已有 `conflict`、`snapshot:null`，提示改用 v3；不虚报 off，不新增旧错误枚举。既有 operationId 仍返回原回执。背景/文字颜色工具本就能表达自己的参数，继续有效。重启恢复偏好，操作表不跨 renderer 恢复，必须新查询 session。

选择原生 CSS 与小型控制层，是因为现有背景/底板已提供绘制和保存边界；第三方实验库不能直接满足图片取色与前景对比约束，无需引入整套折射引擎。本轮没有复制第三方 shader 或库代码；既有 Cherry/CM 许可证声明沿用。

## 2026-11-16 初轮验证结果

独立选型实验仍仅见 [glass-material-evaluation](glass-material-evaluation.md)，下表全部来自本轮产品源码和真实编辑器，不引用实验通过数。

| 层次 | 本轮结果及证据 |
|---|---|
| 工程 | `docs/audit/checks-20261116-223817-116a2f20/`：9 项入口退出 0；typecheck、lint、前端 **1237/1237**、集成 **131/131**、生产构建、两个生产 Worker、写作契约、能力清单通过 |
| 原生 | 隔离 TEMP 串行 Rust lib **111/111**，`docs/audit/glass-native-check/final/cargo.log`；独立身份 Tauri Release 构建通过 |
| 真实 Edge 编辑器 | `node scripts/check-adaptive-glass.mjs` **98 项**、console/page error 0；`docs/audit/adaptive-glass-browser-1794840070612/` |
| 旧效果回归 | `node scripts/check-cherry-workbench.mjs --reading-plate-only` **179 项**，错误 0；`docs/audit/cherry-workbench-1794839908030/` |
| 像素负例 | `node scripts/check-adaptive-glass.mjs --negative-control --quick` 必须退出 1；保留几何、移除真实底色和背景滤镜后最低对比度 **1.15**，检查拒绝；`docs/audit/adaptive-glass-browser-1794840047905/` |
| 隔离 WebView2 | `docs/audit/adaptive-glass-desktop-20261116222706/`：初始 **14 项**、SDK **15 项**、重启前 **4 项**、重启后 **6 项**，错误 0；两次正常关闭，未强杀 |

浏览器覆盖标准/兼容输入 × 源码/分栏/即时/阅读预览、标题/长段落/表格/代码、不同正文宽度、560px 小窗、深浅主题、无图、自定义文字色、减少动态/强制颜色模拟、连续滚动、快速换图/模式、采样失败、设置失败和重试、原选区/实例/undo/redo及 MCP 界面同步。原图 `C:\Users\LCX\Downloads\image-1.png` 及 22%/165% 曝光变体、纯白/黑、明暗分区、高饱和色与密集纹理均经过产品选图处理。15 种铺放/位置组合额外以原图的真实 CSS 背景截图对照缩略图坐标采样，区域均色最大单通道差 **4.36/255**（门槛 5），包含缩略图插值误差。

像素口径：隐藏前景但保留真实材质后截取 `.markdown-document`，仅检查标题/正文玻璃各向内 24px 的所有背景像素，与该区域实际正文实色比较；导航轨、附件浮动入口不作为背景样本。默认主题矩阵最低 **5.30**，自定义文字色/调整边界最低 **4.69**。不宣称 Markdown 显式局部颜色、语法彩色 token、边缘和整应用已通过无障碍认证。

明暗分区中 **805** 个不透明字形十字核心像素精确不变，导航轨之外 **389675** 个留白像素精确不变；普通插图 **11625** 个内部像素、透明插图 **3325** 个不透明内部像素精确不变（透明处看到的新背景理应变化）。纹理纯背景相邻像素均差：标题 **24.36→0.00076**，正文 **24.07→0.01793**。对比坐标、颜色、边界、原始带字/无字截图在 `pixels.json`、`stress-pixels.json` 及同目录 PNG。

隔离桌面使用 `com.mosaicmind.releasesmoke.appearance20261116222706`，每次操作前核实 PID/EXE/StartTime/appId/独立 `%APPDATA%` 数据库。原图副本经真实 Windows Open 选择，双输入四模式均连续滚动；472 个不透明字形核心不变，材质内部最低 6.08。真实 SDK 验证独立授权、发现、v3 修改/保存回执、幂等/冲突、旧工具拒绝、撤权和 UI 同步。正常重启后全部设置与合成原文一致，固定正文截图逐通道差 **0**。脚本：`run-glass-desktop.ps1`、`check-glass-desktop.mjs`、`check-glass-mcp.mjs`；命令只接受隔离身份。

初轮失败原样留存：浏览器夹具优化预热、进程路径分隔符、前景颜色取错主题、将独立导航轨变化算作背景；插图在只读模式注入、撤销分组/按键假设；桌面纯背景截图误含附件按钮。修正夹具/取样边界后复跑通过。工程首轮两个旧目录测试缺真实导航仓储/UUID且假定默认展开，已补齐夹具并保留定位、过期拒绝、原文/撤销断言；Worker VM 宿主补齐标准 `TextEncoder/TextDecoder`。首轮原生 110/111 有一个 OS 32 临时文件占用，单跑及全量独立 TEMP 串行复跑通过；不宣称根因已消失。

## 等宽分栏与无中线（2026-11-20）

当前验收以实际窗格和玻璃宽度为准：50/50 时等宽，30/70 自定义比例保留；对称留白隔开两栏，不绘制贯穿中线。两侧滚动条在各自玻璃内部，拖拽热区不压滚动轨道，键盘聚焦只显示短握柄。此处仅调整布局和焦点呈现，不新增设置或 AI/MCP 动作。

`node scripts/check-adaptive-glass.mjs --quick` 覆盖上述几何、浅深主题、双输入、560–3200px、两侧真实滚轮及模拟强制颜色／减少动效。`--spacing-only --split-scrollbar-negative-control` 复现旧预览玻璃内缩；`--spacing-only --split-divider-negative-control` 单独恢复常驻边框；`--spacing-only --split-focus-negative-control` 移除源码焦点提示。拖拽、键盘与切模式另用 `node scripts/check-cherry-workbench.mjs --objects-only`，原生用[工作台隔离桌面](ui-workbench.md#可复现验收)。

## 分栏中轴滚动条（2026-11-17）

以下是历史贴线方案与结果，已被上面的无中线方案取代。

左侧正文原生滚动条与预览左边框共用分栏边界；预览左留白使用边框内 padding，不再用 margin 把可见线推离滑条。兼容 textarea 使用整窗格滚动范围并通过内边距保留阅读宽度。未新增设置或领域动作，沿用现有分栏比例／输入方式工具。

前轮48项只比较滑条与推算的网格边界，未比较实际可见预览边框，用户桌面截图确认仍有间距；该轮不作为贴线验收。修正后 `node scripts/check-adaptive-glass.mjs --spacing-only` 通过56项：图片玻璃背景、实际可见1px边框与滑条间距0、双输入、明暗主题、560/1440/2560/3200 宽度（含 2560×1440）、30/50/70 分栏比例、真实滚轮及既有留白。附加 `--split-scrollbar-negative-control` 恢复用户拒绝的预览外边距布局，按预期退出1。证据：`docs/audit/adaptive-glass-browser-1794917384756/`，含全图、边界放大图及逐项几何JSON。相关单元测试25项、lint与含类型检查的前端构建通过。

隔离 Release `com.mosaicmind.releasesmoke.appearance20261117201208` 经 PID/EXE/StartTime/应用身份/独立存储核验，真实系统选取本轮合成图片，`node scripts/check-split-scrollbar-desktop.mjs <manifest>` 通过33项；同样覆盖上述双输入、主题、尺寸与比例，各项可见边框间距均为0。正常关闭且合成原文已持久化，未结束现用应用。证据：`docs/audit/split-scrollbar-desktop-20261117201208/`。首次原生构建因现用旧 EXE 锁定失败，改独立输出目录构建，未覆盖运行中的 EXE。物理DPI/IME及综合玻璃待验保持。

补跑 `--quick` 在阅读预览的 `opaque glyph cores stay sharp and unchanged` 断言失败；使用 HEAD 原版 `adaptiveGlass.css` 复跑同样失败，当时不能报告玻璃综合回归通过。两次失败均保留在本地审计目录；未放宽像素断言。本次56项通过仅代表留白与滑条专项，本轮未处理这项既有像素检查问题。

## 性能与限制

同一 Edge、同一 122288 UTF-16 合成文档/背景/输入路径，off/glass/off/glass，每轮 12 次真实按键、90 次滚动及 1.5s 空闲。四轮静止背景在空闲、长文输入和滚动期间新增采样/求解均为 **0**。同步取样 P95 **0.4ms**，求解 P95 **2.5ms**，只代表本轮变化时控制层；不含图片解码或异步 GPU 完成。

| 模式轮次 | 按键→input 事件 P95 | 按键→两帧 P95 |
|---|---:|---:|
| off 1 | 37.2ms | 42.2ms |
| glass 1 | 37.2ms | 42.8ms |
| off 2 | 37.2ms | 43.0ms |
| glass 2 | 40.7ms | 46.1ms |

原始全部样本在最终浏览器 `performance.json`。两帧包含异步调度及绘制机会，不能等同 GPU 完成；短样本不证明性能最快、长期 60fps或无泄漏。只测兼容源码长文性能，本轮未完成 1MiB、标准输入/桌面长时 GPU 与内存性能专项。

待人工：真实微软/百度 IME 候选窗、物理 125%/150% DPI、读屏、实际系统强制色/减少动态设置、OS 磁盘满/ACL/断电、真实模型完整会话。取消/撤权/保存失败注入和跨重启 CAS 在领域/协议测试覆盖；不等于系统级故障与真实模型验收。桌面只使用原图，其他背景矩阵为浏览器验收。能力清单继续记 partial，不将这些待验项记完成。

## 两侧滚动条统一进入玻璃（2026-11-17）

材质边界由文字列改为窗格边界，包含原生滚动轨道；预览左侧 padding 保留中缝，源码滚动条仍贴实际分隔线。正文最大宽度、居中、滚动容器和领域工具不变。两侧继续使用已有7px原生滚动条，玻璃模式轨道上下各缩进12px避开圆角。

`node scripts/check-adaptive-glass.mjs --spacing-only` 88项通过，含四模式留白与实例/选区、明暗主题×双输入×560/1440/2560/3200宽度及30/50/70分栏比例、两侧真实滚轮、玻璃与轨道右缘/上下几何一致。证据 `docs/audit/adaptive-glass-browser-1794921393584/`；已查看 `split-scrollbar-light-compatible-1440.png`。附加 `--glass-scrollbar-negative-control` 将预览玻璃缩窄后，在真实轨道归属检查被拒绝；lint通过。本轮未重测桌面运行、真人IME或物理DPI。
Windows Release及NSIS构建通过（含类型检查与前端生产构建）；产物 output/MosaicMind-0.1.1-glass-scrollbars.exe 和 output/MosaicMind-0.1.1-glass-scrollbars-setup.exe，日志及SHA256见本地 docs/audit/glass-scrollbars-build-*/。
