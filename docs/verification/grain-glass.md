# 细砂玻璃

- 「页面与阅读 → 阅读增强 → 更多效果 → 细砂玻璃」；与柔光玻璃互斥，不更改默认模式或存量偏好。选图后用滑杆调节颗粒大小，3×3（默认）至 15×15，步长 2，显示当前尺寸；无图或取样失败使用实色可读底板，系统高对比使用系统色。
- 复用现有本地 512 像素上限的背景缩略、显示定位、窗格几何及衬色求解。每个输出纹理像素从核内复制一个完整 RGBA 样本；不做核内平均，平铺接缝可取另一侧像素。同图同档纹理稳定，不随滚动、输入、正文或选区变化。纹理与绘制不写入正文、导出或持久化设置；只保存模式和颗粒档位。未引入新依赖。
- 自动配色按选中材质采样，不借此更改原背景图。保持无光带、镜像及动效。
- `markdown_reading_enhancement_v4`：沿现有独立窗口背景授权，支持查询、切换、`{kind:'grain',kernel:3|5}`、关闭及保存重试。核更新不切模式；不返回图片、路径或正文。原工具的 schema 不变；无法表示当前模式的旧工具返回原 `conflict/null`，可按原操作 ID 核实既有回执。
- `markdown_reading_enhancement_v5` 支持滑杆完整范围；v4 输入输出不变，无法表示大于 5 的核时返回 `conflict/null`，不影响已有回执。

## 验收入口

- `node scripts/check-adaptive-glass.mjs --grain-only`：合成图同窗格 A/B、滑杆端点与键盘步进、真实滚动、选区与正文不变、无图、浅深及窄窗、高对比与减少动效；截图像素及失败留证另存 `docs/audit/`。
- `node scripts/check-adaptive-glass.mjs --quick`：原柔光、映射、几何、对比度与旧设置回归。`--negative-control --quick` 在撤掉材质保护后须拒绝。
- `scripts/run-glass-desktop.ps1`：不同 appId、合成库、真实选图与重启，`check-glass-mcp.mjs <manifest> --grain-only` 经 SDK 检查授权、切换与界面同步；旧玻璃与新版本结果分开记录。
- `grain.test.ts`、`markdownReadingEnhancementV4.test.ts`、`markdownReadingEnhancementV5.test.ts`：窗口边界、单点取样、可复现纹理、旧版本兼容、schema、授权、CAS、取消及重试。真实模型、真人 IME、物理 DPI、读屏和阅读舒适度不能由像素或 SDK 代替。

## 2026-11-27 实测

- 细砂专项 12 项通过，截图中两个窗格的材质内部与默认前景均达到 4.5:1；证据 `docs/audit/adaptive-glass-browser-1795766743995/`。原柔光 `--quick` 184 项通过；对比度负例按预期拒绝。
- 隔离 Release `com.mosaicmind.releasesmoke.appearance20261127160549` 确认真实选图；`node scripts/check-glass-mcp.mjs <manifest> --grain-only` 14 项通过，含独立授权、撤权、同窗 UI 同步及旧版本拒绝。经身份核验正常退出，冷重启恢复细砂、5×5 和原背景图，再次正常退出。证据 `docs/audit/adaptive-glass-desktop-20261127160549/`。
- 旧完整隔离桌面专项在柔光清晰度窗格外像素检查失败；独立复跑旧完整 SDK 流程在阅读预设「恢复原设置」可见性断言失败。分别见同一证据目录的 `initial.log`、`mcp-independent.log`，不以细砂专项替代。

### 颗粒滑杆

- 细砂浏览器专项 14 项通过，含 `Home` / `End` 端点、方向键步进及 15×15 实际纹理。柔光快速回归 184 项通过；定向单测 27 项、Lint、前端构建与能力矩阵校验通过。截图及原始结果见 `docs/audit/adaptive-glass-browser-1795767966527/` 和 `docs/audit/adaptive-glass-browser-1795768105019/`。
- 隔离 Release `com.mosaicmind.releasesmoke.appearance20261127162826`：基础桌面 20 项、独立 v5 SDK 15 项通过；冷重启恢复 15×15，左方向键更新到 13×13，正常退出。完整 SDK 流程仍在旧预设可见性断言失败。证据见 `docs/audit/adaptive-glass-desktop-20261127162826/`。本轮未重跑全量测试与柔光对比度负例。
