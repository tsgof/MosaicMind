FORMULA_UI_GROUP = (
    'note.formula_ui', 'src/editor/FormulaCopyTrigger.tsx;src/services/markdownFormulaSource.ts',
    '公式本机复制', '当前窗口/活动 Markdown 会话与预览版本/公式区间', 2,
    'copy_latex:复制选定公式的 LaTeX,copy_wrapped:复制选定公式的转义文本,copy_html:复制选定公式的 MathML 富文本,copy_svg:复制选定公式的便携 SVG 源码,download_svg:下载选定公式的便携 SVG',
)

FORMULA_TEMPLATE_GROUP = (
    'note.formula_templates', 'src/editor/cherry/CherryFormulaTemplatePicker.tsx;src/application/markdownFormulaTemplateTool.ts',
    'Markdown 公式模板', '固定目录或活动会话及固定原文', 2,
    'list:查询离线模板目录,insert:插入指定公式模板',
)
FORMULA_TEMPLATE_WIRED = {
    'note.formula_templates.list': 'markdown_formula_templates_v1',
    'note.formula_templates.insert': 'markdown_formula_template_insert_v1',
}


def update_formula_template_evidence(row, cid):
    if cid not in FORMULA_TEMPLATE_WIRED:
        return
    catalog = cid.endswith('.list')
    source = 'src/application/markdownFormulaTemplateTool.ts:' + ('formulaTemplateListTool' if catalog else 'formulaTemplateInsertTool')
    row.update(inputSchema=source + '.input', outputSchema=source + '.output',
               permission='已启用 Markdown 工具的会话；不读取用户数据' if catalog else '当前授权主体与活动对象；draft_read + edit',
               concurrency_undo='固定目录，只读' if catalog else '固定 revision/session/localVersion 和完整原文；原 operationId；UI 单次撤销',
               async_cancel_retry='同步目录查询' if catalog else '沿 notes_patch 任务查询、取消和重试',
               tests='src/application/markdownFormulaTemplate.test.ts；src/application/markdownFormulaTemplateTool.test.ts；scripts/check-markdown-formula-template.mjs',
               hostEvidence='见 docs/verification/markdown-formula-template.md',
               gap='真人 IME、读屏及完整模型跨进程验收另计。')


def update_formula_evidence(row, cid):
    row.update(
        command='无外部命令', status='system_limited',
        permission='当前本机窗口，明确用户点击或键盘触发；不暴露系统剪贴板',
        confirmation='当前公式的复制子菜单由可信用户主动操作',
        concurrency_undo='校验活动会话/版本/原文及公式区间；不改正文、保存或撤销',
        async_cancel_retry='剪贴板失败保留可显式重试的菜单；未启动持久任务',
        tests='src/services/markdownFormulaSource.test.ts；scripts/check-markdown-formula-copy.mjs；scripts/check-markdown-formula-copy-desktop.mjs',
        hostEvidence='见 docs/verification/markdown-formula-copy.md；不算 MCP 工具覆盖',
        gap='系统剪贴板只接受可信本机交互；替代入口：授权 notes_read 读取固定 Markdown 原文；验收人：产品负责人；复查条件：明确的机器可读公式场景和独立版本化范围授权。',
    )
    if cid in ('note.formula_ui.copy_svg', 'note.formula_ui.download_svg'):
        download = cid.endswith('.download_svg')
        if download:
            row['function'] = '公式本机下载：便携 SVG'
        row.update(
            entry='src/editor/FormulaCopyTrigger.tsx;src/services/markdownFormulaSvg.ts',
            permission='只在当前本机窗口由明确的用户操作发起；不开放剪贴板或下载目录',
            confirmation='可信用户从固定公式的输出子菜单触发',
            async_cancel_retry='按需加载并生成，关闭或切换会话不交付；失败可重试',
            tests='src/services/markdownFormulaSvg.test.ts；scripts/check-markdown-formula-svg.mjs',
            hostEvidence='见 docs/verification/markdown-formula-svg.md；不算 MCP 工具覆盖',
            gap=('本机下载不授予任意文件权限；机器产物接口待独立授权。' if download else '不允许外部写本机剪贴板；机器产物接口待独立授权。')
            + '替代入口：授权 notes_read 读取原文后由调用方自行转换；验收人：产品负责人；复查条件：批准独立版本化公式快照→SVG 及大小和权限约束。',
        )
