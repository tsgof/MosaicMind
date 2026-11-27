EXTERNAL_MD_GROUP = ('file.external_markdown', 'src-tauri/src/external_markdown.rs;src/workbench/ExternalMarkdownEditor.tsx;src/services/externalMarkdown.ts',
                     '外部 Markdown 原文件会话', '原生选择/确认；固定外部文件身份与指纹', 2,
                     'open:选取并预检,edit:编辑独立草稿,save:写回原文件,inspect:核对原保存,compare:对比磁盘版本,copy:另存副本,recover:恢复独立草稿,reveal:在资源管理器定位原文件')


def external_md_evidence(row, prefix):
    if prefix != 'file.external_markdown':
        return
    row.update(tests='scripts/check-external-md-desktop.mjs；src-tauri/src/external_markdown.rs',
               hostEvidence='见 docs/verification/external-markdown-save.md',
               confirmation='原生选择或 Windows 打开请求后由可信 UI 明确确认；不允许代理授权裸路径。',
               gap='未接入：无经授权的外部文件主体/Grant 与原任务确认协议。不使用笔记的 MCP 权限代替。替代：文件菜单打开外部 .md，并在原文件窗口编辑、保存、核对和恢复；负责人：文件互操作/MCP 维护者；独立文件作用域及持久待确认契约就绪后复查。')
    if row['capabilityId'] == 'file.external_markdown.reveal':
        row.update(
            entry=row['entry'] + ';src-tauri/src/external_markdown_reveal.rs;src/workbench/ExternalMarkdownLocation.tsx',
            tests='scripts/check-external-md-desktop.mjs；scripts/check-external-md-reveal.mjs',
            confirmation='仅已确认的活动外部文件会话；无裸路径、任意 shell 或剪贴板入口。',
            gap='未接入：缺外部文件独立 Grant 和本机系统动作授权。替代：可信外部编辑窗口底部文件名；负责人：文件互操作/MCP 维护者；独立文件 Grant 及宿主可见授权就绪后复查。',
        )
