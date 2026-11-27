MATRIX_CHART_GROUP = (
    'note.table_matrix', 'src/application/markdownMatrixChart.ts;src/editor/cherry/TableMatrixControls.tsx',
    '表格联动雷达与热力', '活动 Markdown 固定快照及显式列映射', 2,
    'preview:审阅无写入的预览,insert:插入独立版本绑定',
)

HALF_WIDTH_GROUP = (
    'note.half_width', 'src/editor/cherry/writingHalfWidth.ts;src/application/markdownHalfWidthTool.ts',
    '全角符号转半角', '当前活动 Markdown 的一个显式字符', 2, 'convert:固定位置的单字符替换',
)


MAP_CHART_GROUP = (
    'note.table_map', 'src/application/markdownTableMap.ts;src/editor/cherry/TableMapControls.tsx',
    '表格联动地图', '当前笔记、固定表格快照与受管 GeoJSON', 2,
    'import_local:选择本地地图,import_url:审阅并下载地图,preview:预览地图,insert:插入地图绑定',
)


def update_markdown_tool_evidence(row, tool, prefix):
    if prefix == 'note.half_width':
        row.update(inputSchema='src/application/markdownHalfWidthTool.ts:markdownHalfWidthTool.input',
            outputSchema='src/application/markdownHalfWidthTool.ts:markdownHalfWidthTool.output',
            permission='draft_read + edit；仅限固定活动 Markdown 快照及获授权对象',
            concurrency_undo='固定原文、UTF-16 区间及版本；复用 notes_patch 原回执和单次撤销',
            tests='src/application/markdownHalfWidthTool.test.ts；scripts/check-markdown-half-width.mjs',
            hostEvidence='见 docs/verification/markdown-half-width.md',
            gap='专用工具不读取本机选区；人工 IME/读屏和真实模型验收待补。')
    if prefix == 'note.table_map':
        row.update(confirmation='文件选择、确认下载和插入均为可信 UI；代理不得代确认或发起裸网络/文件读取',
            tests='src/application/markdownTableMap.test.ts；scripts/check-markdown-table-map-desktop.mjs；src-tauri/src/resource_files_map.rs',
            hostEvidence='见 docs/verification/markdown-table-map.md；外部 MCP 未开放',
            gap='替代：写作栏使用当前文档受管地图；已有精确和获授权的绑定时可用 notes_patch。Markdown/MCP 维护者在固定地图版本、URL 待确认/取消、作用域、原回执与界面一致性可验收时复查。')
    if prefix == 'note.table_matrix':
        row.update(confirmation='预览不写；显式确认后局部插入，不接收代理自报确认',
            tests='src/application/markdownMatrixChart.test.ts；scripts/check-markdown-table-matrix.mjs',
            hostEvidence='见 docs/verification/markdown-table-matrix.md；现有 UI 验收不等于 MCP 验收',
            gap='专用预览和插入工具未开放；替代：写作栏制图或授权的 notes_patch 固定围栏。Markdown/MCP 维护者在独立版本快照、审阅、权限与原回执齐备后复查；不扩冻结 v1。')
    if tool == 'markdown_format_v1':
        row.update(inputSchema='src/application/markdownFormatTool.ts:markdownFormatTool.input', outputSchema='src/application/markdownFormatTool.ts:markdownFormatTool.output',
            permission='edit；继承 notes_patch 原主体/对象/会话/version 与 IME/恢复保护',
            tests='src/editor/cherry/cherryFormatting.test.tsx；src/editor/MarkdownInteractions.test.tsx；src/application/service.test.ts；src/application/v1ContractGolden.test.ts',
            hostEvidence='领域/协议与真实浏览器合成会话；该独立版本工具尚无真实模型跨进程验收',
            gap='partial：复用 notes_patch 原任务/取消/幂等/冲突，23 个冻结 v1 描述符不变；完整模型会话待验。固定原文计划上限 262144 UTF-16，范围必须与 notes_state 快照相同；大文档可用 notes_patch。')
    if prefix == 'note.image':
        row.update(tests='src/editor/markdownImages.test.ts；src/editor/cherry/markdownImages.test.tsx；src/application/markdownImageTool.test.ts；scripts/check-markdown-images.mjs',
            hostEvidence='见 docs/verification/markdown-image-adjustment.md；未通过的正式模型/人工项保留',
            gap='partial：仅受管图片显示尺寸/对齐与引用删除；原图不变。新建/替换沿用户原生选图确认，不允许AI代选本地文件；替代入口为插入资源并删除旧引用。裁剪未接入。验收人：用户；复查条件：显式文件授权与可撤销图像变换方案。')
        if tool in ['markdown_image_v1', 'markdown_images_v1']:
            module = 'markdownImageQueryTool' if tool == 'markdown_images_v1' else 'markdownImageTool'
            symbol = 'markdownImageQueryTool' if tool == 'markdown_images_v1' else 'markdownImageTool'
            row.update(inputSchema=f'src/application/{module}.ts:{symbol}.input', outputSchema=f'src/application/{module}.ts:{symbol}.output',
                permission='draft_read 查询；edit 修改，限授权当前活动会话；保持原图片授权和租约', concurrency_undo='固定原文/sessionId/localVersion/revision；原notes_patch事务、operationId及一次撤销')
    if tool in ['markdown_table_v1', 'markdown_tables_v1']:
        module = 'markdownTableQueryTool' if tool == 'markdown_tables_v1' else 'markdownTableTool'
        symbol = 'markdownTableQueryTool' if tool == 'markdown_tables_v1' else 'markdownTableTool'
        row.update(inputSchema=f'src/application/{module}.ts:{symbol}.input', outputSchema=f'src/application/{module}.ts:{symbol}.output',
            permission='查询需 draft_read；修改需 edit，继承 notes_read/notes_patch 当前主体/项目/会话/固定版本保护',
            tests='src/editor/markdownTables.test.ts；src/editor/cherry/markdownTables.test.tsx；src/application/service.test.ts；src/application/markdownTableTool.test.ts；scripts/check-markdown-tables.mjs',
            hostEvidence='领域/协议和隔离 Edge 合成 UI/MCP 事务；原生桌面与跨进程结果见可视表格专项；真实模型会话待验',
            gap='partial：顶层 GFM，最多100行/32列/2000格，原文<=262144 UTF-16；嵌套表格及超限保留源码入口。创建和任务控制复用原工具；完整模型/人工 IME 与读屏待验，不登记全功能完成。')
