def update_markdown_object_evidence(row, tool, cid):
    if tool in ['markdown_link_v1', 'markdown_links_v1']:
        symbol = 'markdownLinkQueryTool' if tool == 'markdown_links_v1' else 'markdownLinkTool'
        row.update(inputSchema=f'src/application/markdownLinkTool.ts:{symbol}.input', outputSchema=f'src/application/markdownLinkTool.ts:{symbol}.output',
            permission='固定活动草稿需 read + draft_read；修改另需 edit；不访问网络和剪贴板',
            concurrency_undo='固定原文/范围/sessionId/localVersion/revision；notes_patch 原 operationId 回执及一次撤销',
            tests='src/application/markdownLinkActions.test.ts；src/application/markdownLinkTool.test.ts；scripts/check-markdown-object-actions.mjs',
            hostEvidence='领域、进程内 JSON-RPC 及隔离浏览器合成会话；见 docs/verification/markdown-object-actions.md',
            gap='partial：仅单行 HTTP(S) 行内链接；创建沿 markdown_format_v1 / notes_patch；自动、引用及歧义写入保留源码。完整模型与人工验收待补。')
    local = {
        'note.link_object.copy': ('系统剪贴板写入仅由用户触发', 'UI 复制链接或授权 markdown_links_v1 返回地址', '独立剪贴板写授权和可信确认验收'),
        'note.link_object.open': ('用户明确触发才交给系统浏览器；工具不访问外链', 'UI 激活链接或授权 markdown_links_v1 返回地址', '独立外链操作授权及可信确认验收'),
        'note.reading_ui.copy_code': ('系统剪贴板写入仅由用户触发', '代码块复制按钮或授权 notes_read 读取原文', '独立剪贴板写授权和可信确认验收'),
        'note.reading_ui.find': ('本地只读窗口高亮和焦点状态，不对外开放', '阅读查找或授权 notes_read 查询固定正文', '版本化视图查询/控制授权验收'),
        'note.reading_ui.split_ratio': ('本地窗口展示状态，不对外开放', '分栏中线键盘/拖动或 Markdown 外观设置', '版本化视图查询/控制授权验收'),
    }.get(cid)
    if local:
        reason, fallback, revisit = local
        row.update(command='无外部命令', status='system_limited', confirmation='可信用户主动操作',
            gap=f'{reason}；替代入口：{fallback}；验收人：产品负责人；复查条件：{revisit}。')
