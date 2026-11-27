# Cherry 视频封面与外链播放：原版基线

2026-11-26 · **上游已实测；受管封面按批准的宿主差异接入，外链未接入。**

## 锁定与复现范围

- Cherry Markdown 浏览器基础库 `0.11.13`，提交 `3a5868d51ce28634cafbf4259e4ff6e3eb36fb57`，npm 发行物声明 Apache-2.0。脚本校验 tarball SHA-512。未移入上游代码或新增依赖；播放器是浏览器原生 `<video controls>`。
- 默认插入菜单与单文件回调；`zh_CN`，分栏／浅色 1200px、纯预览／深色 500px。不代表桌面端、独立 Milkdown、批量上传或定制上传回调均已实测。
- 上游 `toolbars/hooks/Video.js` 调用 `utils/file.js` 的文件选择器，封面来自上传回调的 `params.poster`；`Cherry.config.js` 的默认回调返回演示路径。`core/hooks/Image.js` 解析 `!video[标题](地址){poster=封面地址}` 并输出原生播放器。没有独立的封面选择器；手填外链在源码中完成。
- 用合成 H.264 MP4 和 SVG 封面。浏览器拦截 `.invalid` 的请求并返回夹具，不向公网发送数据。默认回调的两条演示路径也由测试提供图像响应，未把演示视频地址替换成有效 MP4。

## 立项时的同夹具对照

| 上游动作／预期 | MosaicMind 当前入口／结果 | 证据与状态 |
|---|---|---|
| 分栏「插入 → 视频」打开系统文件选择器，`video/*`、默认单选。选文件后写入视频语法，演示回调附封面与 `#B #S #R`；演示视频路径是图像，无法解码。 | 「插入 → 图片或附件…」进入受管资源确认；提交自身资源引用，不生成上游语法或封面。 | 上游 `03–04`、`observations.json`（解码错误码 4）；宿主未对齐，未改动导入。 |
| 写入外链语法后在分栏和纯预览显示封面、原生控制栏。播放前已请求封面和视频，`preload=metadata`，但未自动播放；播放、暂停可用且不修改 Markdown。 | 同一行没有生成播放器或封面、两个 URL 均无请求；现有受管 MP4 仍需显式「加载视频」，可播放和定位，退出预览释放对象 URL。 | 上游 `01–02`、请求记录；本地 `01`、`03–06`。外链自动请求未对齐，离线约束保留。 |

## 已批准的宿主差异

- 复用浏览器原生播放器与现有受管资源工作流。Cherry 默认回调返回远程或相对 URL；MosaicMind 不接入这个上传回调。从同文档正文中已授权的受管图片选择、更换或移除封面，默认不加，不修改视频文件。
- **打开预览即可显示本地封面，视频仍需显式加载。** Cherry 会预请求视频和封面；MosaicMind 只读进入可见区域的本地封面，不预读视频，不联网。失败不阻止加载视频。
- 宿主操作入口、一次撤销、只读／固定快照、错误、资源打包，以及 MCP 查询／设置的实现与验收见[受管视频封面](../verification/markdown-inline-media.md#受管视频封面)。不据此宣称原版外链播放已对齐。

## 运行与证据

```powershell
# 若固定 tarball 不存在：在 docs/audit/cherry-gap-2026-11-26/ 内执行 npm pack cherry-markdown@0.11.13
node scripts/check-cherry-video-poster-upstream.mjs docs/audit/cherry-gap-2026-11-26/cherry-markdown-0.11.13.tgz
$env:MOSAICMIND_CHROMIUM = 'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'
node scripts/check-markdown-media.mjs
npm test -- src/services/markdownMedia.test.ts
```

- 上游 3 组观测、控制台错误 0：`docs/audit/cherry-video-poster-upstream-1795690553587/`。
- 本地浏览器 6 项、控制台错误 0：`docs/audit/markdown-inline-media-1795690559896/`。完整命令日志在 `docs/audit/cherry-gap-2026-11-26/video-*.log`。
- 这些是立项时的原版和宿主旧行为证据；当前产品实现和验收以受管视频封面专项为准。
