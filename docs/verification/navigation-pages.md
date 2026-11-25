# 目录与书签独立页面（2026-11-17）

## 2026-11-22 审计修复

目录的 Esc 和收起按钮共用回焦路径：宽窗回目录图标，窄窗保留打开前的抽屉并回目录图标，从关闭快速导航的外观面板临时打开时回「外观」。书签仍返回相应可见入口。

快捷细条列表只有一个 Tab 停靠点；↑/↓、Home/End 移动并滚动，→ 进入摘要，Esc 回细条，Tab 离开列表。区别分析更新、确认无条目和分析错误；36px 栏仅显示状态图标，错误由正文通知呈现，过期目录条目不可操作。窄窗入口名称、提示和图标同步切换。

`node scripts/check-quick-navigation.mjs --keyboard-only` 20 项通过（含 160 项长文、1440/760 宽、Worker 错误和恢复）；`--keyboard-only --tab-order-negative-control` 恢复 160 个 Tab 停靠点后按预期失败。`--rail-layout-only` 35 项、完整导航 110 项通过。证据 `docs/audit/quick-navigation-1795341964927/`、`quick-navigation-1795341095652/`、`quick-navigation-1795341104958/`、`quick-navigation-1795342001677/`。兼容输入有折叠结构时由外层 CodeMirror 滚动，完整专项据当前实际滚动容器测量。未重跑原生桌面、真实读屏、IME 或物理 DPI。


### Windows 隔离 Release 补验

`node scripts/check-ui-principles-desktop.mjs <隔离 manifest>` 使用生产 Release WebView2、合成文档与独立 AppId。启动前核对构建产物身份；操作前匹配 PID、EXE、启动时间、AppId 与 SQLite 路径。检查 **22 项通过，控制台/页面错误 0**：1440×900 与 760×560 CSS 视口回焦、160 条仅一个 Tab 停靠点、表格预览不修改原文且显式插入可单步撤销。Windows 选择合成背景后材质变化超过 10,000 像素，标题 191 个实心核心和正文 415 个近核心像素均未变。两次运行均确认合成原文落盘后正常关闭，未安装应用。

证据：`docs/audit/ui-principles-desktop-20261122181655/final/`（断言、截图、独立身份与关闭回执）；同轮 `npm test -- --maxWorkers=1` **162 文件、1436 项全部通过**，日志位于上一级。CSS 视口不等于物理 DPI；实际读屏、真人 IME 和物理 DPI 尚未验收。

## 原始验收记录

点击书签直接打开书签页，隐藏目录入口、快速导航工具和细条。书签/目录复用 `NavigationPanelHeader.tsx` 的标题行、双左箭头和退出按钮样式；页面标题贴正文容器顶部，无额外工具区。普通导航、展开列表和书签使用互斥本地视图状态；打开目录时清除旧书签视图，收起不会意外返回书签。

书签定位、删除、失效提示与重新绑定仍沿现有 navigation handler、快照、原操作重试和权限规则，无新领域动作或AI/MCP契约。退出/ Esc 回到细条，焦点恢复到可见入口；窄窗恢复至抽屉入口。焦点恢复在 React 布局阶段完成，避免下一帧覆盖用户随后聚焦正文的操作。

验证入口：

```powershell
node scripts/check-quick-navigation.mjs --rail-layout-only
node scripts/check-quick-navigation.mjs
node scripts/check-quick-navigation.mjs --rail-layout-only --bookmark-panel-negative-control
node scripts/check-adaptive-glass.mjs --navigation-background-only
```

负例必须失败：恢复书签页顶部混合工具后，独立页面断言拒绝。正常专项33项（`docs/audit/quick-navigation-1794923588425/`）、完整导航110项（`quick-navigation-1794923553341/`）通过，包含真实书签增删、失效与定位、四模式/双输入、原文撤销、共享退出图标SVG及标题栏几何、桌面/窄窗与键盘退出。已查看 `bookmark-page.png`，不是静态模拟图。

首轮独立页点击后焦点落到正文外，Esc 检查失败，已将入口焦点交给共用退出按钮；首轮原文输入/撤销回归亦失败，焦点恢复由下一帧改为布局阶段后通过，失败证据保留于 `quick-navigation-1794923440552/`。未重测原生运行、安装、真人IME或物理DPI。

背景/目录54项（`docs/audit/adaptive-glass-browser-1794923658084/`）、相关29项单测和lint通过。最终前端类型/生产构建、Windows Release及NSIS通过，日志与SHA256位于`docs/audit/bookmark-panel-final-build-*/`。交付`output/MosaicMind-0.1.1-bookmark-panel.exe`及同名`-setup.exe`。

## 收起栏高通透玻璃

用户确认的新方案取代整栏实色：仅收起的36px导航栏（含上下留白、窄窗入口）采用12%主题底色与8px背景模糊；展开列表、目录及书签保持实色。高对比模式使用系统底色。沿用原图背景，无图片副本；宽度、细条左端固定向右延长、顶部图标和2px滑条保持原布局。纯展示样式，无新领域动作或AI/MCP契约。

`node scripts/check-adaptive-glass.mjs --navigation-background-only`通过61项，四模式/双输入/明暗主题、560/2560宽度和独立书签页，使用不同合成图片核对像素：收起栏至少85%像素随图片变化且平均最大通道差>100，展开页变化0。关闭栏内模糊后2124个背景像素变化，正文像素变化0，避免以透明或实色冒充玻璃；高对比回退通过。证据`docs/audit/adaptive-glass-browser-1794924109364/`，已查看`rail-glass.png`。

负例：附加`--navigation-background-negative-control`恢复实色必须失败；附加`--navigation-blur-negative-control`取消模糊必须失败。相关29项单测及lint通过。本轮不代替独立桌面运行、安装、真人IME或物理DPI验收。

本轮两个负例均实际退出1：实色在透图断言被拒绝（`adaptive-glass-browser-1794924167597/`），无模糊在真实背景细节断言被拒绝（`adaptive-glass-browser-1794924217409/`）。`node scripts/check-quick-navigation.mjs --rail-layout-only`另通过33项（`quick-navigation-1794924289437/`），保留方向、连续滚动、窄窗、独立页及退出焦点验证。类型/前端生产/Windows Release/NSIS均构建成功，日志与交付SHA256：`docs/audit/rail-glass-build-20261117-220257/`；交付`output/MosaicMind-0.1.1-rail-glass.exe`及同名`-setup.exe`。

### 2026-11-25 无图纸面色差

收起栏在无图纸面以 5% 当前前景色着色，浅色纸面略深，深色纸面略亮。图片背景仍用原玻璃叠色与模糊，不变更边线、栏宽、展开页或高对比回退。未新增动作及 AI/MCP 接口。

- `--navigation-background-only` 63 项通过。浅色宽窗、深色窄窗真实截图中，细栏与相邻纸面的亮度样本相差约 10/11 个 8 位色阶；移除新叠色前后纸面采样不变。证据 `docs/audit/adaptive-glass-browser-1795608795058/` 的 `rail-flat-*.png` 与 `results.json`。
- `--rail-layout-only` 35 项通过（`docs/audit/quick-navigation-1795608874426/`）；不透图、取消模糊的两个负例均命中原断言（`docs/audit/rail-flat-background-negative-final.log`、`docs/audit/rail-flat-blur-negative-final.log`）。工程复跑见 `docs/audit/checks-20261125-201208-c171e9fd/`。
- 工程检查 9/9；隔离 Windows Release 导航专项 32 项通过，含书签操作、重启和现有 MCP 回归，三阶段均正常退出（`docs/audit/quick-navigation-desktop-20261125201709/`）。色差像素取样来自 Edge，未以桌面专项代替真实物理 DPI 或读屏检查。
