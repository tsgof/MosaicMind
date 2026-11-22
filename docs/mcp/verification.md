# AI/MCP：实施与验证边界

> 入口导航。当前矩阵以 [capabilities.csv](capabilities.csv) 与 [STATUS](../STATUS.md) 为准；本文件只做分流。

## 当前入口

- 能力矩阵：[capabilities.csv](capabilities.csv)（当前总数见 STATUS，不在本页复制静态数字）
- 客户端接入与复现：[clients.md](clients.md)
- 业务闭环与真实会话边界：[verification.business.md](verification.business.md)
- 导航/书签能力：[quick-navigation.md](../verification/quick-navigation.md)
- W06 标题折叠是当前窗口临时显示状态：不公开折叠命令、状态或通用远程按键；授权正文读取仍返回完整原文。若以后需要跨进程折叠或保存视图状态，先复核授权和契约，不据 UI 功能更新覆盖矩阵。

- W04 候选的筛选／焦点／选择和 W07 六点把手的拖动／转换都是窗口内操作，不开放远程按键或新工具；授权原文编辑继续走既有快照与 `notes_patch`，不更新冻结 v1。

## 历史轮次（数字不代表当前）

- 2026-10-29 可靠性增量：[baseline](verification.baseline.md)
- 2026-10-28 Markdown + 独立导图业务闭环：[business](verification.business.md)
- 2026-11-12 Drawnix 独立增量：[business](verification.business.md)
