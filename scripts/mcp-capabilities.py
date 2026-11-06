"""Action inventory. Current code is the source of truth; no historical archive scanning.
Run with --check in CI to detect a stale CSV. Unknown schemas remain explicitly unimplemented.
"""
import csv
import io
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
GROUPS = [
    ('project', 'src/App.tsx;src/repositories/coreRepository.ts', '项目/工作区', 'projectId/workspaceId', 2,
     'list_projects:项目查询,create_project:创建项目,list_workspaces:工作区查询,create_workspace:创建工作区,select:切换项目'),
    ('workbench', 'src/workbench/FileWorkbench.tsx;src/state/workspace.ts;src/NoteLibrary.tsx', '工作台', 'projectId/noteId/folderId', 2,
     'list:文档分页,search:全文搜索,open:打开文档,close:关闭不删除,recent:最近文档,clear_recent:清空最近记录,info:文档信息,rename:重命名,move:同项目移动,favorite:收藏,filter_favorites:收藏筛选,filter_folder:文件夹筛选,create_folder:创建文件夹,rename_folder:重命名文件夹,delete_folder:删除文件夹,more:加载下一页,trash:打开回收站,retry_organization:重试组织操作,retry_list:重试列表读取'),
    ('note', 'src/state/workspace.ts;src/editor/MarkdownSourceEditor.tsx;src/repositories/sqliteNoteRepository.ts', 'Markdown 笔记', 'projectId/noteId/sessionId', 2,
     'create:新建,read_saved:已保存正文范围读取,read_draft:草稿正文范围读取,patch:原文快照局部修改,save:保存,status:保存与草稿状态,rename:标题编辑,undo:正文撤销,redo:正文重做,mode_source:源码模式,mode_live:即时模式,mode_split:分栏模式,mode_preview:独立预览,outline:目录定位,selection_stats:选择统计,bold:加粗,italic:斜体,strike:删除线,code:行内代码,heading:标题级别,bullet:无序列表,ordered:有序列表,quote:引用,fence:代码块,task:任务列表,rule:分隔线,table:插入表格,link:链接,find:查找,replace:替换,replace_all:全部替换,find_next:下个匹配,find_previous:上个匹配,trash:移到回收站,restore:从回收站恢复,retry_save:原保存重试,safe_copy:可靠草稿副本,copy_status:副本状态,retry_copy:原副本重试'),
    ('tiptap', 'src/editor/RichTextEditor.tsx;src/services/legacyMarkdown.ts', '旧富文本', 'projectId/noteId/sessionId', 2,
     'read:保持原格式读取,edit:保持原格式编辑,format:富文本格式命令,undo:撤销,redo:重做,save:原格式保存,markdown_copy:确认有损后新建 Markdown 副本'),
    ('history.note', 'src/NoteHistoryPanel.tsx;src/services/noteHistory.ts;src/repositories/libraryRepository.ts', '笔记历史', 'projectId/noteId/versionId', 2,
     'list:历史分页,read:历史读取,diff:精确差异,preview:安全只读预览,restore_request:请求恢复,restore_confirm:可信确认恢复为新 revision,cancel:取消读取,retry:失败重试,maintenance:历史维护'),
    ('recovery.note', 'src/DraftRecoveryPanel.tsx;src/services/draftRecovery.ts;src/state/workspace.ts', '草稿恢复', 'projectId/noteId/sessionId/operationId', 2,
     'scan:扫描检查点,inspect:核对原回执,restore:恢复为持有草稿,restore_copy:恢复独立副本,save:明确保存恢复草稿,ignore:忽略检查点,retry:重试检查点'),
    ('mindmap.document', 'src/mindmap/Workbench.tsx;src/mindmap/workspace.ts;src/mindmap/repository.ts', '独立导图文档', 'projectId/mapId/sessionId', 3,
     'list:分页列表,filter:标题过滤,create:创建,open:打开,close:关闭,rename:标题修改,save:保存,status:真实保存状态,retry:原保存重试,trash:回收,restore:回收恢复,recovery:检查点恢复,safe_copy:安全副本'),
    ('mindmap.topic', 'src/mindmap/domain.ts;src/mindmap/workspace.ts;src/mindmap/Inspector.tsx', '导图主题', 'projectId/mapId/topicId/sessionId', 3,
     'read:主题与层级读取,child:添加子主题,sibling:添加同级,free:添加自由主题,delete:删除主题,text:修改文字,note:修改备注,fold:折叠,unfold:展开,move:层级与排序移动,position:自由位置,lock:锁定位置,side:分支方向,delete_promote:删除并提升子主题,select:单选多选,keyboard_navigate:方向键语义导航,begin_edit:开始文字编辑,finish_edit:确认文字编辑,cancel_edit:取消文字编辑,undo:文档撤销,redo:文档重做'),
    ('mindmap.style', 'src/mindmap/styles.ts;src/mindmap/Inspector.tsx;src/mindmap/domain.ts', '导图样式', 'projectId/mapId/topicId', 3,
     'theme:切换主题,defaults:整图默认,branch:一级分支格式,overrides:节点覆盖,reset:重置覆盖,copy:复制有效格式,paint:格式刷批量应用,shape:五种形状,font:文字字号颜色,border:边框填充,background:嵌入图片背景'),
    ('mindmap.relationship', 'src/mindmap/RelationshipEditor.tsx;src/mindmap/RelationsPanel.tsx;src/mindmap/workspace.ts', '导图关系', 'projectId/mapId/relationshipId/topicId', 3,
     'list:列出关系,create:新增关系,delete:删除关系,label:关系文字,style:关系样式,route:走线调整,endpoint_preview:端点预览,endpoint_commit:端点确认,endpoint_cancel:取消端点调整,reveal:折叠关系定位'),
    ('mindmap.view', 'src/mindmap/Canvas.tsx;src/mindmap/Outline.tsx;src/mindmap/workspace.ts', '导图视图', 'projectId/mapId/topicId', 3,
     'layout:三种布局,canvas:画布模式,outline:虚拟大纲模式,zoom:缩放,pan:平移,fit:适应窗口,center:定位中心,navigate_fold:临时导航展开,viewport:视口持久保存'),
    ('mindmap.clipboard', 'src/mindmap/clipboard.ts;src/mindmap/desktopClipboard.ts;src/mindmap/Workbench.tsx', '系统剪贴板', 'projectId/mapId/topicId/sessionId', 3,
     'copy:复制结构与文本,cut:确认写入后剪切,paste:读取与预检,confirm:确认外部文本或跨图复制,cancel:取消粘贴'),
    ('mindmap.search', 'src/mindmap/search.ts;src/mindmap/searchTools.ts;src/mindmap/MapSearch.tsx', '图内搜索', 'projectId/mapId/sessionId/requestId', 3,
     'open:打开搜索,query:文字与备注搜索,status:进度及分页,activate:原查询结果定位,cancel:取消扫描,retry:重试查询,close:退出临时展开'),
    ('mindmap.history', 'src/mindmap/versionHistory.ts;src/mindmap/versionHistoryTools.ts', '导图历史', 'projectId/mapId/revision/sessionId', 3,
     'open:历史列表,status:状态,preview:版本只读预览,request_restore:请求恢复,confirm:可信确认新 revision 恢复,cancel:取消读取,close:关闭预览,retry:原任务重试'),
    ('mindmap.file', 'src/mindmap/Workbench.tsx;src/mindmap/exportPlan.ts;src-tauri/src/mindmap_io.rs', '导图文件', 'projectId/mapId/taskId/fileGrant', 3,
     'import:源格式导入,export_source:完整源文件导出,export_png:PNG 导出,export_jpeg:JPEG 导出,export_webp:WebP 导出,export_svg:SVG 导出,export_pdf:PDF 分页导出,range:视觉范围选择,preview:固定场景预览,retry:原导出任务重试,cancel:取消文件操作'),
    ('asset', 'src/App.tsx;src/services/assetImporter.ts;src/repositories/libraryRepository.ts', '素材库', 'projectId/assetId/noteId', 4,
     'list:素材列表,import:流式导入,progress:真实导入进度,favorite:批量收藏,dismiss:忽略收件箱,attach:附加到笔记,read:读取受管源,open:系统打开来源,delete:批量回收,status:处理状态,retry:失败重试'),
    ('resource', 'src/DocumentResourceDialog.tsx;src/services/documentResources.ts;src-tauri/src/resource_files.rs', '笔记资源', 'projectId/noteId/assetId/fileGrant', 2,
     'select:选择文件,drop:真实系统拖放接收,prepare:预检与暂存,confirm:确认附加,insert:编辑器插入引用,read:受控读取,save_as:附件原生另存,verify:验证资源权限链,cancel:取消暂存,retry:原任务重试'),
    ('ai.provider', 'src/AnalysisReviewPanel.tsx;src/providers/;src-tauri/src/credentials.rs', 'Provider 配置', 'providerId/projectId', 4,
     'list:配置存在性,configure:安全配置流程,delete:移除配置,diagnose:连接诊断,models:模型配置'),
    ('ai.analysis', 'src/AnalysisReviewPanel.tsx;src/ai/pipeline.ts;src/ai/extraction.ts;src/repositories/aiRepository.ts', 'AI 提取任务', 'projectId/assetId/runId', 4,
     'preflight:上传范围预检,cost:费用说明,confirm:可信用户确认上传,start:启动分析,extract:文本提取,ocr:图片文字识别,transcribe:音频转写,status:真实阶段进度,cancel:请求取消,retry:失败重试,list:历史任务,read:结构结果读取,validate:严格 schema 校验,evidence:证据定位'),
    ('ai.review', 'src/AnalysisReviewPanel.tsx;src/ai/review.ts;src/repositories/aiRepository.ts', 'AI 人工审核', 'projectId/runId/itemId', 4,
     'list:待审核列表,accept:确认实体或关系,reject:拒绝,edit:编辑候选,undo:撤销审核,duplicates:重复建议审核,locate:定位来源'),
    ('knowledge', 'src/views/KnowledgeViews.tsx;src/repositories/explorerRepository.ts', '知识对象', 'projectId/entityId/relationId/evidenceId', 4,
     'list_entities:实体查询,read_entity:实体详情,create_entity:创建实体,rename_entity:重命名实体,delete_entity:删除实体,list_relations:关系列表,read_relation:关系详情,create_relation:创建关系,delete_relation:删除关系,evidence_entity:实体证据,evidence_relation:关系证据,evidence_source:来源证据,read_evidence:证据详情,source:来源定位,undo:领域撤销,redo:领域重做'),
    ('graph', 'src/views/KnowledgeViews.tsx;src/state/viewWorkspace.ts;src/repositories/explorerRepository.ts', '知识图谱', 'projectId/entityId', 4,
     'neighborhood:渐进邻域,filter:筛选,more_entities:实体分页,more_relations:关系分页,focus:聚焦实体,select:选择对象,layout:布局预览,apply_layout:明确应用布局,cancel_layout:取消布局'),
    ('projection', 'src/views/KnowledgeViews.tsx;src/repositories/explorerRepository.ts', '实体树投影', 'projectId/entityId', 4,
     'child:新建子实体,sibling:新建同级实体,layouts:读取布局,save_layout:持久布局,select:选择对象,fold:折叠投影'),
    ('timeline', 'src/views/TimelineView.tsx;src/repositories/explorerRepository.ts', '时间线', 'projectId/eventId', 4,
     'list:分页事件,filter:时间实体筛选,read:事件详情,create:创建事件,date:更新日期,select:选择事件,locate:来源定位,undo:时间线撤销,redo:时间线重做'),
    ('canvas', 'src/views/CanvasView.tsx;src/repositories/explorerRepository.ts', '知识画布', 'projectId/canvasId/nodeId/edgeId', 4,
     'list:画布列表,create:创建画布,sources:可用来源,list_nodes:节点查询,list_edges:边查询,add_node:来源节点新增,delete_node:删除节点,restore_node:恢复节点,add_edge:纯画布边或关系边,delete_edge:删除边,restore_edge:恢复边,move:手工位置,resize:尺寸,lock:锁定位置,collapse:折叠,color:颜色,group:分组,z_index:层级,viewport:视口,layout_preview:自动布局预览,layout_apply:明确应用布局,layout_cancel:取消布局,layout_retry:重试布局,undo:画布撤销,redo:画布重做'),
    ('file.markdown', 'src/MarkdownImportDialog.tsx;src/services/markdownImport.ts;src/DocumentExportDialog.tsx;src/services/documentExport.ts;src/services/markdownFormatExport.ts;src-tauri/src/mindmap_io.rs', '笔记导入导出', 'projectId/noteId/taskId/fileGrant', 2,
     'import_select:Markdown 批量选择,import_preflight:UTF8 与预算预检,import_commit:批量导入,import_progress:进度,import_cancel:取消导入,import_retry:原任务重试,export_select:选择目录,export_preflight:固定快照预检,export_issues:确认部分导出问题,export_source:原文导出,export_bundle:独立文档包,export_convert:转换格式导出,export_progress:导出状态,export_cancel:取消导出,export_retry:原任务重试'),
    ('backup', 'src/BackupPanel.tsx;src/services/documentBackup.ts;src/services/documentBackupTools.ts', 'v3 备份', 'workspace/operationId/fileGrant', 2,
     'status:备份任务状态,inspect:发现持久恢复任务,start_create:开始创建备份,start_restore:选择恢复包,preflight:恢复范围与预算,confirm:可信确认恢复独立副本,cancel:请求取消,retry:原任务重试,resume:继续已确认持久任务,release:释放已核实任务'),
    ('settings', 'src/workbench/SettingsDialog.tsx;src/editor/markdownSettings.ts;src/App.tsx', '设置', 'local-window', 2,
     'read:读取设置,theme:深浅主题,input_mode:输入通道,font:字体,font_size:字号,wrap:自动换行,width:编辑宽度,sync:分栏滚动同步,retry:保存失败重试'),
    ('system', 'src/lifecycle/closeWorkspace.ts;src/App.tsx;src-tauri/src/markdown_links.rs', '窗口与系统', 'local-window/systemGrant', 2,
     'sidebar:侧栏开关,inspector:检查器开关,tab:视图切换,external_link:授权后打开外链,close:有 flush 保护的正常关闭'),
    ('connection', 'src/application/connections.ts;src/application/ConnectionsPanel.tsx;src-tauri/src/external_connections.rs', '外部连接管理', 'principalId/projectId/objectId/operationId；native clientId 仅连接身份', 5,
     'start:本地启用,stop:停止并撤销,list:当前连接,grant:可信界面授权,revoke:撤销授权,config:实例专属接入配置,audit:有界元数据观察,operation_status:查询原操作结果,scope:查询有效范围,operation_list:持久任务分页,operation_retry:原固定任务重试,operation_cancel:取消原任务,operation_capacity:查询活动与永久身份容量,operation_maintenance:有界维护终态身份'),
]
WIRED = {'workbench.list': 'notes_list', 'workbench.search': 'notes_list', 'workbench.open': 'notes_open',
         'note.create': 'notes_create', 'note.read_saved': 'notes_read', 'note.read_draft': 'notes_read',
         'note.patch': 'notes_patch', 'note.save': 'notes_save', 'tiptap.markdown_copy': 'notes_markdown_copy', 'connection.operation_status': 'operations_get', 'connection.scope': 'scope_get', 'connection.operation_list': 'operations_list', 'connection.operation_retry': 'operations_retry', 'connection.operation_cancel': 'operations_cancel'}
WIRED.update({'connection.operation_capacity': 'operations_capacity', 'connection.operation_maintenance': 'operations_maintain', 'note.status': 'notes_state',
    **{f'mindmap.document.{key}': tool for key, tool in {'list':'mindmaps_list','filter':'mindmaps_list','create':'mindmaps_create','open':'mindmaps_open','rename':'mindmaps_edit','save':'mindmaps_save','status':'mindmaps_state','retry':'operations_retry'}.items()},
    **{f'mindmap.topic.{key}': 'mindmaps_edit' for key in ['child','sibling','delete','text','note','fold','unfold','move','delete_promote']},
    'mindmap.topic.read':'mindmaps_read', 'mindmap.view.layout':'mindmaps_edit',
    'file.markdown.export_source':'documents_export_source', 'mindmap.file.export_source':'documents_export_source'})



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
                tests='src/application/service.test.ts；src/application/operationRecovery.test.ts；src/application/connections.test.ts；src/editor/MarkdownInteractions.test.tsx；src-tauri/src/external_connections.rs' if tool else f'代码入口 {source}；既有验证见 docs/STATUS.md（不等于 MCP 验证）',
                hostEvidence=(('Codex app-server + 指定 Harness 插件真实运行时 + SDK/minimal 笔记业务；未测完整模型会话' if tool in ['notes_create', 'notes_open', 'notes_read', 'notes_patch', 'notes_save'] else
                    'Codex/Harness 原结果查询、终态重试与取消/确认续办子集；未提交保存重试等矩阵未齐' if tool in ['operations_get', 'operations_list', 'operations_retry', 'operations_cancel', 'scope_get', 'notes_markdown_copy'] else
                    'SDK/minimal 隔离 stdio 子集；Codex/Harness 此动作矩阵未齐') + '；见 docs/mcp/verification.md') if tool else '未完成此动作的跨进程 MCP 验收',
                status='partial' if tool else 'adapter_only' if adapter else 'missing',
                gap=('阶段 1 门槛未齐：完整模型会话、跨用户/远程、人工读屏及长期资源归因仍待验；非全功能完成' if tool else '缺统一 schema、授权与正式传输接入'), stage=str(stage)))
            if cid == 'file.markdown.export_convert':
                rows[-1]['gap'] = 'v1 documents_export_source 冻结为 .md/.mosaicmap，不能扩展旧枚举；桌面可信 UI 提供 HTML/RTF/TeX/MediaWiki/reST/Textile/OPML/DOCX/PDF/PNG/EPUB，ODT 未支持；PDF 为不可检索栅格页且受管/远程图片不自动读取。替代入口：Markdown 导出对话框；验收人：产品负责人；复查条件：独立版本化外部导出信封与授权/回执验收完成。详见 docs/verification/markdown-conversion-export.md。'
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
