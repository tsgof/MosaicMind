VIDEO_COVER_GROUP = ('note.video_cover', 'src/editor/PreviewVideoCoverAction.tsx;src/application/markdownVideoCoverTool.ts',
                     'Markdown 受管视频封面', '活动会话／固定原文／同文档受管图片', 2, 'query:查询封面和图片候选,change:设置更换或移除封面')
VIDEO_COVER_WIRED = {'note.video_cover.query': 'markdown_video_covers_v1', 'note.video_cover.change': 'markdown_video_cover_set_v1'}


def video_cover_evidence(row, prefix, key):
    if prefix != 'note.video_cover':
        return
    schema = 'src/application/markdownVideoCoverTool.ts:' + ('videoCoverQuery' if key == 'query' else 'videoCoverSet')
    row.update(inputSchema=schema + '.input', outputSchema=schema + '.output',
               permission='查询需 draft_read；写入需 draft_read + edit，只用同文档受管图片，不外发或返回字节',
               concurrency_undo='固定原文和引用偏移，单次撤销；沿 notes_patch 原任务回执、取消和重试',
               tests='src/application/markdownVideoCover.test.ts；scripts/check-markdown-media.mjs；scripts/check-markdown-media-desktop.mjs',
               hostEvidence='docs/verification/markdown-inline-media.md#受管视频封面',
               gap='本轮未验实际模型会话；未开放既有播放器控制，仍用本地 UI。')


EXTERNAL_VIDEO_GROUP = ('note.external_video', 'src/editor/PreviewExternalVideo.tsx;src/services/externalVideo.ts',
    'Markdown 外链视频', '当前工作区会话／已审阅的单个 HTTPS MP4 地址', 2, 'load:确认并加载,stop:取消加载或关闭')


def external_video_evidence(row, prefix):
    if prefix != 'note.external_video':
        return
    row.update(command='无外部命令', status='system_limited',
        permission='仅活动本机窗口内明确确认当前地址；不授权任意 URL 下载',
        confirmation='联网前展示完整地址，须用户确认；可取消',
        async_cancel_retry='当前传输有取消 ID、超时和显式重试，不启动持久任务',
        concurrency_undo='固定活动会话与预览原文；只读并使用临时对象 URL',
        tests='src/services/markdownExternalVideo.test.ts；scripts/check-markdown-external-video.mjs；src-tauri/src/resource_external_video.rs',
        hostEvidence='docs/verification/markdown-external-video.md',
        gap='不允许模型代理联网确认。替代入口：有 read/draft_read 权限时查询原文引用，用户用分栏／阅读确认。负责人：Markdown/MCP 维护者；复查条件：批准可审阅专用动作、来源限定、取消和跨进程验证。')
