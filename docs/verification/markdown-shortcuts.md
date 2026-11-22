# Markdown · 格式快捷键重绑

2026-11-22 · 工作台已接入；隔离浏览器已验，不是原生桌面发布验收。

从写作栏「?（快捷键帮助）」进入。加粗、斜体、删除线支持录入组合键、单项禁用和恢复默认。选择当前键位按钮进入录入，有冲突时保留两项原设置并提示相占的命令；Esc 取消并回到原按钮，Tab 正常离开。设置立即应用并走现有本机偏好保存链，保存失败沿用现有错误与重试入口。

- 保留默认加粗 `Ctrl+B`、斜体 `Ctrl+I`（Mac 使用 `⌘`）；删除线默认未绑定。首期候选仅为这两组键与 `Ctrl+Shift+7/8/9`（Mac 对应 `⌘` 与 `Shift`）。这是刻意有限的录入范围，不接管保存、查找、标签页、AltGr 或文本输入。
- 重绑只改变 Markdown 编辑器中的键位，不改变工具栏命令或 Rich Text。禁用命令键后不会回退到浏览器富文本格式；只读和组合输入不执行写入。快捷键执行仍走原格式事务及撤销，键位变更本身不写文档。
- 对照 Cherry Markdown 0.11.13（`3a5868d51ce28634cafbf4259e4ff6e3eb36fb57`）`ShortcutKeyConfigPanel.js` 的录入与重置交互；宿主只开放少量现有 Markdown 命令，不移植全局监听或整套配置。`workbench.local_view.writing_shortcuts` 只登记本地展示例外；授权格式命令沿用 `markdown_format_v1`。

## 复现与边界

```powershell
$env:MOSAICMIND_CHROMIUM = 'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'
node scripts/check-markdown-shortcuts.mjs
node scripts/check-markdown-line-focus.mjs
npm test
npm run test:integration
npm run typecheck
npm run lint
npm run build
python scripts/mcp-capabilities.py --check
```

- 浏览器 **17 项**通过、浏览器错误 **0**，覆盖标准输入、520px 兼容输入、即时编辑原生投影；默认键、键盘焦点、冲突和保留键拒绝、取消、重绑、禁用和复用、偏好重载、恢复、撤销、原查找和模拟组合输入。证据 `docs/audit/markdown-shortcuts-1795351570699/`。
- 行聚焦浏览器回归 **24 项**通过：`docs/audit/markdown-line-focus-1795351585044/`。快捷键设置测试覆盖旧值回退、重复配置、重载和输入保护。
- 全量测试 **1,442 项**、集成测试 **132 项**通过，类型、lint、生产构建及能力矩阵校验通过：`docs/audit/markdown-shortcuts-engineering-20261122204810/`。
- 未重跑原生 Tauri/WebView2、真实中文输入法、实体读屏、macOS 或非美式实体键盘。
