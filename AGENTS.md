# 开发约定

- 先读 README.md 与 docs/STATUS.md；按任务查 docs/DEVELOPMENT.md、CONTRACTS.md、PRODUCT.md。以当前代码和可运行测试为事实来源，不扫描历史归档。
- 在不影响开发效果的前提下尽可能减少 token 消耗：只读任务所需上下文，精简文档与回复，避免重复读取和冗余展开；不因此牺牲正确性、类型/测试质量或功能完整性。
- 在现有代码上增量修改，保留未提交工作，不擅自删除功能、降低类型或测试质量。仅在用户要求时提交或发布。
- Markdown 的 content.source 是正文唯一权威；禁止整篇 AST stringify 改写原文。旧 TipTap 文档保持可读写，不静默转换。编辑器实例、选区、滚动与撤销历史应跨模式保持；保护真实 IME composition。
- 保存使用固定快照、operationId/request/expectedRevision 和原始回执；unknown/conflict/recoveryHold 不丢草稿，不采纳其他写入者的 revision。详见 CONTRACTS。
- 数据经 Repository/原生事务访问；迁移 0001–0015 不可修改，后续追加并注册。AI 上传须用户明确确认范围，结构输出须 schema 校验、可审阅撤销、来源可追溯；密钥只进系统凭据库。
- 桌面测试须独立 appId 和合成数据。写入或结束进程前核实 PID、EXE、StartTime、应用身份及存储路径；不得用真实库、现用安装或默认应用做破坏性测试。
- 功能变更运行适当类型、lint、测试、构建及原生检查。
- 原始日志、截图、数据库夹具、源码快照写入已忽略的 docs/audit/，只提交精简结论及必要复现材料。不得把可执行 *.test.ts(x) 副本当作审计快照纳入测试搜索。
- 不创建假按钮/假进度；长任务提供真实状态、错误和重试；支持主题、键盘、焦点及响应布局。AI 不能静默覆盖用户内容。
