# ADR：AI、MCP 与扩展边界

日期：2026-10-29。状态：目标决策，待实施；不改变 [STATUS](STATUS.md) 的发布阻断或验收结论。

## 十条决策

1. 先完成 R0 可靠性与发布门槛，再做官方 AI；声明式包和社区代码按真实需求分别立项，不构成连续交付承诺。
2. `content.source`、编辑会话、保存/恢复、授权与原回执属于稳定内核。修改复用现有领域实现；不整篇 stringify、不重建编辑器、不绕过 IME/撤销/协调器。
3. UI、内部 AI、MCP 共用 renderer 类型化 handler/查询端口，按动作渐进提取。UI 可携带可信上下文直接调用；Rust 只做窄传输/原生事务，不建立第二业务路由。
4. R1-A 只做宿主聊天面板、一次生成、新建或当前活动 Markdown 选区提案及 apply。导图、补全、导出、后台编辑分别验收；不先建 SDK、三队列或通用 UI 框架。
5. **R1-A 先过真实传输门槛 T，再确定实现排期。** 复用 Provider 协议不等于复用浏览器 HTTP。默认采用 G-mini：官方 Provider 的窄原生认证/HTTP 传输；云端正式路径不得把已保存密钥返还 renderer。CORS 失败不能靠完整响应 fallback 修复。完整 G 留待代码平台前验收。
6. R1/R2 由宿主代表用户执行，使用宿主 principal、任务批准和 proposal apply；R2 installation scope 只管归属/审计，不创建 synthetic principal、activation、bridge Grant 或逐命令 ticket。R3 可执行调用才引入这些层次；外部委托始终保留原调用者范围。
7. 提案独立持久化。一次 CAS 固定 apply intent/operationId，再可恢复地 claim 账本；不声称两次调用原子。容量等待可续办，取消终态不复活；先核原回执，不重放不确定 patch。
8. 现有 23 个 v1 工具及输入/输出、成功 data、错误枚举、`scope_get.actions` 冻结。新能力用独立版本契约；动态 v2 注册表是未来单独接缝改造，不把当前静态实现当成已支持动态注册。
9. 扩展优先用声明式数据与命名 Provider 注册；组合根可挂载/注册，App.tsx 不写扩展业务分支。R2 不改领域/Repository/编辑器/保存路径；社区代码不进主 renderer，公共 SDK 不暴露私有 store/SQL/EditorView/invoke。
10. 第三方执行平台是可终止的研究项目。只有 R2 出现具体无法满足需求才考虑启动；WASM/OS 文件网络限权/可取消 RPC 负例不过就停止，保留永不开放社区 JS 的选择。Job Object 不是访问沙箱。

## DSH 式模块化与三类文档

三类能力定义见 [PRODUCT](PRODUCT.md#三类实现与插件化方向)；DSH 的服务/依赖/生命周期映射、固定参考版本与现有接缝统一见[架构方案](ARCHITECTURE_PLAN.modules.md#34-借鉴-dsh-的插件化设计目标)。后端与 UI 工作包见[开发计划](DEVELOPMENT_PLAN.product.md#d21)。本 ADR 只维护准入决策：官方静态注册先行，核心保存/恢复/授权不插件化；R1/R2/R3 范围和停止条件不因借鉴 DSH 而改变，不据此宣称动态发现、热卸载或第三方执行已实现。

## 阶段与停止条件

| 阶段 | 进入与退出 |
|---|---|
| R0 | 当前可靠性和 MCP 真实会话等门槛，以 STATUS/专项验收为准；未通过只做修复、必要设计和受控传输验证，不启动平台建设 |
| T：传输 spike | 计划投入 0.5–1 人日，不是完成承诺；至少一个云端、一个 localhost，在隔离打包 WebView 测试。配置缺失或桌面启动失败保留待验；结果、G-mini 成本与范围批准前不启动 R1-A 产品实现 |
| G-mini → R1-A | 按 [R1-A 规格](ai/R1A_SPEC.md)验收认证边界、真实模型、提案/恢复及 UI/MCP 一致性；不能以 mock 或 discovery 通过替代 |
| R1-B / R1-C | 独立导图与补全分别立项、验收，不是 R1-A 退出条件 |
| R2 | R1-A 稳定且有重复写作需求；仅 [声明式写作包 RFC](rfc/DECLARATIVE_WRITING_PACKAGES.md)的两例与必要存储，不要求代码身份/SDK |
| G / R3 | R2 具体缺口、独立投入批准后才做；先限时 1–2 周 spike 验证异步 RPC 取消、AppContainer 文件/网络拒绝，失败即止。通过不等于批准公开代码平台 |

## 规格与事实的唯一维护位置

| 内容 | 主文档 |
|---|---|
| 已实现/阻断/实测 | [STATUS](STATUS.md)、[MCP 验证](mcp/verification.md)；本文不复制动作统计和历史测试数字 |
| 近期官方 AI、传输、兼容接缝与验收 | [R1-A 规格](ai/R1A_SPEC.md) |
| 拟新增表、ERD、apply 状态机、SQL/原生事务 | [持久化设计](ai/PERSISTENCE_DESIGN.md)，写迁移前必须通过其中门槛 |
| 按需模板包 | [R2 RFC](rfc/DECLARATIVE_WRITING_PACKAGES.md)、[schema](schemas/writing-action-package-v1.schema.json)、[两例](examples/writing-actions/) |
| 可选 SDK/隔离/完整网关/调度与参考依据 | [R3 RFC](rfc/EXECUTABLE_EXTENSIONS.md)；未立项，不是近期约束清单 |
| 通用不变量/方向/覆盖 | [CONTRACTS](CONTRACTS.md)、[PRODUCT](PRODUCT.md)、[MCP 覆盖](mcp/capabilities.csv)；AGENTS 只保留开发规则与链接 |

本次代码核对支持评审的接缝判断：`openAiCompatible.ts` 默认浏览器 fetch；`credentials.ts` 将已保存 key 读回 renderer；CSP 允许 HTTPS 出站但不提供 CORS；`contracts.ts`、`mcp.ts` 和 `service.ts` 使用静态注册/枚举/写命令列表；`SqlClient` 仅 execute/select；App.tsx 是直接注入依赖的组合根。现有 `--mcp-stdio` 仅是进程分流先例，`--extension-host` **拟新增**。

这些事实证明风险和设计缺口，不能证明某一云端必定拒绝 CORS、全部端点行为相同或曾发生密钥泄露。本次未读取现用凭据、未调用真实模型，也没有完成传输/沙箱验收。新增脚本只校验设计契约，黄金测试只冻结当前 v1 契约形状。

图示白板增量注册 `whiteboards_v1` 独立信封/描述符与 FileWorkbench 命令，UI/AI/MCP 共用白板领域 handler，App 只组合挂载。不改旧 v1 枚举和 scope_get.actions，不引入扩展平台重构；原生限窄事务/文件传输。限制与覆盖见 [白板专项](verification/whiteboards.md)。
