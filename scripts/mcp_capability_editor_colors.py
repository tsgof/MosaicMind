def editor_colors_evidence(row, tool, cid):
    if tool == 'markdown_inline_color_v1':
        row.update(inputSchema='src/application/markdownInlineColorTool.ts:markdownInlineColorTool.input', outputSchema='src/application/markdownInlineColorTool.ts:markdownInlineColorTool.output',
            permission='继承 notes_patch 的 edit、活动文档与原始快照', concurrency_undo='与 UI 共用选区算法；正文局部事务和原回执',
            tests='src/application/markdownInlineColorTool.test.ts；scripts/check-editor-colors.mjs',
            gap='真实模型与隔离桌面待验；不扩充冻结描述符。')
    if tool == 'markdown_editor_plate_v1':
        row.update(inputSchema='src/application/markdownEditorPlateTool.ts:markdownEditorPlateTool.input', outputSchema='src/application/markdownEditorPlateTool.ts:markdownEditorPlateTool.output',
            permission='独立背景外观授权', concurrency_undo='sessionId/expectedVersion 与原 operationId；不写正文',
            tests='src/application/markdownEditorPlateTool.test.ts；scripts/check-editor-colors.mjs', gap='真实模型与隔离桌面待验。')
    if cid == 'settings.app_theme.preference':
        row.update(gap='应用主题涉及原生窗口且独立于编辑器外观授权；当前仅左侧设置与既有主界面主题入口。负责人：工作台维护；复查：有独立窗口主题授权与重启验证时。')
