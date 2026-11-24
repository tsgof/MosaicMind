# Markdown 正文内嵌音视频

- 在 Markdown 中选择「插入 → 图片或附件…」，或把文件拖入源码区。「确认准备资源」后选择「插入就绪项到当前光标」。正文关联由原有受管资源流程和正文事务保存，不写绝对路径，不依赖原文件继续存在。
- 在分栏或阅读预览点「加载音频／视频」，然后使用播放器的播放、暂停、音量和进度条；视频可全屏。加载只读取与当前文档绑定的本机副本，不自动播放、不请求远程链接。关闭播放器、离开预览或隐藏所属折叠内容时释放资源，打开时不自动恢复播放。
- 支持 MP3、WAV 和 MP4（编解码器须由系统 WebView 支持；MP4 用 H.264 更适合测试）。每文件 ≤ 8 MiB、导入每批最多 16 项／32 MiB，同时最多加载两个播放器。损坏、无法解码或资源缺失时提示原因并保留另存副本入口。普通附件仍只提供另存；原始 HTML、HTTP(S)、`file:` 和相对路径不嵌入播放器。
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
