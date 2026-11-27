from mcp_capability_groups_knowledge import GROUPS

TOOL = 'markdown_reading_enhancement_v5'
ENTRY = 'src/application/markdownReadingEnhancementV5.ts'
KNOWLEDGE = GROUPS + [
    ('settings.grain_glass', 'src/editor/glass/grain.ts;' + ENTRY, 'Markdown 细砂玻璃', 'local-window/sessionId/version/operationId', 2,
     'get:读取完整阅读增强和采样核,change_mode:切换互斥材质,kernel:调整 3×3 至 15×15 采样核,reset:关闭阅读增强,retry:重试保存'),
]

def configure_grain(wired):
    wired.update({f'settings.grain_glass.{key}': TOOL for key in ['get', 'change_mode', 'kernel', 'reset', 'retry']})

def grain_evidence(row, tool):
    if tool != TOOL:
        return
    row.update(inputSchema=ENTRY + ':markdownReadingEnhancementV5.input', outputSchema=ENTRY + ':markdownReadingEnhancementV5.output',
        permission='独立 Markdown 背景授权；原主体与 generation；不返回图片、路径或正文',
        async_cancel_retry='提交前可取消；已开始保存不假回滚；原操作回执；失败显式 retry',
        concurrency_undo='设置 sessionId/expectedVersion CAS；同 ID 不改参数；不进入正文撤销',
        tests='src/application/markdownReadingEnhancementV5.test.ts；src/editor/glass/grain.test.ts；scripts/glass-grain-cases.mjs',
        hostEvidence='docs/verification/grain-glass.md', gap='跨进程 SDK、真实模型、物理 DPI、读屏与长时阅读舒适度按专项分别记录。')
