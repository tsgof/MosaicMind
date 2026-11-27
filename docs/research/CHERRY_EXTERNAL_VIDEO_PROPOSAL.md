# Cherry 外链视频：确认后离线播放的宿主方案

2026-11-26 · **历史：原版已复测，隔离交互原型通过。** 用户随后批准，见[生产接入与验收](../verification/markdown-external-video.md)。 候选仅覆盖直接 MP4，不改受管视频、本地封面或原文件保存。

## 同夹具结果

Cherry Markdown 0.11.13（`3a5868d51ce28634cafbf4259e4ff6e3eb36fb57`，Apache-2.0）固定浏览器发布包，`zh_CN`、浅色分栏 1200px 和深色阅读 500px；原版与原型使用 `cherryVideoFixture` 的同一合成标题及 H.264 MP4，`.invalid` 只作模拟来源标识。原版用 Playwright 捕获并回应请求；原型的媒体只由本地夹具服务器提供，不向公网发请求。原版基线另见[视频封面与外链播放](CHERRY_VIDEO_POSTER_BASELINE.md)。

| 动作 | Cherry 原版 | 拟议原型及结果 |
|---|---|---|
| 打开文档 | `!video[标题](地址){poster=…}` 立即请求视频和封面，显示原生播放器，不自动播放 | 文档仅展示标题、来源和加载入口；请求 0。用于确认的界面是原型，不是生产样式或对齐证据。 |
| 查看来源再取消 | 无确认步骤 | Enter 查看来源，Esc 取消；焦点返回，仍无媒体请求。 |
| 确认媒体 | 原本已在预读 URL | 一次夹具请求（不带 Cookie 或 Referer），从 Blob 播放，不自动播放；真实播放、暂停和跳转。未请求封面。 |
| 加载失败或关闭 | 由浏览器媒体控件体现 | 拒绝错误 MIME 和声明超限响应；可以再次打开入口，取消实际中断延迟请求，关闭撤销 Blob URL。 |

上游 3 组观察、浏览器错误 0：`docs/audit/cherry-video-poster-upstream-1795703031256/`。原型 10 项、浏览器错误 0：`docs/audit/cherry-external-video-probe-1795703154139/`（截图 `01-unloaded` 至 `04-pending-narrow`、请求与 `results.json`）。既有 `markdownMedia.test.ts` 2 项通过。原型不替代生产解析、原生公网 DNS／TLS 校验、流式大小限制或桌面验收。

## 需确认的生产取舍

1. **识别 Cherry 外链视频语法，打开文档仍零媒体请求。** 分栏／阅读显示标题及来源；显式确认后才获取视频，保留浏览器原生播放控件，不自动播放；不更改 Markdown、不加入资源库。静态导出只保留文本/外链说明，不嵌入播放器或自动联网。
2. **首版只支持 ≤8 MiB 的直链 HTTPS MP4，不请求外链封面。** 不开放网页、M3U8、登录态、跳转链接或大文件串流。若需要远程封面，另行评估独立来源授权；本机受管封面不受影响。这一条与原版交互有可见差异。
3. 优先复用现有[地图的公网 HTTPS 约束](../verification/markdown-table-map.md)：生产走窄原生传输，限定公开域名并校验解析地址、固定连接地址、禁止代理和重定向，不携带登录态、Cookie、笔记内容或来源页；保持地图验证、媒体验证和权限各自独立。媒体须同时限制声明长度和累计字节，核对文件类型并由现有 WebView 播放。允许取消并在退出、折叠隐藏、换会话或旧预览失效时回收，过时结果不进入播放器。不能直接给浏览器 `<video>` / `<img>` 远程 URL，也不放宽 `media-src`。
4. AI 可查询已授权原文中的引用，但不能替用户确认联网或发起任意 URL 下载。生产前按仓库要求登记独立动作与缺口，复核授权、固定快照、明确人工确认、取消、状态和界面一致性。验收还须包含零 DNS/HTTP 的未确认路径、私网／重定向拒绝、伪造 MIME 和无长度超限、过期结果、外部 Markdown 与导出范围、隔离 Windows。

```powershell
$env:MOSAICMIND_CHROMIUM = 'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'
node scripts/check-cherry-video-poster-upstream.mjs docs/audit/cherry-gap-2026-11-26/cherry-markdown-0.11.13.tgz
node scripts/check-cherry-external-video-probe.mjs
npm test -- src/services/markdownMedia.test.ts
```
