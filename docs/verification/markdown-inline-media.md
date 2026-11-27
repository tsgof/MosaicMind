# Markdown 正文内嵌音视频

- 在 Markdown 中选择「插入 → 图片或附件…」，或把文件拖入源码区。「确认准备资源」后选择「插入就绪项到当前光标」。正文关联由原有受管资源流程和正文事务保存，不写绝对路径，不依赖原文件继续存在。
- 在分栏或阅读预览点「加载音频／视频」，然后使用播放器的播放、暂停、音量和进度条；视频可全屏。加载只读取与当前文档绑定的本机副本，不自动播放、不请求远程链接。关闭播放器、离开预览或隐藏所属折叠内容时释放资源，打开时不自动恢复播放。
- 支持 MP3、WAV 和 MP4（编解码器须由系统 WebView 支持；MP4 用 H.264 更适合测试）。每文件 ≤ 8 MiB、导入每批最多 16 项／32 MiB，同时最多加载两个播放器。损坏、无法解码或资源缺失时提示原因并保留另存副本入口。普通附件仍只提供另存；原始 HTML、普通 HTTP(S) 链接、`file:` 和相对路径不嵌入播放器。独立 Cherry 视频语法的确认后播放另见[外链 MP4](markdown-external-video.md)。
- Markdown 源码用标准链接保留逻辑引用和标题标记，例如 `[采访.wav](mosaicmind-resource:… "mosaicmind:media:audio/wav")`。单文件 Markdown 保留原引用；带资源的 Markdown 导出仍按正文目标改写路径并携带附件。HTML/PDF 等静态渲染退化为带名称的附件说明，不嵌入文件字节或本机 URL。
- 本轮复用受管资源鉴权、文件头与摘要校验、现有资源提交协议和系统原生播放控件，不引入播放依赖。正文媒体读取单独走二进制 IPC，不扩大图片预读接口。使用位置、播放状态和进度均是本地临时 UI。未开放原生文件读取或播放控制给 MCP；现有授权 Markdown 查询可以获取正文引用，不能代替用户加载本机媒体。由 Markdown/MCP 维护者在设计受控播放动作时复查。

## 复现

使用隔离合成夹具；`ffmpeg` 可在 PATH 中，也可通过 `MOSAICMIND_FFMPEG` 指定。Windows WebView2 验收由脚本创建独立 appId 和数据目录。

```powershell
$env:MOSAICMIND_CHROMIUM = 'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'
node scripts/check-markdown-media.mjs
& scripts/run-markdown-chart-desktop.ps1 -Scenario inline-media -CdpPort 19937
cargo test --manifest-path src-tauri/Cargo.toml resource_files --lib
npm test
npm run lint
npm run typecheck
npm run test:markdown-format-render
```

## 验证结果

- 全量前端测试 1,516 项、Rust 资源专项 11 项通过；类型、Lint、生产 Release 构建、格式渲染和能力清单校验通过。
- Edge 浏览器 5 项通过：不预读；音/视频真实解码与 seek；授权失败；退出模式后回收对象 URL；500px 阅读页不溢出。证据 `docs/audit/markdown-inline-media-1795412624695/`。
- 独立 Release WebView2 首轮 9 项、正常重启 8 项通过，控制台错误 0。两次正常关闭均验证独立 PID/EXE/appId/SQLite 与持久正文。实际验证 WAV、H.264 MP4 导入、读取、播放、暂停、进度定位及跨文档/MIME/图片接口负例。证据 `docs/audit/cherry-inline-media-desktop-20261123134146/`。
- MP3 有原生文件头测试，未在桌面逐个试听不同 MP3/MP4 编码变体；未做屏幕阅读器人工验收。

## 受管视频封面

- 在文档中先通过受管资源入口插入视频和图片。在分栏预览的视频处用「设置视频封面」选择该文档正文中的 PNG／JPEG；可更换、取消或移除。阅读模式只查看。大于 262,144 UTF-16 单元、非独立内联视频链接或未完成预览分析时，不提供编辑按钮；不改共享定义。变更只替换此视频链接标题字段的精确范围（一次撤销），不改视频／图片文件、其它引用或本来的文本格式。
- 分栏及阅读预览中，封面随可见内容读取；没有点击「加载视频」就不创建播放器、不读取视频。复用受管图片 `blob:` 对象 URL 和配额，离开可见区域时释放封面引用；播放器开启后沿用同一封面。封面缺失、跨文档、类型不符或解码失败时，保留原引用并显示降级提示，视频仍可显式加载。原生图片入口先核文档关联及资源类型，再打开文件；文件仍须通过原有文件头和摘要核验。
- 示例标记：`[片段](mosaicmind-resource:… "mosaicmind:media:video/mp4 poster=mosaicmind-resource:…")`。单文件 Markdown 原样保留；精确引用扫描把封面记为独立资源，即使原来的单独图片引用已移除，文档备份、恢复或打包引用扫描仍能识别。静态 HTML 等不嵌入视频封面或媒体数据。外链封面不嵌入；后续独立的 [外链 MP4](markdown-external-video.md) 只在确认后加载，受管封面不受影响。
- AI/MCP 独立工具 `markdown_video_covers_v1`（`draft_read`）和 `markdown_video_cover_set_v1`（`draft_read` + `edit`）复用同一局部计划；查询不返回图片字节，设置只接受固定活动会话和正文候选，并核实本地图片后沿 `notes_patch` 提交。拒绝越权、陈旧快照，不自动换文档或确认；可用原 operationId 查询、取消或重试。不开放播放器控制或任意文件路径，使用现有本地控件；由 Markdown/MCP 维护者在单独立项播放控制时复查。

### 11 月 26 日封面验收

使用上文复现命令及 `npm test -- src/application/markdownVideoCover.test.ts`。需 `ffmpeg`，桌面 SDK 依赖位于 `tooling/mcp/`。[Cherry 原版对照](../research/CHERRY_VIDEO_POSTER_BASELINE.md)只用于差异证据。

- 工程检查 9 项通过：前端 1,595 项、SQLite 集成 139 项通过；Rust `resource_files` 12 项通过（含打开文件之前拒绝附件和跨文档绑定）。格式渲染回归通过；首次 Vite 依赖优化重载失败，原样重跑通过。日志：`docs/audit/checks-20261126-191807-3b66c56c/`、`docs/audit/cherry-gap-2026-11-26/video-cover-*.log`。
- 隔离 Edge 12 项通过，控制台错误 0：设置／更换／单次撤销／移除、无视频预读、无外链请求、缺失封面不影响播放、撤去独立图片引用后仍显示封面、离开模式释放最后一个封面租约、500px 阅读、强制色与减少动效下键盘取消／焦点归还。截图及结果：`docs/audit/markdown-inline-media-1795692442235/`。
- 隔离 Release WebView2 首轮 19 项、正常重启 11 项通过，控制台错误 0。实测原生 PNG 导入、预览先出封面、显式读取 MP4、保存重启，以及真实 stdio/SDK 工具发现、越权拒绝、同文档选择、原回执与陈旧冲突。证据：`docs/audit/cherry-inline-media-desktop-20261126192558/`。
- 未跑真实模型会话、真人读屏或不同硬件解码组合；不视为正式发布验收。

### 封面单独引用的备份、恢复与打包

```powershell
& scripts/run-markdown-chart-desktop.ps1 -Scenario video-cover-portability -CdpPort 19939
npm test -- src/application/markdownVideoCover.test.ts src/services/documentExport.test.ts src/services/documentBackup.test.ts
```

- 专项前端测试 43 项通过。隔离 Release 首轮 26 项、用同一 EXE 及合成库正常重启后 12 项通过，控制台错误 0。证据：`docs/audit/cherry-video-cover-portability-desktop-20261126195806/`（首轮 `video-cover-portability.log`、重启通过记录 `restart-sdk.log`）。
- 删除正文里独立的图片引用后保存，只保留视频封面引用。「文档及资源」的暂存不提前发布；确认后输出 `document.md`、PNG 和媒体文件。正文中的两个地址改为包内相对路径，回读的 PNG、MP4 SHA-256 与导入夹具一致，问题清单为空。
- 「本地备份与恢复」生成 v5 包；核对封面 URI 的 UTF-16 源偏移和资源摘要。预检阶段不创建副本；显式确认后生成独立副本，媒体及封面 ID 均重新映射，原笔记正文不变。正常重启后经已授权的 `notes_open` 打开指定副本，用真实阅读预览验证先显示本地封面、不挂载播放器，点「加载视频」后实际播放。
- 本轮只改验收脚本与文档。隔离环境中文档列表冷启动点击未稳定打开指定副本，未计为通过；重启验证改用已授权的 SDK 导航再检查实际界面。系统文件选择器由现成的隔离夹具提供路径；未做人手选路径或跨设备恢复。
