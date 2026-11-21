FORMULA_UI_GROUP = (
    'note.formula_ui', 'src/editor/FormulaCopyTrigger.tsx;src/services/markdownFormulaSource.ts',
    '公式本机复制', '当前窗口/活动 Markdown 会话与预览版本/公式区间', 2,
    'copy_latex:复制选定公式的 LaTeX',
)


def update_formula_evidence(row):
    row.update(
        command='无外部命令', status='system_limited',
        permission='当前本机窗口，明确用户点击或键盘触发；不暴露系统剪贴板',
        confirmation='当前公式的 latex 子菜单由可信用户主动操作',
        concurrency_undo='校验活动会话/版本/原文及公式区间；不改正文、保存或撤销',
        async_cancel_retry='剪贴板失败保留可显式重试的菜单；未启动持久任务',
        tests='src/services/markdownFormulaSource.test.ts；scripts/check-markdown-formula-copy.mjs；scripts/check-markdown-formula-copy-desktop.mjs',
        hostEvidence='见 docs/verification/markdown-formula-copy.md；不算 MCP 工具覆盖',
        gap='系统剪贴板只接受可信本机交互；替代入口：授权 notes_read 读取固定 Markdown 原文；验收人：产品负责人；复查条件：明确的机器可读公式场景和独立版本化范围授权。',
    )
