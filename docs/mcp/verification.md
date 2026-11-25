# AI/MCP：实施与验证边界

> 入口导航。动作级覆盖以 [capabilities.csv](capabilities.csv) 为准；产品现状和发布阻断见 [STATUS](../STATUS.md)。

## 当前入口

- 能力矩阵：[capabilities.csv](capabilities.csv)。在仓库根运行 `python scripts/mcp-capabilities.py --check` 校验矩阵并查看当前动作总数及验证计数；历史轮次数字不作现状使用。
- 客户端接入与复现：[clients.md](clients.md)
- 业务闭环与真实会话边界：[verification.business.md](verification.business.md)
- 导航/书签能力：[quick-navigation.md](../verification/quick-navigation.md)

### 文档库新增动作覆盖缺口

| 动作 | 当前范围与替代 | 负责人／复查条件 |
|---|---|---|
| 定位项目文档的目录 | 本机可信 UI 按 projectId/noteId 查询并聚焦目录。MCP `notes_list` 可查询匹配 ID，`notes_open` 可按授权打开，但均不等于目录定位。 | 工作台与 MCP 维护者；独立版本的路径查询和导航授权分别验收，不授予隐式焦点控制。 |
| 项目文档搜索的窗口状态 | 本机 Ctrl+K、输入、清空及 Esc 控制当前窗口。MCP `notes_list` 以项目和关键词查询，`notes_open` 须有导航授权。两者都不驱动输入框、恢复焦点或进入 AI 审核搜索。 | 工作台与 MCP 维护者。窗口动作已有明确调用需求，且能验证窗口限定授权、撤销、焦点和输入法交互时复查。 |
| 项目目录视图及分支分页 | 本机切换、展开和分页；`notes_list` 仅能按项目查询，不提供分支游标或控制树焦点。 | 工作台与 MCP 维护者；有独立目录读取范围和窗口动作授权后复查，不扩展冻结 v1。 |
| 窄窗文档库抽屉 | 本机顶栏「显示导航」或搜索入口。`notes_list` 与经过导航授权的 `notes_open` 仍可查询和打开文档，不驱动抽屉或焦点。 | 工作台与 MCP 维护者；仅在提供明确的窗口级动作授权、撤销与焦点验收后复查。 |
| 在指定目录新建 | 本机「在此新建」与现有创建使用同一 `createSavedDocument`；`notes_create` v1 仍不接收 folderId，不算等价替代。 | 工作台与 MCP 维护者；补独立目标 schema、项目/目录授权、撤销权限、原回执重试及同步验证后复查。 |
- 源码标题／块折叠与正文详情展开状态都是当前窗口临时显示状态：不公开折叠命令、状态或通用远程按键；授权正文读取仍返回完整原文。若以后需要跨进程折叠或保存视图状态，先复核授权和契约，不据 UI 功能更新覆盖矩阵。

- W04 候选的筛选／焦点／选择和 W07 六点把手的拖动／转换都是窗口内操作，不开放远程按键或新工具；授权原文编辑继续走既有快照与 `notes_patch`，不更新冻结 v1。

- **2026-11-24 应用服务拆分复测**：隔离运行 `docs/audit/mcp-maintenance-20261124-182705/` 已核对 Markdown 原文与原操作回执；`mindmaps_open(topicId)` 打开了独立导图工作台，但大纲未显示指定主题选中。工作台进入时的 effect 仍会选中根主题。保留目标选中断言，本轮未到达后续导出、重开检查。

- **2026-11-24 导图主题定位修复**：工作台进入时仅在没有选区时选中根主题，保留 `mindmaps_open(topicId)` 指定的主题。隔离专项 `docs/audit/mcp-map-verified-20261124-190040/` 创建 44 项、重开 13 项通过；两阶段正常退出后的只读物理库核验均通过。Codex 仅验证工具发现，未运行真实模型。首轮操作检查通过后曾因脚本未取得退出码而中断；最终复跑保留进程句柄，仍要求真实退出码为 0。

## 历史轮次（数字不代表当前）

- 2026-10-29 可靠性增量：[baseline](verification.baseline.md)
- 2026-10-28 Markdown + 独立导图业务闭环：[business](verification.business.md)
- 2026-11-12 Drawnix 独立增量：[business](verification.business.md)
