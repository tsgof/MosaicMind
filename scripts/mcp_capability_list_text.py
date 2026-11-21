LIST_TEXT_GROUPS = [
    ('note.list_text', 'src/application/markdownListText.ts;src/application/markdownListTextTool.ts;src/editor/PreviewListText.tsx',
     'Markdown 列表文字', 'projectId/noteId/sessionId/localVersion/expectedRevision/itemFrom/operationId', 2,
     'query:查询固定快照中的列表文字,set:替换列表文字,create:插入列表项（原文补丁）,delete:删除列表项（原文补丁）,status:原任务结果,cancel:原任务取消,retry:原任务重试,stage:本地原位暂存与焦点'),
]
LIST_TEXT_WIRED = {f'note.list_text.{key}': tool for key, tool in {
    'query': 'markdown_list_text_query_v1', 'set': 'markdown_list_text_set_v1', 'create': 'notes_patch',
    'delete': 'notes_patch', 'status': 'operations_get', 'cancel': 'operations_cancel', 'retry': 'operations_retry',
}.items()}


def update_list_text_evidence(row, tool, cid):
    if not cid.startswith('note.list_text.'):
        return
    row.update(tests='src/application/markdownListText.test.ts；src/application/markdownListTextTool.test.ts；scripts/check-markdown-list-text.mjs',
               hostEvidence='见 docs/verification/markdown-list-inline.md；隔离浏览器与进程内 MCP，不等于原生 IME 或跨进程模型验收')
    symbol = {'markdown_list_text_query_v1': 'markdownListTextQuery', 'markdown_list_text_set_v1': 'markdownListTextSet'}.get(tool)
    if symbol:
        row.update(inputSchema=f'src/application/markdownListTextTool.ts:{symbol}.input',
                   outputSchema=f'src/application/markdownListTextTool.ts:{symbol}.output',
                   permission='固定活动草稿查询需 read + draft_read；替换另需 edit',
                   concurrency_undo='固定原文/范围/会话/版本；一次补丁与撤销，原 operationId 回执')
    row['gap'] = 'partial：顶层单段单行纯文字；复杂项走源码，原生 IME、读屏、完整模型验收待补。'
    if cid.endswith('.stage'):
        row['gap'] = '输入候选、未应用文字及窗口焦点不开放。替代：markdown_list_text_query_v1 / markdown_list_text_set_v1；验收人：用户；复查条件：独立授权与真实 IME 验收。'
