IMAGE_STYLE_GROUP = ('note.image_style', 'src/editor/cherry/CherryImageStylePopup.tsx;src/application/markdownImageStyleTool.ts',
               'Markdown 单图样式', '活动会话／固定原文／图片引用', 2, 'query:查询图片样式,change:调整装饰或对齐')
IMAGE_STYLE_WIRED = {'note.image_style.query': 'markdown_image_styles_v1', 'note.image_style.change': 'markdown_image_style_set_v1'}


def image_style_evidence(row, prefix, key):
    if prefix == 'note.image_style':
        symbol = 'imageStylesTool' if key == 'query' else 'imageStyleSetTool'
        schema = f'src/application/markdownImageStyleTool.ts:{symbol}'
        row.update(inputSchema=schema + '.input', outputSchema=schema + '.output',
            permission='查询需 draft_read；写入需 draft_read + edit；无图片字节授权',
            tests='src/application/markdownImageStyle.test.ts；scripts/check-markdown-image-decoration.mjs；scripts/check-native-image-decoration.mjs',
            hostEvidence='见 docs/verification/markdown-image-decoration.md', gap='完整模型会话、系统读屏和真人 IME 待验。')
