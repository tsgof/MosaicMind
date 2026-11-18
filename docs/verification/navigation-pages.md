# 目录与书签独立页面（2026-11-17）

点击书签直接打开书签页，隐藏目录入口、快速导航工具和细条。书签/目录复用 `NavigationPanelHeader.tsx` 的标题行、双左箭头和退出按钮样式；页面标题贴正文容器顶部，无额外工具区。普通导航、展开列表和书签使用互斥本地视图状态；工具栏打开目录时清除旧书签视图，收起不会意外返回书签。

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
