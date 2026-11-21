# R07 · 手机宽度预览：Cherry 原版与布局探针

2026-11-21 · **实施前的对照与布局探针。** 当前功能见 [R07 手机宽度预览](markdown-mobile-preview.md)。 同一合成文档包含七列表格和九个小节；这项能力是桌面正文宽度预览，不是移动浏览器模拟或导出格式。

## 原版证据

固定 Tencent Cherry Markdown 基础库 0.11.13／桌面端 0.5.3，提交 `3a5868d51ce28634cafbf4259e4ff6e3eb36fb57`。跑正式基础库 npm 浏览器产物，`zh_CN`，侧栏显式启用 `mobilePreview`，不挂无关插件。桌面宿主对照加载同提交 `packages/client/src/styles/{global,app}.css`，以 `#markdown-editor` 匹配宿主选择器；不是运行 Cherry 桌面 EXE。

| 操作 | 实测原版 | 适配边界 |
|---|---|---|
| 打开分栏，点击预览右上「移动端预览」 | 手机图标 `sass/icons/uEA52-phone.svg`；按钮 30px、距右 10px，`span` 不可 Tab。启用后为居中 375 CSS px、内边距 25px／30px，画布单独纵滚并带阴影，无手机壳。源码不变 | 沿用同图标、按钮几何、入口、画布和阴影；原 `span` 改原生按钮，补可读名称、Tab、焦点样式和 `aria-pressed` |
| 阅读预览与分栏间切换 | 裸基础库 `previewOnly` 隐藏侧栏；桌面 `app.css` 让侧栏恢复显示，阅读可开启 375px，切回分栏仍保持开启 | 以桌面外观为准：分栏和阅读均有同一个右侧动作；源码与即时模式不增加入口。只改当前文档展示，不写正文或导出 |
| 在手机画布滚动到第 5 节再关 | 手机纵滚到 2,200px、标题距画布顶约 30px；原版通过 `innerHTML` 重新建节点，旧节点脱离，退出后预览滚动 0，原章节不在可见位置 | 不移植 DOM 重建；沿用宿主同一滚动元素、现有源码锚点和对象/查找状态，切换前后保留当前阅读位置 |
| 560px 窄窗分栏 | 预览栏只有 280px，原版仍固定 375px，画布比栏宽 95px | 建议放得下时保持原 375px，放不下时适配可用栏宽，不挤源栏；宽表仍在表内横滚。这是需要确认的可见差异 |

原 UI 取材为 Apache-2.0；实现时只复用图标和对应几何，不新增引擎、字体或资源。对照范围不会引入 Cherry 右栏的其它桌面命令。

## 本项目隔离布局探针

没有修改产品 CSS 或增加入口。使用真实 MosaicMind 编辑器、合成内存笔记，在测试里临时应用 `width: min(375px, 100%)` 并调用既有 `capturePreviewModeScroll`／`restorePreviewModeScroll`：宽窗手机画布精确 375px，源码列保持 670px；560px 窄窗预览图层为 258px，与原分栏轨道相同。宽表可独立横滚；阅读查找命中 1/1，Esc 回到预览。切回宽屏仍是同一个第 5 节节点，标题距离预览顶约 0.30px；原文、会话版本和 revision 未变化。这里只证明技术路径可行，不当成已做完的手机预览。

建议接入：沿用同一预览滚动容器和双输入的分栏同步，宽屏精确对标；窄窗限宽和保留锚点按上表执行。开关默认关闭，只保留当前文档会话状态，不保存新偏好。后续验双输入、关开/换模式时的滚动和焦点、表格横滚、预览对象、查找、深色/高对比/减少动效、草稿无改动和隔离 Windows。此方案随后获确认；落地和验收另见专项。

## 复现与证据

```powershell
node scripts/check-cherry-mobile-preview-upstream.mjs docs/audit/cherry-markdown-0.11.13.tgz
node scripts/check-mobile-preview-layout-probe.mjs
npm test -- src/editor/markdownScroll.test.ts src/editor/MarkdownInteractions.focus-and-modes.test.tsx src/editor/MarkdownInteractions.resources-and-search.test.tsx
```

- 上游 9 条观察：`docs/audit/cherry-mobile-preview-upstream-1795258083232/`；MosaicMind 布局探针 5 条：`docs/audit/mobile-preview-layout-probe-1795258439704/`。两组控制台错误 0；既有模式、滚动、资源与查找回归 25 项通过。
- 原版桌面 EXE、接入后的鼠标/键盘、隔离 Tauri、读屏与真实移动设备未验。
