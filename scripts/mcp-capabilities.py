from mcp_capability_editor_colors import editor_colors_evidence
from mcp_capability_external_md import EXTERNAL_MD_GROUP, external_md_evidence
from mcp_capability_complex_tables import COMPLEX_TABLE_GROUPS, COMPLEX_TABLE_WIRED, update_complex_table_evidence
from mcp_capability_code_language import CODE_LANGUAGE_GROUPS, CODE_LANGUAGE_WIRED, update_code_language_evidence
from mcp_capability_list_text import LIST_TEXT_GROUPS, LIST_TEXT_WIRED, update_list_text_evidence
from mcp_capability_markdown_objects import TABLE_OBJECT_WIRED, TASK_WIRED, update_markdown_object_evidence
from mcp_capability_evidence import update_evidence
from mcp_capability_formula import FORMULA_UI_GROUP, update_formula_evidence
"""Action inventory. Current code is the source of truth; no historical archive scanning.
Run with --check in CI to detect a stale CSV. Unknown schemas remain explicitly unimplemented.
"""
import csv
import io
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
from mcp_capability_groups_documents import GROUPS as DOCUMENTS
from mcp_capability_groups_knowledge import GROUPS as KNOWLEDGE
GROUPS = [EXTERNAL_MD_GROUP] + DOCUMENTS + COMPLEX_TABLE_GROUPS + KNOWLEDGE + LIST_TEXT_GROUPS + CODE_LANGUAGE_GROUPS + [FORMULA_UI_GROUP,
    ('note.inline_color', 'src/application/markdownInlineColorTool.ts;src/editor/cherry/InlineColorPicker.tsx', '选区颜色', '笔记', 2,
     'text:文字颜色,background:字后底色,clear:清除两层颜色'),
    ('settings.editor_plate', 'src/application/markdownEditorPlateTool.ts;src/workbench/EditorAppearanceSettings.tsx', '整页底板', '本机外观', 2,
     'get:查询,change:设置底板,reset:跟随主题,retry:重试保存'),
    ('settings.app_theme', 'src/useTheme.ts;src/workbench/EditorAppearanceSettings.tsx', '应用主题', '本机外观', 2,
     'preference:选择浅色深色或跟随系统'),
    ('settings.reading_preset', 'src/application/markdownReadingPresetTool.ts;src/editor/cherry/AppearancePopover.tsx', '实色阅读预设', '本机外观', 2,
     'get:查询,change:应用浅色或深色,reset:恢复原外观,retry:重试保存'),
    ('workbench.local_view', 'src/AppTopbar.tsx;src/workbench/CommandPalette.tsx;src/editor/cherry/QuickNavigation.tsx', '工作台本地视图', '当前窗口', 2,
     'focus:进入或退出专注写作,palette:命令面板显示与搜索,section_path:细条卡片章节路径,mobile_preview:切换当前 Markdown 手机画布,writing_assist:空行插入工具栏及围栏语言候选窗口,typewriter:本机打字机视口偏好,line_focus:本机聚焦当前写作行偏好,writing_shortcuts:本机 Markdown 格式快捷键偏好'),
]
WIRED = {'workbench.list': 'notes_list', 'workbench.search': 'notes_list', 'workbench.open': 'notes_open',
         'note.create': 'notes_create', 'note.read_saved': 'notes_read', 'note.read_draft': 'notes_read',
         'note.patch': 'notes_patch', 'note.save': 'notes_save', 'tiptap.markdown_copy': 'notes_markdown_copy', 'connection.operation_status': 'operations_get', 'connection.scope': 'scope_get', 'connection.operation_list': 'operations_list', 'connection.operation_retry': 'operations_retry', 'connection.operation_cancel': 'operations_cancel'}
WIRED.update({'connection.operation_capacity': 'operations_capacity', 'connection.operation_maintenance': 'operations_maintain', 'note.status': 'notes_state',
    **{f'mindmap.document.{key}': tool for key, tool in {'list':'mindmaps_list','filter':'mindmaps_list','create':'mindmaps_create','open':'mindmaps_open','rename':'mindmaps_edit','save':'mindmaps_save','status':'mindmaps_state','retry':'operations_retry'}.items()},
    **{f'mindmap.topic.{key}': 'mindmaps_edit' for key in ['child','sibling','delete','text','note','fold','unfold','move','delete_promote']},
    'mindmap.topic.read':'mindmaps_read', 'mindmap.view.layout':'mindmaps_edit',
    'file.markdown.export_source':'documents_export_source', 'mindmap.file.export_source':'documents_export_source'})
WIRED.update({f'note.{key}': 'markdown_format_v1' for key in ['bold', 'italic', 'strike', 'code', 'heading', 'bullet', 'ordered', 'quote', 'fence', 'task', 'rule', 'table', 'link']})
WIRED.update({f'note.format.{key}': 'markdown_format_v1' for key in ['underline', 'superscript', 'subscript', 'highlight', 'color', 'size', 'align', 'panel', 'math', 'diagram', 'chart', 'indent', 'outdent']})
WIRED.update(TABLE_OBJECT_WIRED)
WIRED.update(COMPLEX_TABLE_WIRED)
WIRED.update(TASK_WIRED)
WIRED.update(LIST_TEXT_WIRED)
WIRED.update(CODE_LANGUAGE_WIRED)
WIRED.update({f'note.table.{key}': 'markdown_table_v1' for key in ['set_cell', 'insert_row', 'delete_row', 'insert_column', 'delete_column', 'set_alignment', 'delete_table']})
WIRED.update({'note.table.query': 'markdown_tables_v1', 'note.table.create': 'markdown_format_v1', 'note.table.status': 'operations_get', 'note.table.cancel': 'operations_cancel', 'note.table.retry': 'operations_retry'})
WIRED.update({f'note.link_object.{key}': tool for key, tool in {
    'query':'markdown_links_v1', 'set':'markdown_link_v1', 'unlink':'markdown_link_v1',
    'status':'operations_get', 'cancel':'operations_cancel', 'retry':'operations_retry',
}.items()})
WIRED.update({f'note.image.{key}': 'markdown_image_v1' for key in ['set', 'reset', 'delete']})
WIRED.update({'note.image.query': 'markdown_images_v1', 'note.image.status': 'operations_get', 'note.image.cancel': 'operations_cancel', 'note.image.retry': 'operations_retry'})
WIRED.update({f'note.inline_color.{key}': 'markdown_inline_color_v1' for key in ['text', 'background', 'clear']})
WIRED.update({f'settings.editor_plate.{key}': 'markdown_editor_plate_v1' for key in ['get', 'change', 'reset', 'retry']})
WIRED['note.color.hex'] = 'markdown_color_v1'
WIRED.update({'note.paste.html': 'markdown_rich_paste_v1', 'note.paste.status': 'operations_get', 'note.paste.cancel': 'operations_cancel', 'note.paste.retry': 'operations_retry'})
WIRED.update({'note.toc.query': 'markdown_toc_query_v1', 'note.toc.create': 'markdown_toc_v1', 'note.toc.update': 'notes_patch', 'note.toc.delete': 'notes_patch', 'note.toc.status': 'operations_get', 'note.toc.cancel': 'operations_cancel', 'note.toc.retry': 'operations_retry'})
WIRED.update({f'settings.backdrop.{key}': 'markdown_backdrop_v1' for key in ['get', 'change', 'reset', 'remove_image', 'retry']})
WIRED.update({f'settings.text_color.{key}': 'markdown_text_appearance_v1' for key in ['get', 'change', 'reset', 'retry']})
WIRED.update({f'settings.reading_plate.{key}': 'markdown_reading_plate_v1' for key in ['get', 'change', 'reset', 'retry']})
WIRED.update({f'settings.text_halo.{key}': 'markdown_text_halo_v1' for key in ['get', 'change', 'reset', 'retry']})
WIRED.update({f'settings.reading_enhancement.{key}': 'markdown_reading_enhancement_v2' for key in ['get', 'change_mode', 'parameters', 'reset', 'retry']})
WIRED.update({f'settings.image_theme.{key}': 'image_theme_v1' for key in ['get', 'change', 'reset', 'retry', 'cancel', 'recompute']})
WIRED.update({f'settings.glass_clarity.{key}': 'markdown_glass_clarity_v1' for key in ['get', 'change', 'reset', 'retry']})
WIRED.update({f'settings.reading_preset.{key}': 'markdown_reading_preset_v1' for key in ['get', 'change', 'reset', 'retry']})
WIRED.update({f'settings.adaptive_glass.{key}': 'markdown_reading_enhancement_v3' for key in ['get', 'change_mode', 'parameters', 'reset', 'retry']})



WIRED.update({f'whiteboard.{key}': 'whiteboards_v1' for key in ['list','state','read','create','open','rename','edit','add','update','remove','save','close','delete','restore','undo','redo','import','export','task_get','task_cancel','task_retry']})

WIRED.update({f'note.navigation.{key}': 'markdown_navigation_v1' for key in ['query', 'locate', 'create', 'update', 'delete']})

def inventory():
    rows = []
    for prefix, source, domain, scope, stage, actions in GROUPS:
        for action in actions.split(','):
            key, title = action.split(':', 1)
            cid = f'{prefix}.{key}'
            tool = WIRED.get(cid)
            adapter = prefix in ['mindmap.search', 'mindmap.history', 'backup']
            rows.append(dict(capabilityId=cid, function=f'{domain}：{title}', entry=source,
                command=tool or f'planned:{cid}.v1', inputSchema=f'src/application/contracts.ts:requests.{tool}' if tool else '未定义统一 schema；保留现有入口类型，禁止外部调用',
                outputSchema=f'src/application/contracts.ts:commandRegistry.{tool}.output' if tool else '未定义统一结果；领域类型不是正式外部契约', scope=scope,
                permission=('read + edit；限当前主体/对象/项目' if tool == 'operations_cancel' else 'read；重试还核对原命令动作' if tool == 'operations_retry' else
                    'read；草稿需 draft_read' if key.startswith('read') or key in ['list', 'query', 'status'] else '动作级授权；确认不能由模型自报'),
                confirmation=('可信 UI，绑定固定快照和原意图' if any(w in key for w in ['confirm', 'restore', 'delete', 'export', 'copy', 'configure']) else '低风险在范围授权内执行；IME/错误需用户处理'),
                session=('当前会话及挂载编辑器' if prefix in ['note', 'tiptap', 'mindmap.topic', 'mindmap.style'] and key not in ['create', 'read_saved'] else '桌面 renderer；关闭时不可用'),
                async_cancel_retry=('工作区有界串行；可取消查询/排队；提交不假回滚；持久固定请求重试' if tool else '待逐项统一；保留现有任务语义，不承诺统一取消/恢复'),
                concurrency_undo='revision/session/localVersion 前置条件；原 operationId 回执；正文与领域撤销分离',
                mcpTool=tool or ('局部适配器，未注册此连接' if adapter else '未接入'),
                tests='src/application/service.test.ts；src/application/operationRecovery.test.ts；src/application/connections.test.ts；src/editor/MarkdownInteractions.test.tsx；src/editor/cherry/cherryAdapter.test.ts；src/editor/documentSubsystem.test.ts；src-tauri/src/external_connections.rs' if tool else f'代码入口 {source}；既有验证见 docs/STATUS.md（不等于 MCP 验证）',
                hostEvidence=(('Codex app-server + 指定 Harness 插件真实运行时 + SDK/minimal 笔记业务；未测完整模型会话' if tool in ['notes_create', 'notes_open', 'notes_read', 'notes_patch', 'notes_save'] else
                    'Codex/Harness 原结果查询、终态重试与取消/确认续办子集；未提交保存重试等矩阵未齐' if tool in ['operations_get', 'operations_list', 'operations_retry', 'operations_cancel', 'scope_get', 'notes_markdown_copy'] else
                    'SDK/minimal 隔离 stdio 子集；Codex/Harness 此动作矩阵未齐') + '；见 docs/mcp/verification.md') if tool else '未完成此动作的跨进程 MCP 验收',
                status='partial' if tool else 'adapter_only' if adapter else 'missing',
                gap=('阶段 1 门槛未齐：完整模型会话、跨用户/远程、人工读屏及长期资源归因仍待验；非全功能完成' if tool else '缺统一 schema、授权与正式传输接入'), stage=str(stage)))
            if prefix == 'note.navigation':
                rows[-1].update(inputSchema='src/application/navigationHandler.ts:navigationInput', outputSchema='src/application/navigationHandler.ts:navigationOutput',
                    permission='当前项目/对象 read+draft_read；定位与书签写入另需 edit；原生重查归属/revision',
                    confirmation='显式定位才滚动；书签重新绑定须指定当前快照 entryId；IME保护',
                    session='仅当前活动 Markdown/挂载编辑器；noteId/sessionId/localVersion/sourceHash 固定快照',
                    async_cancel_retry='提交前可取消；短原生事务进入后不假回滚；未知结果按原operationId/参数核对持久回执',
                    concurrency_undo='书签version与note revision CAS；原文/上下文校验；元数据不进入正文撤销',
                    mcpTool='markdown_navigation_v1' if key != 'visibility' else '未接入',
                    tests='src/editor/quickNavigation.test.ts；src/application/navigationHandler.test.ts；src-tauri/src/navigation_tests.rs；scripts/check-quick-navigation.mjs',
                    hostEvidence='见 docs/verification/quick-navigation.md；浏览器、隔离桌面、真实模型会话分别记录',
                    status='partial' if key != 'visibility' else 'missing',
                    gap='真实模型/真人IME/读屏未齐；查询48项分页，书签最多256条。' if key != 'visibility' else '窗口显示设置尚无独立授权工具；替代入口：编辑器外观→左侧快速导航；验收人：用户；复查条件：窗口设置授权契约完成。')
            if prefix == 'note.toc':
                symbol = 'markdownTocQueryTool' if key == 'query' else 'markdownTocTool'
                rows[-1].update(tests='src/editor/cherry/markdownToc.test.tsx；scripts/check-markdown-toc.mjs；scripts/check-markdown-outline.mjs',
                    hostEvidence='见 docs/verification/markdown-auto-toc.md；真实桌面跨进程/模型及人工IME待验',
                    gap='partial：目录标记/标题查询与插入沿原文事务；修改/删除用查询范围加notes_patch；仅当前活动对象。定位为本地展示操作，既有note.outline保持missing，替代为目录链接/侧栏；验收人：用户；复查条件：独立窗口导航授权与定位契约验收。')
                if tool in ['markdown_toc_v1', 'markdown_toc_query_v1']:
                    rows[-1].update(inputSchema=f'src/application/markdownTocTool.ts:{symbol}.input', outputSchema=f'src/application/markdownTocTool.ts:{symbol}.output',
                        permission='draft_read 查询；edit 插入；notes_read/notes_patch 原主体与活动会话授权', concurrency_undo='固定sessionId/localVersion/revision/原文；原operationId回执与一次正文撤销')
            if cid == 'file.markdown.export_convert':
                rows[-1]['gap'] = 'v1 documents_export_source 冻结为 .md/.mosaicmap，不能扩展旧枚举；桌面可信 UI 提供 HTML/RTF/TeX/MediaWiki/reST/Textile/OPML/DOCX/PDF/PNG/EPUB，ODT 未支持；Windows PDF 保留文字层，仅嵌入同笔记已授权受管图片；本地系统选址需人工确认。替代入口：Markdown 导出对话框；验收人：产品负责人；复查条件：独立版本化外部导出信封、资源授权、进度/取消/原任务重试和发布回执验收完成。详见 docs/verification/markdown-conversion-export.md。'
            if cid == 'settings.code_line_numbers':
                rows[-1]['gap'] = 'v1 契约冻结，缺少设置授权的独立版本化接口；替代入口：Markdown 外观设置；验收人：产品负责人；复查条件：版本化设置工具的授权与验证完成。'
            if tool == 'markdown_format_v1':
                rows[-1].update(inputSchema='src/application/markdownFormatTool.ts:markdownFormatTool.input', outputSchema='src/application/markdownFormatTool.ts:markdownFormatTool.output',
                    permission='edit；继承 notes_patch 原主体/对象/会话/version 与 IME/恢复保护',
                    tests='src/editor/cherry/cherryFormatting.test.tsx；src/editor/MarkdownInteractions.test.tsx；src/application/service.test.ts；src/application/v1ContractGolden.test.ts',
                    hostEvidence='领域/协议与真实浏览器合成会话；该独立版本工具尚无真实模型跨进程验收',
                    gap='partial：复用 notes_patch 原任务/取消/幂等/冲突，23 个冻结 v1 描述符不变；完整模型会话待验。固定原文计划上限 262144 UTF-16，范围必须与 notes_state 快照相同；大文档可用 notes_patch。')
            if prefix == 'note.image':
                rows[-1].update(tests='src/editor/markdownImages.test.ts；src/editor/cherry/markdownImages.test.tsx；src/application/markdownImageTool.test.ts；scripts/check-markdown-images.mjs',
                    hostEvidence='见 docs/verification/markdown-image-adjustment.md；未通过的正式模型/人工项保留',
                    gap='partial：仅受管图片显示尺寸/对齐与引用删除；原图不变。新建/替换沿用户原生选图确认，不允许AI代选本地文件；替代入口为插入资源并删除旧引用。裁剪未接入。验收人：用户；复查条件：显式文件授权与可撤销图像变换方案。')
                if tool in ['markdown_image_v1', 'markdown_images_v1']:
                    module = 'markdownImageQueryTool' if tool == 'markdown_images_v1' else 'markdownImageTool'
                    symbol = 'markdownImageQueryTool' if tool == 'markdown_images_v1' else 'markdownImageTool'
                    rows[-1].update(inputSchema=f'src/application/{module}.ts:{symbol}.input', outputSchema=f'src/application/{module}.ts:{symbol}.output',
                        permission='draft_read 查询；edit 修改，限授权当前活动会话；保持原图片授权和租约', concurrency_undo='固定原文/sessionId/localVersion/revision；原notes_patch事务、operationId及一次撤销')
            if tool in ['markdown_table_v1', 'markdown_tables_v1']:
                module = 'markdownTableQueryTool' if tool == 'markdown_tables_v1' else 'markdownTableTool'
                symbol = 'markdownTableQueryTool' if tool == 'markdown_tables_v1' else 'markdownTableTool'
                rows[-1].update(inputSchema=f'src/application/{module}.ts:{symbol}.input', outputSchema=f'src/application/{module}.ts:{symbol}.output',
                    permission='查询需 draft_read；修改需 edit，继承 notes_read/notes_patch 当前主体/项目/会话/固定版本保护',
                    tests='src/editor/markdownTables.test.ts；src/editor/cherry/markdownTables.test.tsx；src/application/service.test.ts；src/application/markdownTableTool.test.ts；scripts/check-markdown-tables.mjs',
                    hostEvidence='领域/协议和隔离 Edge 合成 UI/MCP 事务；原生桌面与跨进程结果见可视表格专项；真实模型会话待验',
                    gap='partial：顶层 GFM，最多100行/32列/2000格，原文<=262144 UTF-16；嵌套表格及超限保留源码入口。创建和任务控制复用原工具；完整模型/人工 IME 与读屏待验，不登记全功能完成。')
            if cid in {f'note.table.{action}' for action in ('insert_row', 'delete_row', 'insert_column', 'delete_column', 'set_alignment')}:
                rows[-1]['entry'] += ';src/editor/PreviewTableActions.tsx;src/editor/cherry/useMarkdownObjectActions.ts'
                rows[-1]['tests'] += '；scripts/check-preview-table-actions.mjs'
            if cid in ['note.mode_source', 'note.mode_live', 'note.mode_split', 'note.mode_preview']:
                rows[-1]['gap'] = '模式为本地窗口展示状态；已有 v1 不含展示授权。替代入口：编辑器模式按钮；验收人：产品负责人；复查条件：独立版本窗口查询/控制契约与授权验收。正文修改可用 markdown_format_v1/notes_patch。'
            update_markdown_object_evidence(rows[-1], tool, cid)
            update_complex_table_evidence(rows[-1], tool, cid)
            update_list_text_evidence(rows[-1], tool, cid)
            update_code_language_evidence(rows[-1], tool, cid)
            update_evidence(rows, tool, cid, prefix, key)
            editor_colors_evidence(rows[-1], tool, cid)
            external_md_evidence(rows[-1], prefix)
            if cid == 'note.formula_ui.copy_latex':
                update_formula_evidence(rows[-1])
    return rows


rows = inventory()
assert len({r['capabilityId'] for r in rows}) == len(rows)
for row in rows:
    for source in row['entry'].split(';'):
        assert (ROOT / source).exists(), source
stream = io.StringIO(newline='')
writer = csv.DictWriter(stream, fieldnames=list(rows[0]), lineterminator='\n')
writer.writeheader()
writer.writerows(rows)
target = ROOT / 'docs/mcp/capabilities.csv'
content = stream.getvalue()
if '--check' in sys.argv:
    assert target.read_text(encoding='utf-8') == content, 'Run python scripts/mcp-capabilities.py'
else:
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(content, encoding='utf-8', newline='')
print(f'{len(rows)} actions; partial={len(WIRED)}; fully verified MCP=0; system limitations do not count as coverage')
