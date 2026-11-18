# 开发约定

- 先读 README.md 与 docs/STATUS.md；按任务查 docs/DEVELOPMENT.md、CONTRACTS.md、PRODUCT.md。以当前代码和可运行测试为事实来源，不扫描历史归档。
- 在不影响开发效果的前提下尽可能减少 token 消耗：只读任务所需上下文，精简文档与回复，避免重复读取和冗余展开；不因此牺牲正确性、类型/测试质量或功能完整性。
- 在现有代码上增量修改，保留未提交工作，不擅自删除功能、降低类型或测试质量。仅在用户要求时提交或发布。
- 写新函数或业务规则前先搜索项目，复用已有实现；不同业务边界不因代码相似而合并。
- 新增或修改的手写源码、测试与文档单文件不得超过 20,000 字节（UTF-8 字节数，非字符数）；接近上限时提前按职责拆分，避免写完后才被提交钩子拒绝，不通过压缩代码、删减功能或扩大豁免绕过限制。提交被文件大小钩子拒绝时，按报错按功能拆分、重新暂存后再提交；安装、阈值与豁免见 [开发指南](docs/DEVELOPMENT.md#提交前文件大小检查)。
- 积极借鉴 GitHub 上开源、商业可用的项目，不重复造轮子，而是借鉴、升级与组合已有轮子：选型优先复用成熟实现，先确认许可证与商业分发兼容并记录来源/版本，在其上做适配、增强与组合；仅在没有合适轮子时自研，并说明理由与替代方案。
- Markdown 的 content.source 是正文唯一权威；禁止整篇 AST stringify 改写原文。旧 TipTap 文档保持可读写，不静默转换。编辑器实例、选区、滚动与撤销历史应跨模式保持；保护真实 IME composition。
- 保存使用固定快照、operationId/request/expectedRevision 和原始回执；unknown/conflict/recoveryHold 不丢草稿，不采纳其他写入者的 revision。详见 CONTRACTS。
- 数据经 Repository/原生事务访问；已应用迁移 0001–0022 不可修改，后续追加 0023+ 并注册。AI 上传须用户明确确认范围，结构输出须 schema 校验、可审阅撤销、来源可追溯；密钥只进系统凭据库。
- 桌面测试须独立 appId 和合成数据。写入或结束进程前核实 PID、EXE、StartTime、应用身份及存储路径；不得用真实库、现用安装或默认应用做破坏性测试。
- 功能变更运行适当类型、lint、测试、构建及原生检查。
- 原始日志、截图、数据库夹具、源码快照写入已忽略的 docs/audit/，只提交精简结论及必要复现材料。不得把可执行 *.test.ts(x) 副本当作审计快照纳入测试搜索。
- 不创建假按钮/假进度；长任务提供真实状态、错误和重试；支持主题、键盘、焦点及响应布局。AI 不能静默覆盖用户内容。

| 回归规则 | 验证入口 |
|---|---|
| 工作台专注写作不重挂编辑器；细条同名标题按路径跳转；预设恢复原外观；命令执行不绕过保存／导出确认 | [工作台 UI 专项](docs/verification/ui-workbench.md)；`node scripts/check-ui-workbench.mjs` + 独立桌面 `scripts/run-glass-desktop.ps1 -Workbench` |
| 字形采样来自可见标题与正文，柔光不滤文字；分栏焦点仅改变分隔线前景 | `node scripts/check-adaptive-glass.mjs --quick`；`--glyph-negative-control`（字形模糊）及 `--spacing-only --split-focus-negative-control`（移除焦点）必须各命中对应断言 |
| 标题输入时预览更新状态不得换行推移正文；保持窗格、滚动、玻璃、编辑器与焦点稳定 | `node scripts/check-heading-input.mjs`；`--negative-control` 恢复旧状态宽度后必须失败 |
| 侧栏36px靠左、细条固定左端只向右延长、图标贴顶部、滑条2px；超高连续滚动能到末段，不移动正文或分页 | `scripts/check-quick-navigation.mjs --rail-layout-only` + 完整导航；`--rail-scroll-negative-control`／`--direction-negative-control` 必须拒绝，保留四模式／双输入及书签验证 |
| 书签与目录为独立页面，共用退出标题栏；书签页无目录/细条入口，退出返回导航，不抢后续编辑焦点 | `scripts/check-quick-navigation.mjs --rail-layout-only` + 完整导航；`--bookmark-panel-negative-control` 恢复混合入口后必须拒绝 |
| 收起细条栏用高通透玻璃、展开目录/书签保留实色；覆盖四模式、双输入、主题、窄窗，真实像素验证透图与模糊且不改变正文 | `node scripts/check-adaptive-glass.mjs --navigation-background-only`；负例附加 `--navigation-background-negative-control` 恢复实色或 `--navigation-blur-negative-control` 移除模糊必须失败 |
| 分栏左侧滑条紧贴实际可见预览边框，不以网格列宽推算代替；双输入、明暗主题、2560×1440与不同比例均须真实滚动，恢复预览外边距必须失败 | `node scripts/check-adaptive-glass.mjs --spacing-only` + `--split-scrollbar-negative-control`；隔离桌面 `scripts/check-split-scrollbar-desktop.mjs <manifest>` |
| 自动目录合并到左侧短线导航，无需正文标记；须验证无右侧目录、当前项随滚动/选区高亮、折叠与真实跳转；不能用正文 `[toc]` 代替 | `scripts/check-cherry-workbench.mjs --outline-only`（`--outline-negative-control` 必须拒绝）+ `src/editor/cherry/markdownToc.test.tsx` |
| 文字/背景覆盖无选区、兼容输入、阅读实色、真实系统选图和可见像素变化，不能只验证设置值 | `scripts/check-cherry-workbench.mjs` + `scripts/check-appearance-desktop.mjs`（独立身份/合成数据） |
| 可视表格校验固定快照，保留未应用修改，共用原文撤销；应用后行列/对齐目标须跟随当前单元格 | `src/editor/cherry/markdownTables.test.tsx` + `scripts/check-cherry-workbench.mjs --tables-only` + `scripts/check-markdown-tables-desktop.mjs`（独立身份） |
| 图片尺寸须验证真实宽高/等比/对齐，包装后仍识别导出资源；未应用/过期修改受保护，不改原图与共享定义 | `src/editor/markdownImages.test.ts` + `scripts/check-cherry-workbench.mjs --images-only`（移除样式负例须失败）+ `scripts/check-markdown-images-desktop.mjs`（独立身份） |

## AI 可操作性与 MCP

- 新能力上线时同步提供类型化 handler、AI/MCP 工具与可核验结果，覆盖查询、创建、修改、删除及任务控制；系统/人工限制必须在覆盖清单记录例外原因、替代入口、验收人和复查条件。既有能力按清单渐进接入，不将未接入登记为完成。
- UI、内部 AI 与外部 MCP 共用类型化领域 handler/查询接口；UI 可直接调用带可信上下文的 handler，AI/MCP/插件使用授权与信封适配，不强制 UI 全部改为 service.run。现有调用按具体动作渐进收敛，不将目标写成现状；禁止模拟点击、直接改库或重复业务实现作为正式接口。
- 工具提供能力发现、明确的参数/结果 schema、稳定对象 ID、版本、结构化错误及可核验结果；长任务支持真实进度、取消、结果查询与原任务重试。
- AI 操作遵守上述数据、保存、撤销、恢复与安全协议，结果同步界面，不覆盖正在编辑的草稿。访问须明确授权范围；需要人工或系统确认时返回可继续的待确认状态，确认后续办原任务；不明文暴露密钥。
- 功能变更同步实现并验证对应 AI 工具，覆盖异常、权限、冲突、取消、幂等及界面一致性。既有功能维护覆盖清单，未接入或受系统限制的能力如实记录。

## 插件化与可扩展性

- 决策与阶段入口见 [AI/MCP/扩展 ADR](docs/AI_PLUGIN_ARCHITECTURE.md)，近期只按 [R1-A 规格](docs/ai/R1A_SPEC.md)实施；[R2](docs/rfc/DECLARATIVE_WRITING_PACKAGES.md)/[R3](docs/rfc/EXECUTABLE_EXTENSIONS.md)是按需 RFC，不提前登记 SDK、隔离宿主或聊天完成，不以平台重构替代 R0 可靠性验收。
- 新功能评估命令、视图、Provider、上下文/编辑效果等扩展面，优先注册；允许 App.tsx 组合根挂载/注入/注册，不写包专属业务分支，不一次重写领域或把安全内核插件化。公共接口不暴露私有 store、Repository、SQLite、EditorView 或通配 invoke，不建第二正文权威/写入路径。
- v1 输入/输出（含成功 data、错误枚举、scope_get.actions）冻结，以黄金测试与正反例验收；新能力独立版本信封/描述符，按版本分流，不给旧枚举塞新数据。路由/编排留 renderer，Rust 仅窄传输/事务；现有静态注册不能宣称动态化完成。
- R1/R2 用宿主 principal、明确范围/外发批准及 proposal apply；R2 包只作 installation/hash/scope 归属数据，不引入 synthetic principal/ticket。外部委托不借宿主宽权限。R3 可执行调用才使用内部 client/activation/稳定 Grant/细分能力和逐命令 ticket，descriptor/requiredCapabilities 由宿主注册冻结，descriptorHash 绑定票据与指纹；撤权/重授替换对象与 generation，不扩旧 Action。
- R1-A 先做真实云端+localhost 传输验证，正式云端前置 G-mini 窄原生认证传输与已保存 key 不返 renderer；完整响应不解决 CORS。完整 G/通用三队列/补全/导出分别验收，不把过渡浏览器路径当认证边界已完成。
- 提案状态机、CAS/guarded claim、取消/容量、ERD、owner 绑定及 KV 窄原生事务统一见 [持久化设计](docs/ai/PERSISTENCE_DESIGN.md)。先固定 intent/原 ID 再可恢复 claim；不把多调用当原子。unknown/未决/永久身份不删除，先核原回执，不重放不确定 patch；重装不凭 pluginId 接管，数据/任务接管需明确批准，v3 排除须界面告知与独立导出。
- 内容修改限当前活动对象/同会话/同快照的一次 transaction/undo，沿原协调器；非活动引用只读或新建，不自动切走草稿。自动灰字不改变 Tab/Shift+Tab；若实现候选接受能力，只有显式选中候选且启用对应设置时才允许 Tab 接受，并须保护 IME composition、多选、弹窗和只读状态；未实现候选能力时不保留无效设置。提供 Tab 焦点模式与帮助。
- 社区代码不进主 renderer；仅在 R2 真实缺口后独立研究 WASM/OS 文件网络限权/可取消 RPC，负例失败不开放、不全权限回退，Job Object 不当权限沙箱。安装/启用、读取/外发、提案/应用分别批准，AI 不能自行批准；首期无通用组件树/network.request。
- 扩展资源须有作用域/配额/取消/disposer，按需激活、失败/停用/升级清理但不清草稿/恢复链；Provider 命名显式选择，不按加载顺序覆盖。模型等待/计算不占唯一串行领域提交入口；schema/上下文按需提供，共享预算/用量，不每键加载全文/工具目录。按阶段验证权限/冲突/幂等/取消/恢复、升级卸载/兼容、UI/AI/MCP 一致性与性能。
