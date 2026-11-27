# Markdown 外链 MP4

2026-11-26 · 已接入分栏和阅读预览。源码中单独一段写 `!video[标题](https://example.org/clip.mp4)`（可带 Cherry 的 `{poster=…}`，只保留源码、不请求封面）。打开文档只显示标题、来源和加载按钮；确认完整地址后才联网。不自动播放，不修改正文、不持久缓存、不加入资源库。外部 `.md` 原位窗口仍是源码编辑器，不增加预览或改写文件的路径。

## 对照 Cherry 0.11.13

同一固定构建、窗口条件和夹具见[原版及原型](../research/CHERRY_EXTERNAL_VIDEO_PROPOSAL.md)。

| 原版动作／结果 | MosaicMind 行为 | 状态 |
|---|---|---|
| 打开分栏／阅读即请求视频、封面，原生控件等待播放 | 已批准差异：先展示来源，用户可取消；确认后只请求视频；不自动播放 | 生产浏览器与隔离 Windows；浏览器确认前 IPC 与媒体请求均为 0 |
| 原生播放、暂停、跳转 | 播放器仅接收本地临时 Blob；关闭和换模式释放 | 浏览器真实播放、暂停、跳转；Windows 真实 HTTPS 解码、跳转与关闭 |
| 上游插入菜单可选文件，存在上传回调与远程路径 | 当前范围仅识别外链源码；插入入口和受管视频保持原流程；远程封面、重定向和播放列表不接入 | 已批准范围，不记作完全对齐 |

## 限制与安全

- 只识别解析器报告的顶层独立段落；代码、原始 HTML、列表/引用内、混合段落无播放器。直链须公网域名、默认 HTTPS 端口、`.mp4` 路径，不接受 URL 凭据、私网、重定向、HLS、登录态或大文件。查询字符串作为该地址的一部分供用户审阅并交给该来源；不发送笔记内容、Cookie 或 Referer。加载失败或超时可重新确认；最多一个外链播放器／传输，单笔请求最多 18 秒、8 MiB。
- 和地图复用原生 DNS 地址过滤、固定连接地址、禁代理及禁重定向的传输边界，不共用媒体/地图业务验证或许可。MP4 须 HTTP 200、`video/mp4`，声明与累计字节均有预算，复用 MP4 文件头验证，WebView 决定编解码器支持。不会把远程 URL 交给 `<video>` 或 `<img>`，不放开 CSP。
- 宿主在确认、加载结果归来时重验活动会话、预览版本和原文；切文档、切模式、预览过期、隐藏或关闭时取消／释放。源 Markdown 未变，静态格式只见文本／普通链接，不嵌入媒体或发网络请求。
- MCP 仅登记本机例外 `note.external_video.load` / `stop`，不接受模型代确认、不开放通用网络或播放控制，不改冻结 v1。替代：授权读取源文引用，用户在预览确认。负责人：Markdown/MCP 维护者；批准独立权限、可审阅动作和取消验收后再复查。

## 复现与证据

```powershell
$env:MOSAICMIND_CHROMIUM = 'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'
node scripts/check-markdown-external-video.mjs
node scripts/check-markdown-media.mjs
npm test -- src/services/markdownExternalVideo.test.ts src/services/markdownMedia.test.ts
cargo test --manifest-path src-tauri/Cargo.toml --lib resource_files
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/run-checks.ps1
```

- 生产构建 Edge 6 组、控制台错误 0，`docs/audit/markdown-external-video-1795704478351/`：确认与键盘取消、阻断脚本点击、无预读/远程封面、仅发当前已确认 URL、实际播放/跳转、失败重试、关闭回收、延迟结果和模式切换、500px 高对比／减少动效。既有受管媒体和封面回归 12 项、控制台错误 0：`docs/audit/markdown-inline-media-1795704578953/`。
- Rust 资源专项 16 项通过（媒体/地图、禁止裸 IP/私网样本、分段字节累积上限）；`docs/audit/external-video-native-tests.log`。浏览器的跳转失败是模拟 IPC，未做公网恶意跳转、伪 MIME 或无长度超限的真实对端试验；原型的声明超限不代替原生验证。
- 隔离 Windows 11、独立 `com.mosaicmind.remotevideo20261126224231`、单笔合成文档与空库，Release 无打包：分栏及阅读各 3 项，原生拒绝回环 URL，用户确认后以 MDN 公开示例实取 1.1 MB MP4、WebView2 解码并跳转、关闭；源码／会话／版本和 SQLite 行未变。首次阅读重试前，旧脚本的 12 秒等待先于产品 18 秒期限结束；播放器随后加载，归位后用覆盖整个期限的脚本复验通过。截图、状态和身份在 `docs/audit/r04-native-20261126-224231/guest-evidence/`，该候选较最终前端差一处等价的正则转义清理，该清理后已复跑生产浏览器。未验实体读屏、第三方直播、发布安装或重启恢复。
- 原生复现：运行 `scripts/build-r04-native.ps1 -ExternalVideo`。按[隔离候选复现](markdown-formula-copy.md#复现来宾限定)核对候选清单中的 appId、EXE SHA-256、全新 WebView2 profile、进程启动时间及空库，使用 `check-r04-native.mjs`、`check-external-video-native.mjs` 和 `cherry-formula-fixture.mjs`。传入候选 appId 作为最后一个参数，执行 `seed`、`split-remote`、`preview-remote`；该专项只连接 MDN 公开示例，不发送真实文档或使用剪贴板。

- 默认工程检查 9 项通过（Vitest 200 文件、1,628 项；仓储集成 139 项）：`docs/audit/checks-20261126-225152-d389173d/`。并行验收时组织界面 T6 曾超 5 秒，独立完整复跑通过，未修改其测试超时。格式渲染回归通过：`docs/audit/markdown-format-render-1795704942011/`；首次开发服务动态依赖未就绪，重跑通过。
