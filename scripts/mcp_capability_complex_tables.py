COMPLEX_TABLE_GROUPS = [
    ('note.complex_table', 'src/editor/PreviewTableActions.tsx;src/editor/markdownTableLayoutPlan.ts;src/application/markdownComplexTableTool.ts', 'Markdown 复杂表格', 'projectId/noteId/sessionId/localVersion/expectedRevision/tableFrom/operationId', 2,
     'query:固定快照及布局查询,set_nested_cell:引用与脚注单格编辑,merge:合并矩形,split:拆分范围,discard_invalid:移除失配布局,rebind:核对并重新绑定失配布局,import_tapd:显式转换 TAPD,confirm_hidden:确认隐藏非空格'),
    ('note.table_scatter', 'src/application/markdownTableScatter.ts;src/editor/cherry/TableScatterControls.tsx', '表格联动散点图', '活动 Markdown 固定快照及显式列映射', 2,
     'preview:审阅散点预览,insert:插入联动散点围栏'),
]
COMPLEX_TABLE_WIRED = {}
COMPLEX_TABLE_WIRED['note.complex_table.query'] = 'markdown_complex_tables_v1'
COMPLEX_TABLE_WIRED.update({f'note.complex_table.{op}': 'markdown_complex_table_edit_v1' for op in ('set_nested_cell', 'merge', 'split', 'discard_invalid', 'import_tapd')})


def update_complex_table_evidence(row, tool, cid):
    if cid.startswith('note.table_scatter.'):
        row.update(tests='src/application/markdownTableScatter.test.ts；scripts/check-markdown-table-scatter.mjs',
            hostEvidence='见 docs/verification/markdown-table-scatter.md',
            gap='未开放散点专用工具；替代：从文中表格制图 → 散点图，或在有效授权内用既有 notes_patch 提交固定围栏。Markdown/MCP 维护者在独立预览/插入 schema、审阅、权限和原操作回执验收后复查；不扩既有 v1。')
    if cid.startswith('note.complex_table.'):
        row.update(tests='src/application/markdownComplexTableTool.test.ts；scripts/check-markdown-complex-tables.mjs', hostEvidence='见 docs/verification/markdown-complex-tables.md')
        if tool:
            schema = 'markdownComplexTableQuery' if cid.endswith('.query') else 'markdownComplexTableEdit'
            row.update(inputSchema=f'src/application/markdownComplexTableTool.ts:{schema}.input', outputSchema=f'src/application/markdownComplexTableTool.ts:{schema}.output',
                permission='draft_read；写入另需 edit，绑定固定活动原文，不外发', concurrency_undo='固定会话/版本/revision；写入一次撤销，原 operationId 回执',
                gap='partial：仅可无人工确认的编辑；隐藏非空格必须由用户在工作台确认。')
        elif cid.endswith('.rebind'):
            row['gap'] = '重绑必须核对当前坐标和将隐藏的数据；外部不能代确认。替代：工作台「重新绑定合并布局」；负责人：Markdown/MCP 维护者；接入独立持久待确认协议后复查。'
        else:
            row['gap'] = '隐藏非空单元格由用户在工作台确认。AI 不代确认；负责人：Markdown/MCP 维护者；新增持久待确认协议后复查。'
