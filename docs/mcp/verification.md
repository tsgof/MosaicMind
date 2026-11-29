# AI/MCP：实施与验证边界

> 入口导航。动作级覆盖以 [capabilities.csv](capabilities.csv) 为准；产品现状和发布阻断见 [STATUS](../STATUS.md)。

## 当前入口

- 能力矩阵：[capabilities.csv](capabilities.csv)。在仓库根运行 `python scripts/mcp-capabilities.py --check` 校验矩阵并查看当前动作总数及验证计数；历史轮次数字不作现状使用。
- 客户端接入与复现：[clients.md](clients.md)
- 业务闭环与真实会话边界：[verification.business.md](verification.business.md)
- 导航/书签能力：[quick-navigation.md](../verification/quick-navigation.md)
- 七仙女图片预设目前从「页面与阅读」操作。`markdown_backdrop_v1` 继续提供外观查询、调整与重置，冻结输入仅处理已有图片和标量设置。外观模块维护者在设计支持稳定预设 ID 的独立版本时复查选择权限、回执及桌面一致性。
- 阅读增强 `markdown_reading_enhancement_v5` 支持细砂玻璃滑杆范围，需独立背景授权；旧描述符不扩展。[细砂玻璃专项](../verification/grain-glass.md)
- 枝状细条沿用 `markdown_navigation_v1` 查询、定位和书签操作，不把悬停或焦点暴露为动作。「快速导航样式」暂仅在页面与阅读 → 更多编辑选项切换：现有文档导航授权不包含持久化窗口偏好，也不扩展冻结 v1。负责人：工作台与 MCP 维护者；可独立验证设置读写授权、撤销、保存回执及界面同步时复查。

- 联动雷达与热力的专用预览／插入工具未开放；现用替代入口、权限边界、维护者和复查条件见[图表专项](../verification/markdown-table-matrix.md)。

- 表格地图导入、预览、插入尚无专用外部工具，AI 不得代确认网络或文件访问。替代与复查见[地图专项](../verification/markdown-table-map.md)。

### 文档库新增动作覆盖缺口

| 动作 | 当前范围与替代 | 负责人／复查条件 |
|---|---|---|
| 定位项目文档的目录 | 本机可信 UI 按 projectId/noteId 查询并聚焦目录。MCP `notes_list` 可查询匹配 ID，`notes_open` 可按授权打开，但均不等于目录定位。 | 工作台与 MCP 维护者；独立版本的路径查询和导航授权分别验收，不授予隐式焦点控制。 |
| 项目文档搜索的窗口状态 | 本机 Ctrl+K、输入、清空及 Esc 控制当前窗口。MCP `notes_list` 以项目和关键词查询，`notes_open` 须有导航授权。两者都不驱动输入框、恢复焦点或进入 AI 审核搜索。 | 工作台与 MCP 维护者。窗口动作已有明确调用需求，且能验证窗口限定授权、撤销、焦点和输入法交互时复查。 |
| 项目目录视图及分支分页 | 本机「目录视图」切换并记住项目偏好，展开与分页只作用于当前窗口；`notes_list` 可查项目文档，不读取或修改偏好，也不控制树焦点。 | 工作台与 MCP 维护者；独立目录读取范围、明确的本机偏好写入授权和窗口动作撤销可验收后复查，不扩展冻结 v1。 |
| 窄窗文档库抽屉 | 本机顶栏「显示导航」或搜索入口。`notes_list` 与经过导航授权的 `notes_open` 仍可查询和打开文档，不驱动抽屉或焦点。 | 工作台与 MCP 维护者；仅在提供明确的窗口级动作授权、撤销与焦点验收后复查。 |
| 在指定目录新建 | 本机「在此新建」与现有创建使用同一 `createSavedDocument`；`notes_create` v1 仍不接收 folderId，不算等价替代。 | 工作台与 MCP 维护者；补独立目标 schema、项目/目录授权、撤销权限、原回执重试及同步验证后复查。 |
| 连接、浏览和断开本地目录 | 仅隔离候选，常规 UI 与 AI/MCP 不开放。可通过系统资源管理器浏览，原件和副本使用工作台原单文件入口；不是目录连接的等价替代。 | 文件互操作与 MCP 维护者；先验收真实选择与撤销，再审查独立目录授权、访问范围和窗口一致性，不继承项目笔记授权。 |
| 本地目录文件行：打开原件、导入项目副本 | 仅隔离候选的可信主窗口，以当前项目、连接、浏览会话和不透明条目 ID 预检；原件与副本分别由用户确认。常规 UI 替代：文件菜单的单文件打开和 Markdown 导入。已落库副本只按原笔记作用域查询或编辑，不能反向访问磁盘源。 | 文件互操作与 MCP 维护者；独立文件主体、可撤销的目录与条目授权、人工确认及迟到结果和回执复核齐备后复查。现有 v1 工具、schema 和项目 Grant 不变。 |
- 源码标题／块折叠与正文详情展开状态都是当前窗口临时显示状态：不公开折叠命令、状态或通用远程按键；授权正文读取仍返回完整原文。若以后需要跨进程折叠或保存视图状态，先复核授权和契约，不据 UI 功能更新覆盖矩阵。

- [整行选择](../verification/markdown-shortcuts.md#整行选择)只更新本机编辑选区，外部 AI 不读取或控制选区。替代入口：在授权快照上确定行范围，需要写时提交明确 `notes_patch`。负责人：编辑器与 MCP 维护者；独立窗口选区授权、焦点和撤销可以验证且有调用需求时复查。

- [按行拆分光标](../verification/markdown-split-line-cursors.md)、[鼠标多选区](../verification/markdown-mouse-selections.md)和[连续选中同文](../verification/markdown-next-occurrence.md)只改变本机选区，不开放远程选区、手势或按键。明确的多位置正文编辑可在授权快照上一次提交 `notes_patch`。负责人：编辑器与 MCP 维护者；有明确需求并能独立验证窗口级授权、焦点和多选区生命周期时复查。
- [源码跳行](../verification/markdown-go-to-line.md)只移动本机光标。授权调用者可用 `notes_state` 读取快照并计算行位置，`notes_open` 只能打开文档，不能驱动跳行或面板焦点。负责人：编辑器与 MCP 维护者；在有明确导航调用需求、并可验收窗口授权及修订绑定时复查。
- [重复查找](../verification/markdown-source-search.md#2026-11-27-重复查找)只移动本机选区，或在无查询词时聚焦现有浮层；授权调用者用 `markdown_search_v1` 查询自己提供的模式，不读取窗口查询历史、不控制光标。负责人：编辑器与 MCP 维护者；存在跨进程导航需求并可独立验收窗口授权、焦点及会话版本绑定时复查。工具、权限和 schema 不变。
- [分栏对应块高亮](../verification/markdown-preview-source-highlight.md)随本机源码主光标显示，不暴露临时高亮或远程选区。授权调用者可从 `notes_state` 的固定快照定位正文；负责人为编辑器与 MCP 维护者，有明确窗口级导航需求并可验收授权和修订绑定时复查。

- [内置行操作快捷键](../verification/markdown-shortcuts.md#内置行操作快捷键)只为已有编辑动作增加本机键位，不开放远程按键或专用行工具；授权 AI 可用固定 `notes_state`/`notes_patch` 得到同一正文结果，不读取本机键位或选区。负责人：编辑器与 MCP 维护者；有明确独立行命令需求，且对象、快照、范围与撤销验收齐备时复查。
- [插入链接模板](../verification/markdown-shortcuts.md#插入链接模板)的按键和选区是本机窗口交互；可在授权固定快照上用 `notes_patch` 写入同一链接模板，既有链接工具及冻结格式契约不变。负责人：编辑器与 MCP 维护者；出现远程模板动作需求并能单独验收对象、修订、权限和撤销时复查。

- W04 候选的筛选／焦点／选择和 W07 六点把手的拖动／转换都是窗口内操作，不开放远程按键或新工具；授权原文编辑继续走既有快照与 `notes_patch`，不更新冻结 v1。

- **2026-11-24 应用服务拆分复测**：隔离运行 `docs/audit/mcp-maintenance-20261124-182705/` 已核对 Markdown 原文与原操作回执；`mindmaps_open(topicId)` 打开了独立导图工作台，但大纲未显示指定主题选中。工作台进入时的 effect 仍会选中根主题。保留目标选中断言，本轮未到达后续导出、重开检查。

- **2026-11-24 导图主题定位修复**：工作台进入时仅在没有选区时选中根主题，保留 `mindmaps_open(topicId)` 指定的主题。隔离专项 `docs/audit/mcp-map-verified-20261124-190040/` 创建 44 项、重开 13 项通过；两阶段正常退出后的只读物理库核验均通过。Codex 仅验证工具发现，未运行真实模型。首轮操作检查通过后曾因脚本未取得退出码而中断；最终复跑保留进程句柄，仍要求真实退出码为 0。

## 历史轮次（数字不代表当前）

- 2026-10-29 可靠性增量：[baseline](verification.baseline.md)
- 2026-10-28 Markdown + 独立导图业务闭环：[business](verification.business.md)
- 2026-11-12 Drawnix 独立增量：[business](verification.business.md)
