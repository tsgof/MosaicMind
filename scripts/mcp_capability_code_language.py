CODE_LANGUAGE_GROUPS = [
    ('note.code_language', 'src/application/markdownCodeLanguage.ts;src/application/markdownCodeLanguageTool.ts;src/editor/PreviewCodeLanguage.tsx',
     'Markdown 围栏语言标签', 'projectId/noteId/sessionId/localVersion/expectedRevision/blockFrom/operationId', 2,
     'query:可改标签的固定范围,set:替换普通语言标签,create:创建围栏（原文补丁）,delete:删除围栏（原文补丁）,status:原任务结果,cancel:原任务取消,retry:原任务重试,selector:本地原生下拉和键盘'),
    ('note.code_body', 'src/application/markdownCodeBody.ts;src/editor/PreviewCodeBodyOverlay.tsx;src/editor/usePreviewCodeBody.tsx',
     '分栏代码正文编辑', '本地活动 Markdown sessionId/localVersion/源码范围', 2, 'typing:浮层键盘、IME、焦点与实时写回'),
]
CODE_LANGUAGE_WIRED = {f'note.code_language.{key}': tool for key, tool in {
    'query': 'markdown_code_language_query_v1', 'set': 'markdown_code_language_set_v1', 'create': 'notes_patch',
    'delete': 'notes_patch', 'status': 'operations_get', 'cancel': 'operations_cancel', 'retry': 'operations_retry',
}.items()}


def update_code_language_evidence(row, tool, cid):
    if cid == 'note.code_body.typing':
        row.update(command='无外部命令', status='system_limited', confirmation='可信用户主动键入，无另一步确认',
                   tests='src/application/markdownCodeBody.test.ts；scripts/check-markdown-code-body.mjs；scripts/check-markdown-code-body-desktop.mjs',
                   concurrency_undo='固定会话/本地版本；每次受检输入走正文事务，沿普通键入撤销分组',
                   hostEvidence='见 docs/verification/markdown-preview-code-body.md',
                   gap='本机编辑浮层、IME 和焦点不开放；替代：授权 notes_read 取固定快照后用 notes_patch 显式编辑。验收人：用户；复查条件：确有外部逐对象编辑需求并完成独立版本、授权与真实 IME 验收。')
        return
    if not cid.startswith('note.code_language.'):
        return
    row.update(tests='src/application/markdownCodeLanguage.test.ts；src/application/markdownCodeLanguageTool.test.ts；scripts/check-markdown-code-language.mjs；scripts/check-markdown-code-language-desktop.mjs',
               hostEvidence='见 docs/verification/markdown-preview-code-language.md')
    symbol = {'markdown_code_language_query_v1': 'markdownCodeLanguageQuery', 'markdown_code_language_set_v1': 'markdownCodeLanguageSet'}.get(tool)
    if symbol:
        row.update(inputSchema=f'src/application/markdownCodeLanguageTool.ts:{symbol}.input',
                   outputSchema=f'src/application/markdownCodeLanguageTool.ts:{symbol}.output',
                   permission='固定活动草稿查询需 read + draft_read；替换另需 edit；查询不返回正文',
                   concurrency_undo='精确标签与快照/会话/版本；一次补丁与撤销，原 operationId 回执')
    row['gap'] = 'partial：仅闭合顶层普通围栏，不涉及 Mermaid 或就地改代码；真人输入法、读屏、完整模型验收待补。'
    if cid.endswith('.selector'):
        row.update(command='无外部命令', status='system_limited', confirmation='可信用户主动操作')
        row['gap'] = '本机下拉、键盘与窗口焦点不开放。替代：markdown_code_language_query_v1 / markdown_code_language_set_v1；验收人：用户；复查条件：独立焦点授权及真实读屏验收。'
