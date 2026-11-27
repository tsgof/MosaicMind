def update_evidence(rows, tool, cid, prefix, key):
    if cid in {'note.body_tabs.create', 'note.body_columns.create', 'note.body_timeline.create'}:
        columns = cid == 'note.body_columns.create'
        if cid == 'note.body_timeline.create':
            command, kind, syntax = 'body-timeline', 'bodyTimeline', '时间线'
            tests = 'src/services/cherryTimeline.test.ts；scripts/check-markdown-body-timeline.mjs'
        else:
            command = 'body-columns' if columns else 'body-tabs'
            kind = 'bodyColumns' if columns else 'bodyTabs'
            tests = 'src/services/cherryColumns.test.ts；scripts/check-markdown-body-columns.mjs' if columns else 'src/editor/markdownTabsInsert.test.ts；scripts/check-markdown-tabs-insert.mjs'
            syntax = '多列' if columns else '选项卡'
        rows[-1].update(command=f'local:markdown-writing-{command}', inputSchema=f'内部类型化 {kind} 命令；尚无独立对外 schema',
            outputSchema='本机选区事务；尚无独立对外结果', permission='UI 可写；替代 notes_patch 仍需 edit 与固定草稿范围',
            confirmation='单一选区；只读或组合输入不写入', session='仅活动编辑器', async_cancel_retry='同步命令无后台任务',
            concurrency_undo='原编辑器单次隔离撤销；不改原选区文字', tests=tests,
            hostEvidence='隔离浏览器标准和兼容输入已验；无跨进程工具',
            gap=f'本轮仅提供宿主插入入口；替代：已授权的 notes_patch 写入合法{syntax}语法。负责人／验收人：产品负责人；复查条件：明确远程模板用例后提供独立固定快照命令并完成授权／回执验收。')
    if cid == 'note.front_matter.edit':
        rows[-1].update(command='local:markdown-yaml-field-editor', inputSchema='内部分栏快照及类型化字段计划；无独立对外 schema',
            outputSchema='本机校验及单字段补丁；未开放 MCP 结果', permission='UI 可写；替代 notes_patch 需 edit 与固定草稿范围',
            confirmation='显式应用单字段；只读、组合输入或快照失效不写入', session='仅活动 Markdown 分栏会话',
            concurrency_undo='compare session/version/source；单次正文事务', tests='src/application/markdownMetadataEdit.test.ts；scripts/check-markdown-metadata-fields.mjs',
            hostEvidence='Edge 标准及兼容输入；未作为 MCP 独立能力验证',
            gap='限定本机字段面板；替代：已授权客户端按 notes_patch 写受限原文片段。负责人／验收人：产品负责人；明确远程字段用例后复查独立协议与固定快照授权。')
    if cid == 'history.note.diff':
        rows[-1].update(entry='src/NoteHistoryPanel.tsx;src/NoteHistoryDiff.tsx;src/services/noteHistoryLines.ts;src/services/noteHistory.ts',
            permission='沿本机笔记历史；不扩大外部历史或草稿权限', confirmation='用户选择历史版本及点击时的比较对象',
            concurrency_undo='只读快照、版本变化提示显式重捕获；不写正文、历史或撤销',
            tests='src/services/noteHistoryLines.test.ts；scripts/check-cherry-history-upstream.mjs；scripts/check-markdown-history-diff-desktop.mjs',
            hostEvidence='见 docs/verification/markdown-history-diff.md；本机表现不算 MCP 工具覆盖',
            gap='逐行和精确字符差异为已有本机比较的显示改动；替代入口：文档历史面板；外部只能读取 notes_read 已授权的原文范围，不附加历史访问。验收人：产品负责人；复查条件：独立版本历史读取授权、输出限额和跨进程隔离验收。')
    if tool == 'markdown_reading_preset_v1':
        rows[-1].update(inputSchema='src/application/markdownReadingPresetTool.ts:readingPresetTool.input', outputSchema='src/application/markdownReadingPresetTool.ts:readingPresetTool.output',
            permission='独立背景授权，原主体及 generation', confirmation='可信连接面板授权，无正文访问或外发',
            async_cancel_retry='提交前取消，原 operationId 回执，失败后显式 retry',
            concurrency_undo='共享外观 sessionId 和 expectedVersion，UI 共用类型化处理函数，无正文写入',
            tests='src/application/markdownReadingPresetTool.test.ts；scripts/check-ui-workbench.mjs',
            hostEvidence='独立 MCP 协议会话和浏览器合成工作台，真实模型会话待验',
            gap='partial：重启恢复外观和恢复快照，跨重启无原窗口回执。验收人：产品负责人。复查条件：完整模型会话与 Windows 存储故障实测。')
    if prefix == 'workbench.local_view':
        alternative = {'focus': '命令面板中的专注写作命令', 'palette': '命令面板快捷键及既有 notes_open、markdown_navigation_v1 和导出工具',
                       'section_path': '细条定位卡及 markdown_navigation_v1 标题查询和跳转',
                       'mobile_preview': '分栏或阅读右侧移动端预览按钮；正文可用已授权的 notes_read',
                       'writing_assist': '源码或分栏空行工具栏与围栏候选；显式格式和原文修改使用 markdown_format_v1 或 notes_patch',
                       'typewriter': '现有外观设置中的打字机模式开关；正文授权保持原样',
                       'line_focus': '外观设置中的聚焦当前行开关；正文授权保持原样',
                       'writing_shortcuts': 'Markdown 工具栏快捷键设置；正文格式可用独立授权的 markdown_format_v1'}[key]
        rows[-1].update(command='窗口本地交互', permission='可信本地窗口内交互', confirmation='由当前用户直接操作',
            gap=f'本地例外：只管理窗口展示、搜索或焦点。替代入口：{alternative}。验收人：产品负责人。复查条件：出现远程视图控制需求且窗口授权、IME 与焦点保护有验收。')
        if key == 'mobile_preview':
            rows[-1].update(status='system_limited', entry='src/editor/cherry/CherryPreviewPane.tsx;src/editor/cherry/useMobilePreview.ts',
                concurrency_undo='当前文档会话的本机显示状态；不写设置、正文、保存或撤销', tests='scripts/check-markdown-mobile-preview.mjs；scripts/check-markdown-mobile-preview-desktop.mjs',
                hostEvidence='见 docs/verification/markdown-mobile-preview.md；不算 MCP 工具覆盖')
        if key == 'writing_assist':
            rows[-1].update(status='system_limited', entry='src/editor/cherry/MarkdownWritingAssist.tsx;src/editor/cherry/writingAssistTarget.ts',
                concurrency_undo='临时候选绑定当前草稿、编辑器与选区；只在显式选择后写入，沿原正文事务一次撤销',
                tests='scripts/check-cherry-writing-assist-host.mjs；scripts/check-markdown-writing-assist-desktop.mjs',
                hostEvidence='见 docs/verification/markdown-writing-assist-w04.md；不算 MCP 工具覆盖')
        if key == 'typewriter':
            rows[-1].update(status='system_limited', entry='src/editor/cherry/useMarkdownTypewriter.ts;src/editor/cherry/MarkdownEditorSettings.tsx',
                concurrency_undo='本机个人偏好；滚动不改正文、选区、保存版本或撤销',
                tests='scripts/check-markdown-typewriter.mjs；scripts/check-markdown-typewriter-desktop.mjs',
                hostEvidence='见 docs/verification/markdown-typewriter-w05.md；不算 MCP 工具覆盖')
        if key == 'line_focus':
            rows[-1].update(status='system_limited', entry='src/editor/cherry/useMarkdownLineFocus.ts;src/editor/cherry/MarkdownEditorSettings.tsx',
                concurrency_undo='本机个人外观偏好；只改变正文绘制，不改正文、选区、滚动、保存版本或撤销',
                tests='scripts/check-markdown-line-focus.mjs；src/editor/markdownSettings.test.ts',
                hostEvidence='见 docs/verification/markdown-line-focus.md；不算 MCP 工具覆盖')
        if key == 'writing_shortcuts':
            rows[-1].update(status='system_limited', entry='src/editor/cherry/MarkdownShortcutHelp.tsx;src/editor/cherry/writingShortcutKeymap.ts',
                concurrency_undo='绑定与总开关是本机个人偏好；候选不写正文，执行复用格式事务，不绕过只读、选区、组合输入或撤销',
                tests='scripts/check-markdown-shortcuts.mjs；scripts/check-markdown-shortcuts-desktop.mjs；src/editor/markdownShortcutSettings.test.ts',
                hostEvidence='见 docs/verification/markdown-shortcuts.md；不算 MCP 工具覆盖')
    if tool == 'image_theme_v1':
        rows[-1].update(inputSchema='src/application/imageThemeTool.ts:imageThemeTool.input', outputSchema='src/application/imageThemeTool.ts:imageThemeTool.output',
            permission='独立背景授权；原主体/generation；不外发、不读取正文或暴露图片', confirmation='可信连接面板明确授予背景范围；系统选图由用户确认',
            async_cancel_retry='提交前取消、原operationId回执；计算有代次/取消/重算；失败保留草稿与旧配色；重启只恢复设置',
            concurrency_undo='sessionId/expectedVersion CAS；UI/AI/MCP共用类型化handler；显示层不进入正文撤销',
            tests='src/theme/*.test.ts；src/application/imageThemeTool.test.ts；scripts/check-image-theme.mjs',
            hostEvidence='浏览器/桌面及真实SDK验收边界见docs/verification/image-theme-integration.md',
            gap='partial：数学/Mermaid、旧富文本/独立画布/系统窗口/导出保留原色；未支持材质有查询诊断。验收人：用户；复查条件：各渲染器适配与人工IME/DPI/读屏、真实模型会话验收。')
    if tool == 'markdown_glass_clarity_v1':
        rows[-1].update(inputSchema='src/application/markdownGlassClarityTool.ts:markdownGlassClarityTool.input', outputSchema='src/application/markdownGlassClarityTool.ts:markdownGlassClarityTool.output',
            permission='独立背景授权；原主体/generation；不读取正文或外发图片', confirmation='可信连接面板授予背景范围',
            async_cancel_retry='提交前取消；原operationId回执；保存失败显式retry；重启恢复设置，新session查询',
            concurrency_undo='原设置sessionId/expectedVersion CAS；UI/AI/MCP共用handler；不进入正文撤销',
            tests='src/application/markdownGlassClarityTool.test.ts；scripts/glass-clarity-cases.mjs',
            hostEvidence='真实编辑器像素与独立桌面范围见docs/verification/adaptive-glass.md',
            gap='partial：真实模型/人工IME及系统故障待验；无跨重载任务恢复；无图时参数保留但不绘制背景细节。')
    if tool == 'markdown_reading_enhancement_v3':
        rows[-1].update(inputSchema='src/application/markdownReadingEnhancementV3.ts:markdownReadingEnhancementV3.input', outputSchema='src/application/markdownReadingEnhancementV3.ts:markdownReadingEnhancementV3.output',
            permission='独立背景授权及原主体/generation；图片只在本地取色，不向工具提供图片/路径/正文', confirmation='可信连接面板授权；本地选图由用户确认',
            async_cancel_retry='提交前取消；保存开始不假回滚；128个本窗口原回执；失败显式retry；重启恢复设置但原session失效',
            concurrency_undo='sessionId/expectedVersion CAS；UI/内部AI/MCP共用类型化修改；派生材质不保存，不进入正文撤销',
            tests='src/application/markdownReadingEnhancementV3.test.ts；src/editor/glass/glass.test.ts；scripts/check-adaptive-glass.mjs；scripts/check-glass-desktop.mjs',
            hostEvidence='浏览器/隔离桌面/SDK实测范围见 docs/verification/adaptive-glass.md；独立实验不作产品通过证据',
            gap='partial：真实模型会话、真人IME候选窗/读屏/物理DPI与OS保存故障待人工验证。无跨重载任务恢复；玻璃清晰度通过独立markdown_glass_clarity_v1调节。旧v1/v2冻结，玻璃时返回既有conflict/null；旧原回执仍可查询。')
    if tool == 'markdown_color_v1':
        rows[-1].update(inputSchema='src/application/markdownColorTool.ts:markdownColorTool.input', outputSchema='src/application/markdownColorTool.ts:markdownColorTool.output',
            permission='edit；继承 notes_patch 原主体/对象/会话/version、IME 与恢复保护', tests='src/application/service.test.ts；src/editor/cherry/cherryFormatting.test.tsx；scripts/check-markdown-appearance.mjs',
            hostEvidence='隔离浏览器与领域/协议验证；真实模型跨进程待验', gap='独立新版本工具；原 markdown_format_v1 与 23 个 legacy v1 描述符不变；完整模型会话待验。')
    if tool == 'markdown_backdrop_v1':
        rows[-1].update(inputSchema='src/application/markdownBackdropTool.ts:markdownBackdropTool.input', outputSchema='src/application/markdownBackdropTool.ts:markdownBackdropTool.output',
            permission='可信连接面板独立背景授权；笔记 read/edit 不授予背景权限；断连/撤权立即失效',
            async_cancel_retry='短设置事务；提交前取消；开始保存不假回滚；同 operationId 返回原结果，保存失败用新 retry 操作；同 renderer 最多128身份，重载后 sessionId 失效',
            concurrency_undo='sessionId/expectedVersion CAS；返回固定已应用参数及真实保存回执；不写正文，不进入正文撤销',
            tests='src/application/markdownBackdropTool.test.ts；src/repositories/coreRepository.test.ts；scripts/check-markdown-appearance.mjs',
            hostEvidence='隔离浏览器、SQLite 回读与协议测试；真实模型跨进程待验', gap='仅有界本机窗口设置，不返回图片/名称/路径；无跨重载任务恢复；完整模型与正式桌面验收待验。')
    if tool == 'markdown_text_appearance_v1':
        rows[-1].update(inputSchema='src/application/markdownTextAppearanceTool.ts:markdownTextAppearanceTool.input', outputSchema='src/application/markdownTextAppearanceTool.ts:markdownTextAppearanceTool.output',
            permission='独立文字外观授权；不借用背景或笔记权限；不改正文', confirmation='可信界面单独授予；默认关闭',
            async_cancel_retry='提交前取消；保存开始不假回滚；同 operationId 返回原回执，保存失败显式 retry；同 renderer 最多128身份',
            concurrency_undo='sessionId/expectedVersion CAS；固定设置保存回执；默认外观不进入正文撤销',
            tests='src/application/markdownTextAppearanceTool.test.ts；src/repositories/coreRepository.test.ts；scripts/check-appearance-desktop.mjs',
            hostEvidence='合成桌面 UI 与协议测试；完整模型跨进程待验', gap='只操作本机默认正文颜色；无跨重载任务恢复；真实模型授权会话待验。')
    if cid == 'settings.backdrop.import':
        rows[-1]['gap'] = '系统人工限制：只允许用户本地文件选择器选图，AI 不读取任意路径/图片，不代替用户选择。替代入口：文字与背景→背景→选择本地图片；验收人：产品负责人；复查条件：独立文件选择确认与窄原生文件授权设计验收。'
    if tool == 'markdown_reading_plate_v1':
        rows[-1].update(inputSchema='src/application/markdownReadingPlateTool.ts:markdownReadingPlateTool.input', outputSchema='src/application/markdownReadingPlateTool.ts:markdownReadingPlateTool.output',
            permission='连接面板独立背景与阅读底板授权；笔记权限不足；断连撤权失效', confirmation='可信 UI 授予背景范围；默认关闭',
            async_cancel_retry='提交前取消；开始保存不假回滚；同 operationId 返回原回执；失败显式 retry；同窗口128身份',
            concurrency_undo='sessionId/expectedVersion CAS；UI 与 MCP 共用类型化修改；不写正文，不进入正文撤销',
            tests='src/application/markdownReadingPlateTool.test.ts；src/repositories/coreRepository.test.ts；scripts/check-reading-plate.mjs',
            hostEvidence='协议/SQLite/隔离浏览器验收；真实模型跨进程待验', gap='无跨重载操作恢复；真实模型完整会话待验；不暴露文件权限或图片数据。')
    if tool == 'markdown_text_halo_v1':
        rows[-1].update(inputSchema='src/application/markdownTextHaloTool.ts:markdownTextHaloTool.input', outputSchema='src/application/markdownTextHaloTool.ts:markdownTextHaloTool.output',
            permission='连接面板独立背景与阅读辅助授权；笔记权限不足；断连撤权失效', confirmation='可信 UI 授予背景范围；默认关闭',
            async_cancel_retry='提交前取消；开始保存不假回滚；同 operationId 返回原回执；失败显式 retry；同窗口128身份',
            concurrency_undo='sessionId/expectedVersion CAS；与底板共用回执执行器；UI 与 MCP 共用类型化修改；不写正文或撤销链',
            tests='src/application/markdownTextHaloTool.test.ts；src/repositories/coreRepository.test.ts；scripts/check-text-halo.mjs',
            hostEvidence='协议/SQLite/隔离浏览器验收；真实模型跨进程待验', gap='无跨重载操作恢复；真实模型完整会话待验；仅字形衬色模糊，不是图片局部高斯模糊。')
    if tool == 'markdown_reading_enhancement_v2':
        rows[-1].update(inputSchema='src/application/markdownReadingEnhancementTool.ts:markdownReadingEnhancementTool.input', outputSchema='src/application/markdownReadingEnhancementTool.ts:markdownReadingEnhancementTool.output',
            permission='独立背景授权；沿原主体/generation；不读图片/路径或正文', confirmation='可信连接面板授予；AI不能代选图片',
            async_cancel_retry='提交前取消；保存开始不假回滚；稳定原回执；失败显式retry；窗口128身份；重载后需新查询',
            concurrency_undo='sessionId/expectedVersion CAS；唯一模式；参数修改与模式切换分离；不进入正文撤销',
            tests='src/application/markdownReadingEnhancementTool.test.ts；scripts/check-reading-enhancement.mjs；scripts/check-appearance-desktop.mjs',
            hostEvidence='合成协议与隔离浏览器/WebView2像素；完整模型会话待验', gap='仅窗口外观；无跨重载任务恢复；真实模型与人工IME/读屏仍待验。旧v1描述符冻结；tone显式启停映射到唯一模式，旧全局blur/tint只保留。')
    if prefix == 'backup':
        rows[-1].update(gap='既有workspace_backup v1 schema冻结；v4白板计数使用workspace_backup_v2独立适配器，尚未注册外部传输。文件选择与恢复须人工确认。替代入口：可信备份界面；验收人：产品负责人；复查条件：独立v2外部授权/确认续办/故障矩阵验收。', hostEvidence='原生110测试含v4真实资源往返；v1冻结/v2适配器单测；不等于外部备份MCP验收')
    if prefix == 'whiteboard':
        rows[-1].update(inputSchema='src/whiteboard/tool.ts:boardToolInput', outputSchema='src/whiteboard/tool.ts:boardToolOutput',
            permission='独立白板授权；项目/对象/动作；草稿读取另授予；不继承旧v1范围', confirmation='打开关闭/删除/文件须可信UI确认续办；系统选图由用户操作',
            async_cancel_retry='持久固定请求与原回执；提交前取消；同步引擎计算不能中断；未知草稿效果不重放；原任务查询/重试',
            concurrency_undo='活动文档/session/localVersion/revision；一次批量一次宿主撤销；检查点与AI效果回执同原生事务',
            tests='src/whiteboard/whiteboard.test.ts；src-tauri/src/whiteboard_tests.rs；scripts/check-whiteboard-browser.mjs；scripts/check-whiteboard-desktop.mjs',
            hostEvidence='见 docs/verification/whiteboards.md 与隔离桌面 results.json；只有通过项算证据；完整模型/人工IME待验',
            gap='partial：完整真实模型与系统IME/读屏、跨崩溃文件发布、完整故障矩阵待验；不得标全功能完成。')
        if key == 'image_select':
            rows[-1].update(command='system:whiteboard.image_select', mcpTool='人工系统入口', status='missing', gap='系统文件选择须用户明确确认；AI仅引用已获白板资源授权ID。替代入口：添加图片；验收人：产品负责人；复查条件：独立可续办文件授权专项验收。')
