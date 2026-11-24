# R07 · 手机宽度预览

2026-11-21 · **已接入，浏览器和隔离 Windows 已验。** 在 Markdown 分栏或阅读预览，点击右侧手机图标「移动端预览」，或 Tab 到按钮后用 Enter／空格切换。它按手机宽度排版同一份预览，不模拟设备、触屏或浏览器，不改 Markdown、撤销、保存版本、外观偏好或导出。默认关闭；切模式或在仍打开的文档标签间切换，可保留该文档的选择，关闭文档或重启后恢复默认。

## 原版对照与批准的适配

以同夹具的 [Cherry 原版基线](markdown-mobile-preview-baseline.md) 为准：Tencent Cherry Markdown 基础库 0.11.13、桌面外壳 0.5.3／`3a5868d51ce28634cafbf4259e4ff6e3eb36fb57`，`zh_CN`，侧栏启用 `mobilePreview`。只复用该功能的 `sass/icons/uEA52-phone.svg`、`sass/cherry.scss` 侧栏和画布几何；Apache-2.0 来源及适配已登记在 `public/EDITOR-THIRD-PARTY-NOTICES.txt`。无新运行时依赖。

| 上游 | MosaicMind | 验收与边界 |
|---|---|---|
| 分栏及桌面阅读右侧手机图标，30px 按钮、距右 10px；居中 375 CSS px，25px／30px 内边距和独立纵滚 | 同图标、位置与尺寸；常规宽度保留上游几何和画布阴影，复用主题色；原生按钮有名称、按下状态与键盘焦点。源码／即时模式不显示入口 | 鼠标、Enter/Space、浅色、深色与高对比 |
| 375px 不随更窄的栏缩小 | 栏宽不足时夹到该栏可用尺寸，宽表在表内横滚，不撑宽预览、源码栏或工作台 | 已批准差异；560px 窄窗、表格单元格焦点及双向分栏滚动 |
| 退出时 `innerHTML` 重建节点、滚回顶部；阅读和分栏间保留启用 | 复用同一预览滚动元素和现有源码锚点，进入和退出时保留章节，短暂隔离由布局触发的分栏滚动；查找查询和高亮仍在，Esc 回焦 | 已批准差异；固定快照和预览实例验证，不能从过期分析猜位 |
| 仅本机展示 | 当前文档会话 WeakSet，不改冻结 v1 或外部授权；活动合成候选或预览编辑未完成时不切换布局 | `workbench.local_view.mobile_preview` 登记为窗口例外；授权 `notes_read` 仍只读 Markdown 原文 |

## 复现与证据

```powershell
node scripts/check-cherry-mobile-preview-upstream.mjs docs/audit/cherry-markdown-0.11.13.tgz
node scripts/check-markdown-mobile-preview.mjs
node scripts/check-markdown-mobile-preview.mjs --negative-drop-anchor # 应在章节锚点断言失败
powershell -ExecutionPolicy Bypass -File scripts/run-markdown-chart-desktop.ps1 -Scenario mobile-preview
```

- Cherry 原版浏览器 9 条观察、控制台错误 0：`docs/audit/cherry-mobile-preview-upstream-1795258083232/`。不是 Cherry 桌面 EXE 验收。
- MosaicMind 浏览器 **18 项**、控制台错误 0：`docs/audit/markdown-mobile-preview-1795259233863/`。负例将切换时的锚点恢复换成滚到顶，在章节断言按预期失败：`docs/audit/markdown-mobile-preview-1795259258907/`。含标准／兼容输入、合成 composition、源列滚动／选区、撤销深度、表格和阅读查找保留、跨模式／文档隔离等。
- 隔离 Windows Release／WebView2 **7 项**、正常重启 **4 项**，控制台错误 0：docs/audit/cherry-mobile-preview-desktop-20261121190738/。使用独立 appId 和合成 SQLite 笔记，验证兼容输入下章节和同一 DOM、阅读查找命中、原文和 revision 不变、重启默认宽屏。两次正常关闭及持久性回执留档，未访问真实库。
- 全量 Vitest **160 文件／1,425 项**、类型、lint、前端构建、Rust Release、MCP 清单和差异空白检查通过。真人读屏、真实 IME 候选窗、实体键盘和真实移动设备未验；不作正式发布验收。

## 2026-11-23 工作树复验

兼容输入现只将活动源码窗口投影到 textarea；旧浏览器探针把该窗口与全文比较，误报失败。探针现同时核对输入窗口、CodeMirror 全文与草稿全文，以及会话、选区、保存版本和撤销深度。隔离 Edge 通过 **19 项**、控制台错误 0；移除锚点恢复的负对照仍在章节断言处失败。分别见 `docs/audit/markdown-mobile-preview-1795428871390/` 与 `docs/audit/markdown-mobile-preview-1795428878605/`。本次仅修订探针，未改产品代码，未重跑该功能的 WebView2 或真人 IME。
