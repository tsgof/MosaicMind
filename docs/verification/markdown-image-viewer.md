# R01：正文受管图片查看器

在分栏或阅读预览中，点击正文受管图片，或 `Tab` 后按 `Enter`，可打开全屏灯箱。右上关闭，底部原版图标支持放大／缩小、1:1、重置、左右各旋转 90°、水平／垂直翻转；滚轮缩放、按住拖动。多图时有缩略图、前后切换和幻灯播放；`Esc` 先停播放，再关闭并恢复原图片焦点和正文滚动。链接中的图片仍优先作为原链接；「调整图片」和拖宽保持独立。

使用 **Viewer.js 1.11.8（MIT）** 原版 JS/CSS 与底部工具栏，依赖名和锁定版本出自 Cherry Markdown 桌面端 0.5.3 的 `useImageLightbox.ts` 和仓库 `yarn.lock`（提交 `3a5868d51ce28634cafbf4259e4ff6e3eb36fb57`）；依赖无运行时传递包，MIT 全文进入生成的第三方声明。宿主适配保留原生模态层与资源权限，加中文辅助名称和减少动效，播放不请求系统全屏。没有复制 Cherry 客户端的宿主源码或其他资产。

仅使用当前文档已挂载的受管 PNG/JPEG Blob：所选图前后各最多两张，打开和重试时并行重新核验绑定和存储内容，核验失败的邻图不进入缩略图；所选图失败则显示错误与重试。复用并暂时持有已加载租约，不预载离屏图片或远程资源，不新增 Blob。文档、预览快照或关闭状态变化时退出；迟到核验不重开。旋转、翻转和缩放只改 Viewer.js 查看状态，不改正文、资源、草稿、撤销栈或设置。

**AI/MCP 边界：** 本地窗口打开、缩放和滚动不对外控制，原始图片字节不随笔记权限开放。替代入口：用户在分栏或阅读激活图片；已授权的 `markdown_images_v1` 查询固定快照中的图片元数据。验收人为产品负责人；有明确的独立字节授权或窗口控制需求时重新评审。无新增工具权限或协议版本。

## 专项命令

```powershell
$env:MOSAICMIND_BROWSER_NODE_MODULES = "$PWD/docs/audit/browser-runtime/node_modules"
node scripts/check-cherry-workbench.mjs --image-viewer-only
# 预期非零：跳过原生核验后，缓存图错误可见，必须在授权断言处失败。
node scripts/check-cherry-workbench.mjs --image-viewer-only --image-viewer-authorization-negative-control
node scripts/check-cherry-workbench.mjs --images-only
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/run-markdown-chart-desktop.ps1 -Scenario images
```

## 原查看器基线（替换前）

- 隔离 Edge **12 项**，原图片流程 **41 项**通过。验证键盘开关与回焦、滚动保持、横纵溢出、原文不变、窄窗口、深浅色、强制颜色/减少动效模拟、缺图、授权撤销后拒绝、重试、迟到回执和 URL 释放。注入跳过核验于撤权断言失败（预期）。截图与结果：`docs/audit/cherry-workbench-1795171890885/`、`docs/audit/cherry-workbench-1795171901099/`，负例日志：`docs/audit/r01-checks/`。
- 类型、lint、生产与原生 Release 构建通过；Vitest 147 文件、1332 项通过。隔离 Release WebView2 通过 **29 项**，正常关闭重启通过 **5 项**：系统选择合成 PNG、原生核验和实际像素缩放、回焦、原文无变化，及既有调宽、SDK 和持久化回归。两次正常退出均未强退。证据：`docs/audit/cherry-images-desktop-20261120185413/`。
- 真人读屏和实机高对比未验；高对比为 Edge 模拟。完整 Cherry 套件此前的局部模糊阻断未重跑。未开放外部字节/窗口能力，不计为 MCP 工具覆盖。

## Viewer.js 替换验收（2026-11-20）

- 类型、lint、生产与 Windows Release 构建通过；Vitest 147 文件、1332 项通过；MCP 覆盖清单生成检查通过，无新增外部能力。
- 隔离 Edge **18 项**、图片调整回归 **41 项**通过。用实际变换矩阵测左右旋转和双向翻转，用尺寸和位置测 1:1、缩放与拖动；验证原版全屏灯箱、缩略图、幻灯片、键盘、回焦、正文滚动、授权失败与重试、拒绝失权邻图、迟到回执、Blob 释放。跳过核验的负例在撤权断言失败（预期）。截图与断言：`docs/audit/cherry-workbench-1795174114326/`；负例日志：`docs/audit/r01-viewerjs-checks/`。
- 独立 appId 的 WebView2 **29 项**、正常关闭重启 **5 项**通过；实际核验 Windows 原生导入 PNG、90°旋转、原文与焦点不变，及原宽度调整、SDK 和持久化。两次关闭未强退。证据：`docs/audit/cherry-images-desktop-20261120192613/`。
- 高对比为 Edge 模拟；真人读屏、实机高对比与触控捏合未人工验收。完整 Cherry 套件原有模糊像素阻断不在本次复验范围内。
