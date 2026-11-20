# R01：正文受管图片查看器

在 Markdown 分栏或阅读预览中，点击已显示的受管图片，或 `Tab` 到图片后按 `Enter`，可查看原图。支持适应窗口、按原始像素 100%／200% 显示、溢出滚动和 `Esc` 关闭；正常关闭返回图片焦点，保留正文滚动。「调整图片」和拖宽仍是独立入口。链接中的图片仍优先用作原链接，不新增嵌套的查看按钮。仅支持已渲染的当前文档受管 PNG/JPEG；不下载远程图、不另存原件、不广播图片内容。

打开和重试重新核对原生文档资源绑定及存储内容；失败时不把已有 Blob 用于大图，保留错误及重试入口。模态窗口复用仓内 `WorkspaceDialog`，保留现有可见图的缓存租约，不额外分配 Blob；文档、预览快照或关闭状态变化时退出，迟到回执不能重开窗口。核验任务纳入既有资源访问收尾。不写正文、资源、草稿、撤销栈或设置。交互借鉴固定 Cherry 客户端 0.5.3 的图片缩放，本项目未移植上游源码、素材或依赖。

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

## 验收

- 隔离 Edge **12 项**，原图片流程 **41 项**通过。验证键盘开关与回焦、滚动保持、横纵溢出、原文不变、窄窗口、深浅色、强制颜色/减少动效模拟、缺图、授权撤销后拒绝、重试、迟到回执和 URL 释放。注入跳过核验于撤权断言失败（预期）。截图与结果：`docs/audit/cherry-workbench-1795171890885/`、`docs/audit/cherry-workbench-1795171901099/`，负例日志：`docs/audit/r01-checks/`。
- 类型、lint、生产与原生 Release 构建通过；Vitest 147 文件、1332 项通过。隔离 Release WebView2 通过 **29 项**，正常关闭重启通过 **5 项**：系统选择合成 PNG、原生核验和实际像素缩放、回焦、原文无变化，及既有调宽、SDK 和持久化回归。两次正常退出均未强退。证据：`docs/audit/cherry-images-desktop-20261120185413/`。
- 真人读屏和实机高对比未验；高对比为 Edge 模拟。完整 Cherry 套件此前的局部模糊阻断未重跑。未开放外部字节/窗口能力，不计为 MCP 工具覆盖。
