def editor_colors_evidence(row, tool, cid):
    if tool == 'markdown_code_appearance_v1':
        row.update(inputSchema='src/application/markdownCodeAppearanceTool.ts:markdownCodeAppearanceTool.input', outputSchema='src/application/markdownCodeAppearanceTool.ts:markdownCodeAppearanceTool.output',
            permission='独立代码外观授权；不继承背景、正文或项目授权', concurrency_undo='sessionId/expectedVersion 与原 operationId；不写正文',
            async_cancel_retry='提交前可取消；已提交不回滚；本机偏好队列和有界窗口回执，保存失败显式重试',
            tests='src/application/markdownCodeAppearanceTool.test.ts；scripts/check-markdown-code-theme.mjs', hostEvidence='docs/verification/markdown-code-theme.md',
            gap='真实模型与外部 SDK 未验证；窗口关闭后不保留原回执。')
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
