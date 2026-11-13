def update_evidence(rows, tool, cid, prefix, key):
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
