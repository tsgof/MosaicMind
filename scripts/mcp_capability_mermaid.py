MERMAID_UI_GROUP = (
    'note.mermaid_ui', 'src/editor/MermaidViewer.tsx;src/editor/mermaidSourceNavigation.ts',
    'Mermaid 本地查看', '当前窗口/活动 Markdown 预览快照', 2,
    'zoom:放大及滚动图表,locate_source:返回围栏源码,tabs:切换当前图表预览和源码,copy_source:复制当前图表源码,layout:显式应用围栏布局',
)


def update_mermaid_evidence(row, cid):
    action = cid.rsplit('.', 1)[-1]
    if action == 'layout':
        row.update(entry='src/application/markdownMermaidLayout.ts;src/editor/MermaidLayoutControl.tsx;src/editor/cherry/useMarkdownObjectActions.ts',
                   permission='本机可写分栏；外部通过既有通用补丁授权',
                   confirmation='用户明确应用；固定会话、版本及源围栏位置',
                   concurrency_undo='仅围栏信息行局部写入、一次撤销，不改变 Mermaid 正文',
                   tests='src/application/markdownMermaidLayout.test.ts；scripts/check-markdown-mermaid-layout.mjs',
                   hostEvidence='见 docs/verification/markdown-mermaid-layout.md；无专用 MCP 工具',
                   gap='未接入专用工具。替代入口：本机图表布局面板；外部只可沿已授权 notes_patch。验收人：产品负责人。复查条件：固定围栏、确认和回执的独立版本契约。')
        return
    reason, fallback, revisit = {
        'zoom': ('弹窗缩放和滚动只改变本地窗口状态，不对外开放', 'UI 放大图表；授权 notes_read 读取原文', '版本化视图控制授权与隔离验收'),
        'locate_source': ('切换模式与移动键盘焦点须由当前窗口用户操作', 'UI 返回 Mermaid 源码；授权 notes_read 读取原文', '版本化视图控制、焦点与 IME 验收'),
        'tabs': ('页签与焦点是本地视图，不改正文或存储', '当前图表的预览／源码；授权 notes_read 读取固定原文', '独立版本窗口范围授权与人工焦点验收'),
        'copy_source': ('剪贴板仅接受当前固定预览的可信用户点击或键盘操作，不暴露读写 API', '图表源码页签内复制；授权 notes_read 读取固定原文', '独立剪贴板授权、内容范围和可信确认验收'),
    }[action]
    row.update(command='无外部命令', status='system_limited', confirmation='可信用户主动操作',
               gap=f'{reason}；替代入口：{fallback}；验收人：产品负责人；复查条件：{revisit}。')
    if action in ('zoom', 'locate_source'):
        row.update(tests='scripts/check-cherry-workbench.mjs --mermaid-only；scripts/check-markdown-table-chart-desktop.mjs',
                   hostEvidence='见 docs/verification/markdown-mermaid-viewer.md；不算 MCP 工具覆盖')
    else:
        row.update(entry='src/editor/MermaidSourceTabs.tsx;src/editor/MermaidSourceCode.tsx;src/editor/mermaidSourceNavigation.ts',
                   concurrency_undo='仅视图与剪贴板；会话/版本不匹配时拒绝复制，不创建撤销或保存',
                   tests='src/editor/MermaidDiagram.test.tsx；scripts/check-markdown-mermaid-tabs.mjs；scripts/check-markdown-mermaid-tabs-desktop.mjs',
                   hostEvidence='见 docs/verification/markdown-mermaid-tabs.md；不算 MCP 工具覆盖')
