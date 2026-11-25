# 枝状与经典细条

2026-11-25。Markdown 编辑器的「页面与阅读 → 更多编辑选项 → 快速导航样式」可切换枝状／经典。旧设置缺少该字段时用枝状；既有显隐偏好不变。无标题时保留经典段落细条。移除栏顶「展开快速导航」按钮后，宽窄窗口都可直接打开目录和书签；逐段定位由目录内的「段落列表」进入。

枝状细条使用章节刻度，以留白分组；只有正文当前位置使用强调色。悬停只拉长当前细条，为直接子项显示中性连线；点击小目录的当前标题或子项才定位，点击前不改变正文布局、滚动、选区和原文。书签改用有名称的按钮，改名操作保留。方向键在细条间移动，向右键进入分支，Esc 返回。沿用现有派生标题、Floating UI（锁定 0.26.28 / MIT）和导航快照、定位及书签处理，不新增依赖、数据库迁移或 v1 字段。样式偏好独立本地保存；外部授权缺口见 [MCP 验证](../mcp/verification.md)。

## 合成验收

```powershell
node scripts/check-quick-navigation.mjs --branches-only
node scripts/check-quick-navigation.mjs --branches-only --branch-indent-negative-control
node scripts/check-quick-navigation.mjs --branches-only --branch-gap-negative-control
node scripts/check-quick-navigation.mjs
node scripts/check-cherry-workbench.mjs --outline-only
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/run-quick-navigation-desktop.ps1
```

### 章节刻度接入

- 枝状 25 项、经典 110 项、完整目录 33 项、导航玻璃 63 项通过。移除缩进与移除章间间距的两个负例分别命中实际布局断言。新版浅色、窄窗深色和结果位于 `docs/audit/quick-navigation-1795614149415/`；经典、目录和玻璃日志见 `docs/audit/chapter-marks-editor-*.log`。
- 生产 Release WebView2 的独立实例初始 10 项、重启 10 项、MCP SDK 16 项通过。真实兼容输入鼠标定位、书签事务和重启偏好记录在 `docs/audit/quick-navigation-desktop-20261125215012/`。测试使用专用构建目录与新前端产物；既有运行中的 EXE 未结束或替换。
- 类型、lint、生产前端构建和能力矩阵校验通过，前端 186 个测试文件、1572 项通过。实体触控、真实读屏、真人输入法及真实模型会话仍未验。

### 早期枝状方案

- 枝状浏览器 13 项通过，覆盖层级、下一级筛选、指针和键盘、显式定位、样式切换、窄幅深色、强制色／减少动效。截图与结果：`docs/audit/quick-navigation-1795611251097/`。取消缩进的负例被实际坐标断言拒绝。
- 经典导航 110 项、完整目录 33 项通过。浏览器结果分别见 `docs/audit/quick-navigation-1795611007873/`、`docs/audit/cherry-workbench-1795611320066/`。
- 独立 Windows 应用 8 项初始、10 项重启、16 项 SDK 通过（`docs/audit/quick-navigation-desktop-20261125205103/`）。经典偏好跨重启保存；旧书签和既有导航工具继续可用。首次因浏览器运行时路径退出，显式设置 `MOSAICMIND_BROWSER_NODE_MODULES` 后在同一个合成实例继续，核验退出和存储身份，未触及现用应用。
- 未进行实体触控、真实读屏、真人输入法和真实模型会话验收。
