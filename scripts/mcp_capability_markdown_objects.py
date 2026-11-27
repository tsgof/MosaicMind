from mcp_capability_mermaid import update_mermaid_evidence

CHART_WIRED = {f'note.table_chart.{op}': tool for op, tool in {
    'preview': 'markdown_table_chart_preview_v1', 'insert': 'markdown_table_chart_insert_v1',
    'update': 'notes_patch', 'delete': 'notes_patch', 'status': 'operations_get',
    'cancel': 'operations_cancel', 'retry': 'operations_retry',
}.items()}
TABLE_OBJECT_WIRED = {**CHART_WIRED, 'note.table_size.insert': 'markdown_table_size_insert_v1', 'note.source_search.query': 'markdown_search_v1', 'note.source_search.replace': 'notes_patch', 'note.table.sort': 'markdown_table_sort_v1', 'note.table.paste': 'markdown_table_paste_v1',
    **{f'note.table_move.{axis}': 'markdown_table_move_v1' for axis in ('row', 'column')}}


TASK_WIRED = {f'note.gfm_task.{op}': tool for op, tool in {
    'query': 'markdown_tasks_v1', 'set': 'markdown_task_set_v1',
    'create': 'notes_patch', 'delete': 'notes_patch', 'status': 'operations_get',
    'cancel': 'operations_cancel', 'retry': 'operations_retry',
}.items()}
def update_markdown_object_evidence(row, tool, cid):
    if cid in ('note.table.set_cell', 'note.table_cell_ui.stage'):
        row['tests'] += '；scripts/check-markdown-table-cell.mjs'
        row['hostEvidence'] += '；原位单格与既有 set_cell 的 UI 同步见 docs/verification/markdown-table-cell-inline.md'
        if cid == 'note.table_cell_ui.stage':
            row['tests'] += '；scripts/check-table-cell-navigation.mjs'
            row['gap'] = '暂存、连续切格、显式应用并移动与焦点归本地窗口；不读取未应用文字，不操作浮层。替代：用 markdown_tables_v1、notes_read 定位，再用 markdown_table_v1 set_cell；验收人：用户；复查条件：独立的窗口授权和真实 IME 验收。'
    if cid.startswith('note.table_size.'):
        row.update(tests='src/application/markdownTableSizeTool.test.ts；scripts/check-markdown-table-size.mjs', hostEvidence='见 docs/verification/markdown-table-size.md')
        if cid.endswith('.insert'):
            row.update(inputSchema='src/application/markdownTableSizeTool.ts:markdownTableSizeTool.input', outputSchema='src/application/markdownTableSizeTool.ts:markdownTableSizeTool.output',
                permission='draft_read + edit，固定活动草稿，不读 UI 网格', concurrency_undo='固定原文及选区、单次撤销；原 operationId 回执',
                gap='partial：显式尺寸；查询、编辑与删除沿 markdown_tables_v1 / markdown_table_v1，任务沿 operations_get/cancel/retry。')
        else:
            row['gap'] = '鼠标、焦点和网格高亮是窗口交互。替代：markdown_table_size_insert_v1 显式指定尺寸；验收人：用户；复查条件：独立版本窗口授权与键盘验收。'
    if cid.startswith('note.source_search.'):
        row.update(tests='src/application/markdownSearchTool.test.ts；scripts/check-markdown-source-search.mjs',
            hostEvidence='见 docs/verification/markdown-source-search.md；桌面宿主与真实模型单独验收')
        if cid.endswith('.query'):
            row.update(inputSchema='src/application/markdownSearchTool.ts:markdownSearchTool.input', outputSchema='src/application/markdownSearchTool.ts:markdownSearchTool.output',
                permission='draft_read；沿 notes_read 核验主体和固定活动草稿，取消或复验失败不泄漏匹配',
                concurrency_undo='sessionId/localVersion/revision 绑定；只读无撤销；分页返回原始 UTF-16 坐标',
                gap='partial：支持字面、全字、隔离正则；仅固定活动草稿，不读取面板；实际客户端/模型单验。')
        elif cid.endswith('.replace'):
            row['gap'] = 'partial：查询固定范围后经授权 notes_patch 提交显式原文补丁；不是远程点击替换。沿原回执、状态、取消和重试。'
        else:
            row['gap'] = '选区与输入法属于本地窗口；兼容输入无多选，AI 不移动正文光标。替代：markdown_search_v1 查询和 notes_patch；验收人：用户；复查条件：独立版本窗口控制授权和真实 IME 多选验收。'
    if cid.startswith('note.paste.'):
        row.update(tests='src/editor/richPaste.test.ts；src/editor/cherry/richPaste.test.tsx；scripts/check-rich-paste.mjs；scripts/check-rich-paste-switch.mjs',
            hostEvidence='见 docs/verification/markdown-rich-paste.md；隔离浏览器合成剪贴板不是实际 Word/系统剪贴板或跨进程模型验收',
            gap='partial：HTML转换与当前快照事务；读取沿notes_read、修改/删除沿notes_patch及UI撤销。图片占位、复杂表格降级；RTF-only不解析，实际Word/IME/桌面待验。')
        if cid == 'note.paste.clipboard':
            row['hostEvidence'] += '；W01 对照及验收见 docs/verification/markdown-paste-format-switch.md'
            row['gap'] = '系统剪贴板和 W01 临时格式选择只限受信任的编辑器事件；AI 不读剪贴板，不查询或操作气泡。替代：明确提供 HTML 给 markdown_rich_paste_v1 或以固定原文补丁提供显式纯文本；用户可在正文 Ctrl+V 后切换。验收人：用户；复查条件：独立系统剪贴板读取授权、范围与确认契约验收。'
        if tool == 'markdown_rich_paste_v1':
            row.update(inputSchema='src/application/markdownRichPasteTool.ts:markdownRichPasteTool.input', outputSchema='src/application/markdownRichPasteTool.ts:markdownRichPasteTool.output',
                permission='edit；沿notes_patch当前主体/活动对象/会话/version/revision；不读系统剪贴板、不外发', concurrency_undo='固定source/from/to；原notes_patch操作回执与一次撤销')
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
    if cid == 'note.table_chart.refresh':
        row.update(entry='src/application/markdownTableChartRefresh.ts;src/editor/cherry/MarkdownTableChart.tsx;src/editor/cherry/MarkdownTableEditor.tsx',
            permission='本机可写文档；外部通用补丁仍需原动作授权', confirmation='明确选择相邻围栏、审阅新旧渲染后确认',
            concurrency_undo='固定活动原文、会话和 localVersion；仅替换围栏正文，一次撤销',
            tests='src/application/markdownTableChartRefresh.test.ts；scripts/check-markdown-table-chart-refresh.mjs',
            hostEvidence='见 docs/verification/markdown-table-chart-refresh.md；无专用 MCP 工具',
            gap='未接入专用工具。替代入口：本机可视表格面板；外部可由现有授权 notes_patch 显式修改已定位原文。验收人：产品负责人。复查条件：独立版本固定图表目标、预览与回执契约。')
    elif cid.startswith('note.table_chart.'):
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
        'note.markdown_open_ui.preflight': ('系统打开请求和磁盘读取须由本机用户认可；外部主体不能提交路径或认领待处理请求', 'Windows 打开方式 → 读取并预检 → 确认导入为工作区副本；普通导入可走原生选择器', '具备可信用户授权的文件令牌与可审阅预检时再验收独立版本工具'),
        'note.image_crop_ui.crop': ('桌面原图读取授权与像素生成、确认不可由外部主体委托；不提供路径或裸资源 ID', '图片调整 → 裁剪图片 → 准备裁剪副本 → 确认替换此处引用', '具备按主体/项目/文档绑定的原图读取、生成资源授权及可信确认后验收独立版本工具'),
        'note.image_replace_ui.replace': ('缺按外部主体签发并核验的项目及文档资源授权；查询返回的 ID 并非授权，AI 不可传路径或伪造回执', '图片调整 → 替换图片 → 原生选图、准备并确认替换', '具备主体、项目和文档绑定的资源授权与回执后，用独立版本工具验证越权、幂等和一致性'),
        'note.heading_number_ui.set': ('跨文档的本机显示偏好，不随文档读写授权开放', '编辑外观 → 预览标题编号；授权 markdown_toc_query_v1 查询固定标题层级', '单独定义本机视图偏好授权并完成宿主和人工验收'),
        'note.selection_ui.show': ('选区浮条与键盘焦点属于用户当前窗口，不外部控制', '鼠标选中或 Alt+F10；格式写入用授权 markdown_format_v1 和显式 UTF-16 选区', '独立版本视图/焦点控制授权、IME 与窗口隔离验收'),
        'note.image_viewer_ui.open_zoom': ('图片原字节与窗口缩放不随文档授权暴露给外部主体', '分栏或阅读点击图片；授权 markdown_images_v1 查询图片元数据', '独立定义资源字节授权或窗口查询/控制契约并完成隔离与人工验收'),
        'note.reading_ui.copy_rich_document': ('系统剪贴板写入只能由本机用户显式触发，不对外暴露', '工具栏整篇富文本复制；获授权的 notes_read 或现有文档快照导出', '有独立的剪贴板权限与可信本机确认契约后复查'),
        'note.reading_ui.footnote_card': ('只读的本机悬停与焦点状态，不开放窗口操纵或资源隐式外发', '分栏／阅读脚注引用或授权 notes_read 读取完整 Markdown', '独立定义窗口控制与资源权限，并完成明确用户确认和人工焦点验收后复查'),
        'note.reading_ui.fold_code': ('仅本机窗口的临时阅读状态，不修改正文，不暴露可远程操纵的窗口和焦点', '分栏／阅读的折叠按钮；授权 notes_read 读取完整正文', '有独立版本窗口控制契约，且完成窗口范围、权限及人工焦点验收后复查'),
        'note.reading_ui.copy_code': ('系统剪贴板写入仅由用户触发', '代码块复制按钮或授权 notes_read 读取原文', '独立剪贴板写授权和可信确认验收'),
        'note.reading_ui.find': ('本地只读窗口高亮和焦点状态，不对外开放', '阅读查找或授权 notes_read 查询固定正文', '版本化视图查询/控制授权验收'),
        'note.reading_ui.split_ratio': ('本地窗口展示状态，不对外开放', '分栏中线键盘/拖动或 Markdown 外观设置', '版本化视图查询/控制授权验收'),
    }.get(cid)
    if local:
        reason, fallback, revisit = local
        row.update(command='无外部命令', status='system_limited', confirmation='可信用户主动操作',
            gap=f'{reason}；替代入口：{fallback}；验收人：产品负责人；复查条件：{revisit}。')
    if cid == 'note.markdown_open_ui.preflight':
        row.update(tests='src/services/markdownImport.test.ts；scripts/check-markdown-open-desktop.mjs',
            hostEvidence='见 docs/verification/markdown-open-preflight.md；不算 MCP 工具覆盖')
    if cid == 'note.image_crop_ui.crop':
        row.update(tests='src/services/documentResources.test.ts；scripts/check-markdown-image-replacement-desktop.mjs',
            hostEvidence='见 docs/verification/markdown-image-crop.md；不算 MCP 工具覆盖')
    if cid == 'note.image_replace_ui.replace':
        row.update(tests='src/editor/cherry/markdownImages.test.tsx；scripts/check-markdown-image-replacement-desktop.mjs',
            hostEvidence='见 docs/verification/markdown-image-replacement.md；不算 MCP 工具覆盖')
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
    if cid == 'note.reading_ui.copy_rich_document':
        row['entry'] += ';src/editor/cherry/MarkdownRichCopyButton.tsx;src/services/markdownHtml.ts'
        row.update(concurrency_undo='读取一次固定草稿；不写正文或产生撤销',
            tests='src/services/markdownHtml.test.ts；scripts/check-markdown-rich-copy.mjs；scripts/check-markdown-rich-copy-cf-html.ps1',
            hostEvidence='见 docs/verification/markdown-rich-copy.md；不算 MCP 工具覆盖')
    if cid == 'note.reading_ui.footnote_card':
        row['entry'] += ';src/editor/PreviewFootnoteDocument.tsx'
        row.update(concurrency_undo='只读；跟随安全预览快照，无保存或撤销',
            tests='src/editor/previewFootnotes.test.tsx；scripts/check-markdown-footnote.mjs',
            hostEvidence='见 docs/verification/markdown-preview-footnotes.md；不算 MCP 工具覆盖')
    if cid == 'note.reading_ui.fold_code':
        row['entry'] += ';src/editor/PreviewCodeFold.tsx'
        row.update(concurrency_undo='只改视图；不创建正文补丁、保存或撤销项',
            tests='src/editor/PreviewCodeFold.test.tsx；scripts/check-markdown-code-fold.mjs',
            hostEvidence='见 docs/verification/markdown-preview-code-fold.md；不算 MCP 工具覆盖')
    if cid.startswith('note.mermaid_ui.'):
        update_mermaid_evidence(row, cid)
