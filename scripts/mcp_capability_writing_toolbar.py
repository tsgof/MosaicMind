WRITING_TOOLBAR_GROUP = ('workbench.writing_toolbar', 'src/editor/cherry/useWritingToolbarVisibility.ts',
                         '工作台本地视图', '当前活动 Markdown 编辑器', 2, 'visibility:切换写作工具栏显隐')


def writing_toolbar_evidence(row):
    row.update(command='local:markdown-writing-toolbar-visibility', permission='可信本地窗口内交互',
               confirmation='由当前用户触发；候选输入与未完成编辑阻止切换',
               concurrency_undo='当前挂载会话临时视图；不写正文、偏好、保存版本或撤销',
               tests='scripts/check-markdown-writing-toolbar.mjs', status='system_limited',
               hostEvidence='见 docs/verification/markdown-writing-toolbar.md；不算 MCP 工具覆盖',
               gap='不公开窗口显示状态；替代入口为页面与阅读设置或命令面板。正文编辑仍走独立授权的 markdown_format_v1。负责人：编辑器与 MCP 维护者；窗口级授权、撤销、焦点及 IME 可验收后复查。')
