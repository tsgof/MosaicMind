CHART_WIRED = {f'note.table_chart.{op}': tool for op, tool in {
    'preview': 'markdown_table_chart_preview_v1', 'insert': 'markdown_table_chart_insert_v1',
    'update': 'notes_patch', 'delete': 'notes_patch', 'status': 'operations_get',
    'cancel': 'operations_cancel', 'retry': 'operations_retry',
}.items()}
TABLE_OBJECT_WIRED = {**CHART_WIRED, 'note.table.sort': 'markdown_table_sort_v1', 'note.table.paste': 'markdown_table_paste_v1',
    **{f'note.table_move.{axis}': 'markdown_table_move_v1' for axis in ('row', 'column')}}


TASK_WIRED = {f'note.gfm_task.{op}': tool for op, tool in {
    'query': 'markdown_tasks_v1', 'set': 'markdown_task_set_v1',
    'create': 'notes_patch', 'delete': 'notes_patch', 'status': 'operations_get',
    'cancel': 'operations_cancel', 'retry': 'operations_retry',
}.items()}
def update_markdown_object_evidence(row, tool, cid):
    if tool in ['markdown_link_v1', 'markdown_links_v1']:
        symbol = 'markdownLinkQueryTool' if tool == 'markdown_links_v1' else 'markdownLinkTool'
        row.update(inputSchema=f'src/application/markdownLinkTool.ts:{symbol}.input', outputSchema=f'src/application/markdownLinkTool.ts:{symbol}.output',
            permission='固定活动草稿需 read + draft_read；修改另需 edit；不访问网络和剪贴板',
            concurrency_undo='固定原文/范围/sessionId/localVersion/revision；notes_patch 原 operationId 回执及一次撤销',
            tests='src/application/markdownLinkActions.test.ts；src/application/markdownLinkTool.test.ts；scripts/check-markdown-object-actions.mjs',
            hostEvidence='领域、进程内 JSON-RPC 及隔离浏览器合成会话；见 docs/verification/markdown-object-actions.md',
            gap='partial：仅单行 HTTP(S) 行内链接；创建沿 markdown_format_v1 / notes_patch；自动、引用及歧义写入保留源码。完整模型与人工验收待补。')
    if cid == 'note.table.paste':
        row.update(inputSchema='src/application/markdownTablePasteTool.ts:markdownTablePasteTool.input', outputSchema='src/application/markdownTablePasteTool.ts:markdownTablePasteTool.output',
            permission='read + draft_read 固定原文、edit 写入；MCP 不访问系统剪贴板，只收调用者提供的矩形数据',
            concurrency_undo='固定表格起点、锚点/会话/版本/revision；矩形整批校验；单补丁与一次撤销；原 operationId 回执',
            tests='src/application/markdownTablePasteTool.test.ts；scripts/check-markdown-table-paste.mjs；scripts/check-markdown-table-paste-desktop.mjs',
            hostEvidence='见 docs/verification/markdown-table-paste.md',
            gap='partial：顶层 GFM 现有范围内覆盖；不新增行列。不对外读系统剪贴板；替代入口：调用者传 cells。验收人：产品负责人；复查条件：可信系统剪贴板授权与人工验收。')
    if cid.startswith('note.table_move.'):
        row.update(inputSchema='src/application/markdownTableMoveTool.ts:markdownTableMoveTool.input', outputSchema='src/application/markdownTableMoveTool.ts:markdownTableMoveTool.output',
            permission='read + draft_read 核对固定活动原文；edit 写入，不外发',
            concurrency_undo='固定表格/原文/会话/版本/revision，一次事务/撤销，原 operationId 回执',
            tests='src/editor/markdownTableMove.test.ts；src/application/markdownTableMoveTool.test.ts；scripts/check-markdown-table-move.mjs',
            hostEvidence='见 docs/verification/markdown-table-move.md',
            gap='partial：顶层 GFM；不可无损移动列的保留源码入口；拖动为本地指针捷径，外部使用最终索引；真实模型/人工验收待补。')
    if cid == 'note.table.sort':
        row.update(inputSchema='src/application/markdownTableSortTool.ts:markdownTableSortTool.input', outputSchema='src/application/markdownTableSortTool.ts:markdownTableSortTool.output',
            permission='read + draft_read 核对固定活动原文；edit 写入；不开网络',
            concurrency_undo='固定起点/原文/sessionId/localVersion/revision，单补丁/一次撤销，原 operationId 回执',
            tests='src/application/markdownTableSortTool.test.ts；scripts/check-markdown-table-sort.mjs；scripts/check-markdown-table-sort-desktop.mjs',
            hostEvidence='见 docs/verification/markdown-table-sort.md',
            gap='partial：顶层 GFM；表格查询与任务控制沿已有工具。真实模型及人工验收待补。')
    if cid.startswith('note.gfm_task.'):
        symbol = {'markdown_tasks_v1': 'markdownTasksTool', 'markdown_task_set_v1': 'markdownTaskSetTool'}.get(tool)
        if symbol:
            row.update(inputSchema=f'src/application/markdownTaskTool.ts:{symbol}.input', outputSchema=f'src/application/markdownTaskTool.ts:{symbol}.output')
        row.update(permission='固定活动草稿查询需 read + draft_read；切换另需 edit；增删沿 notes_patch',
            concurrency_undo='固定原文/范围/sessionId/localVersion/revision；原 operationId 回执；单字符原文补丁与一次撤销',
            tests='src/application/markdownTaskTool.test.ts；scripts/check-markdown-tasks.mjs；scripts/check-markdown-tasks-desktop.mjs',
            hostEvidence='见 docs/verification/markdown-preview-tasks.md',
            gap='partial：GFM 标记定位；UI 仅分栏可改，阅读只读；系统人工与真实模型跨进程验收待补。')
    if cid.startswith('note.table_chart.'):
        symbol = {'markdown_table_chart_preview_v1': 'markdownTableChartPreviewTool',
                  'markdown_table_chart_insert_v1': 'markdownTableChartInsertTool'}.get(tool)
        if symbol:
            row.update(inputSchema=f'src/application/markdownTableChartTool.ts:{symbol}.input',
                       outputSchema=f'src/application/markdownTableChartTool.ts:{symbol}.output')
        row.update(permission='预览需 read + draft_read；插入另需 edit；不外发',
            concurrency_undo='活动原文/会话/localVersion/revision，原 operationId 回执，一次局部插入/撤销；改删走 notes_patch',
            tests='src/application/markdownTableChart.test.ts；src/application/markdownTableChartTool.test.ts；scripts/check-markdown-table-chart.mjs',
            hostEvidence='领域、进程内 JSON-RPC 和隔离 Edge 合成会话；见 docs/verification/markdown-table-chart.md',
            gap='partial：单数值列/24 数据行；独立源码快照，无实时同步；跨进程模型和人工验收待补。')
    local = {
        'note.link_object.copy': ('系统剪贴板写入仅由用户触发', 'UI 复制链接或授权 markdown_links_v1 返回地址', '独立剪贴板写授权和可信确认验收'),
        'note.link_object.open': ('用户明确触发才交给系统浏览器；工具不访问外链', 'UI 激活链接或授权 markdown_links_v1 返回地址', '独立外链操作授权及可信确认验收'),
        'note.heading_number_ui.set': ('跨文档的本机显示偏好，不随文档读写授权开放', '编辑外观 → 预览标题编号；授权 markdown_toc_query_v1 查询固定标题层级', '单独定义本机视图偏好授权并完成宿主和人工验收'),
        'note.selection_ui.show': ('选区浮条与键盘焦点属于用户当前窗口，不外部控制', '鼠标选中或 Alt+F10；格式写入用授权 markdown_format_v1 和显式 UTF-16 选区', '独立版本视图/焦点控制授权、IME 与窗口隔离验收'),
        'note.image_viewer_ui.open_zoom': ('图片原字节与窗口缩放不随文档授权暴露给外部主体', '分栏或阅读点击图片；授权 markdown_images_v1 查询图片元数据', '独立定义资源字节授权或窗口查询/控制契约并完成隔离与人工验收'),
        'note.mermaid_ui.zoom': ('弹窗缩放和滚动只改变本地窗口状态，不对外开放', 'UI 放大图表；授权 notes_read 读取原文', '版本化视图控制授权与隔离验收'),
        'note.mermaid_ui.locate_source': ('切换模式与移动键盘焦点须由当前窗口用户操作', 'UI 返回 Mermaid 源码；授权 notes_read 读取原文', '版本化视图控制、焦点与 IME 验收'),
        'note.reading_ui.copy_code': ('系统剪贴板写入仅由用户触发', '代码块复制按钮或授权 notes_read 读取原文', '独立剪贴板写授权和可信确认验收'),
        'note.reading_ui.find': ('本地只读窗口高亮和焦点状态，不对外开放', '阅读查找或授权 notes_read 查询固定正文', '版本化视图查询/控制授权验收'),
        'note.reading_ui.split_ratio': ('本地窗口展示状态，不对外开放', '分栏中线键盘/拖动或 Markdown 外观设置', '版本化视图查询/控制授权验收'),
    }.get(cid)
    if local:
        reason, fallback, revisit = local
        row.update(command='无外部命令', status='system_limited', confirmation='可信用户主动操作',
            gap=f'{reason}；替代入口：{fallback}；验收人：产品负责人；复查条件：{revisit}。')
    if cid == 'note.heading_number_ui.set':
        row.update(tests='scripts/check-markdown-heading-numbers.mjs；scripts/check-markdown-heading-numbers-desktop.mjs',
            hostEvidence='见 docs/verification/markdown-preview-heading-numbers.md；不算 MCP 工具覆盖')
    if cid == 'note.selection_ui.show':
        row.update(tests='scripts/check-markdown-selection-toolbar.mjs；scripts/check-markdown-selection-desktop.mjs',
            hostEvidence='见 docs/verification/markdown-selection-toolbar.md；不算 MCP 工具覆盖')
    if cid == 'note.image_viewer_ui.open_zoom':
        row.update(permission='原生核实当前文档资源绑定；不开放外部能力',
            concurrency_undo='只读查看；关闭或快照失效不采纳迟到结果，无正文撤销',
            async_cancel_retry='可关闭本地查看；原生核验完成后不重开，不提供外部任务',
            tests='scripts/check-managed-image-viewer.mjs；scripts/check-markdown-images-desktop.mjs',
            hostEvidence='见 docs/verification/markdown-image-viewer.md；不算 MCP 工具覆盖')
    if cid.startswith('note.mermaid_ui.'):
        row.update(tests='scripts/check-cherry-workbench.mjs --mermaid-only；scripts/check-markdown-table-chart-desktop.mjs',
            hostEvidence='见 docs/verification/markdown-mermaid-viewer.md；不算 MCP 工具覆盖')
