# R1-A：官方 Markdown 单次生成与提案

日期：2026-10-29。状态：待实施规格；决策入口见 [ADR](../AI_PLUGIN_ARCHITECTURE.md)，实际阻断见 [STATUS](../STATUS.md)。本页维护 R1-A 范围、传输与兼容门槛；持久化细节仅在 [数据设计](PERSISTENCE_DESIGN.md)维护。

## 传输前置 T 与 G-mini

现有 OpenAICompatibleProvider 默认浏览器 fetch，JSON/Authorization POST 通常需要 CORS preflight。CSP `connect-src https:` 只允许发起连接，不替服务器返回 CORS 头。完整响应与 SSE 使用相同浏览器跨域机制；仅流格式不支持时才可考虑完整响应，不能用它解决 CORS。具体端点是否允许当前 WebView origin 必须实测。

T 计划投入 0.5–1 人日，仅验证传输可行性和路径成本，超时仍有未决项就停止重估。使用独立 appId/存储和合成文本；用户提供专用云端与 localhost 模型配置、明确外发范围/费用后执行，不读取现用 key、登录或真实正文。隔离打包 WebView 启动失败时先修启动；curl/Node 直连不能替代 WebView CORS 验收。

| 必测对象 | 记录与判定 |
|---|---|
| 至少一个云端真实模型 | 打包 origin、WebView2/应用版本、规范化 endpoint、脱敏 OPTIONS 与 POST 状态/允许头、真实文本、首字/总耗时。禁止记录 Authorization 或未脱敏网络包 |
| 至少一个 localhost 真实模型 | 明确选定 loopback/端口，独立合成数据；同测授权、响应和取消。不能用 mock HTTP 成功声称本地模型通过 |
| 浏览器传输 | 完整响应、若端点支持则 SSE、预检失败与端点拒绝；区分 CORS、网络、401、流格式和取消。TypeError 本身不能精确认定 CORS 原因 |
| G-mini 候选 | 同端点原生认证注入、响应/取消/超限、跨 origin 重定向拒绝，确认已保存凭据不返 renderer。协议单测不能替代真实请求 |

原始证据只存忽略的 docs/audit，精简结论进入专项验收文档并由 STATUS 链接。当前两类真实端点均**未验**；本规格不是 spike 结果。

默认设计选择 **G-mini 前移到 R1-A**：无论浏览器是否支持 CORS，正式云端路径均走窄原生认证传输。保留现有 Provider 协议/解析接口，不能仅把 fetch 换成通用 `http.request(url,headers,body)` 就称安全：

- renderer 只传宿主登记的 routeId、providerId/model、固定请求体、uploadApprovalRef、requestId 与取消信号；原生只实现官方协议的有限路由/方法/体积/时限，不接任意 URL、认证头或通用业务 commandId，不执行领域写入。
- 原生从系统凭据库注入 Bearer；取消绑定原 requestId；完整文本先验收，SSE 可选但须处理跨块 UTF-8、半帧、断线与真实终止。流失败不自动再发一次收费请求。
- 云端仅批准的 HTTPS exact origin/端口/路径前缀，禁止 userinfo、认证目标变更、默认环境代理和重定向。本地模式单独批准固定 loopback/端口，不等于开放内网；DNS/连接目标限制实施时一并验证，不能借 G-mini 引入任意 SSRF 代理。
- 已保存 key 的 get/has/healthCheck 迁移出 renderer；不能保留主 WebView 可任意调用的 raw `credential_get` 后声称消除了读取面。兼容现有素材分析调用，迁移未完成前 R1 云端正式路径不放行。设置页输入 key 时会短暂存在前端，保存后清空；不宣传“任何时刻前端都没有密钥”。
- 请求、响应、错误、取消有双端 schema/字节上限；key 不进日志、上下文、提案或 MCP。网络等待不持领域串行写入入口。

G-mini 降低凭据读取与任意认证转发风险，不使已攻陷的 renderer 变可信；批准句柄、固定目标、预算和受限请求仍须核验。完整 G 的社区调用者隔离、出站策略和多任务用量在 R3 前单独验收。

若 G-mini 无法在批准范围完成，就暂停重估或提前完整 G，不能继续沿用“不依赖原生传输”的排期。仅支持已测 CORS 端点只能作为另行明确批准的受限实验：列兼容矩阵、暴露边界及退出日期，不自动降级为正式方案，不放宽 CSP。

## 一次用户流程

右侧宿主“属性 / AI”切换，窄窗抽屉；面板挂载不重建编辑器。复用主题、焦点/键盘和可访问控件。显示 Provider/模型、固定外发清单、预计/未知费用、实际阶段、产物与差异，以及生成/取消、应用/拒绝和原任务查询/重试。未知总量只显示阶段/已收字数。

用户明确目标 → 选择当前选区或明确的已保存 Markdown 来源 → 核范围/费用并批准 → 一次模型请求 → 完整结果校验 → pending 提案 → 差异审阅 → 明确 apply。新文档固定目标项目和新对象 ID，创建不切走当前草稿；不提供“生成后自动覆盖”。旧 TipTap 保持现有读写，不静默转换。

当前选区绑定 noteId/projectId/sessionId/localVersion/expectedRevision、UTF-16 半开区间、expectedText、sourceHash 与 EOL；禁止切开 CRLF/代理对。应用最后检查当前活动对象、会话、版本、原文、单选区及真实 IME，单次 CodeMirror transaction、一次 undo。非活动引用只读或新建，不通过 open 自动切走草稿；对象切换使目标失效，手动打开后重新生成/确认，旧 offset 不复用。

## 身份、批准与任务

R1 官方功能由宿主代表用户执行，使用宿主持久 user principal（独立命名空间，不能复用任意外部 MCP principal）与可信任务上下文。R2 也沿此路径，包只附 installationId/packageHash/actionId/project scope 审计。**不为 R1/R2 创建 synthetic principal、activationId、bridge Grant 或 R3 ticket。** 这不免除项目/对象/草稿/外发/费用/写入检查。

批准绑定 task/attempt、固定目标/上下文摘要、Provider/认证 route、预算、代次、用途和期限；不能由模型参数 `userConfirmed:true` 伪造。授权变化替换不可变宿主上下文并阻止新副作用；固定 intent 不代表永久写权限。MCP 发起同一 handler 时继续使用原连接 principal/Grant、范围和确认，不因“宿主执行”获得用户全部权限。

taskId 是用户意图；attemptId 是实际收费请求；proposalId 是不可变候选；operationId 是固定业务写入。再次生成创建新 attempt/proposal 并提示可能重复收费；apply 重试只核原映射和原回执，不重新请求模型。超时、用户取消、输出截断、usage_unknown 分开记录，不将缺 usage 置零。取消已提交写入只查询真实结果。

请求前持久化 attempt 与保守预算预留。初版单 Provider 一次在途，有界预算行 CAS 绑定唯一 attemptId；完成结算实际 usage，未知保留 reservation 并提供核对入口。模型并发有硬上限，不先建通用三队列；保存仍通过唯一串行领域提交入口。重载不自动发请求或应用。

ContextManifest 固定目标、来源 object/project/revision/session/hash、实际片段、token/估计方式、Provider/model、提示版本和批准引用。来源是数据，不得覆盖宿主指令；不静默截断待替换选区或冒称处理了全文。仅单请求文本输出，不执行 tool calls、多步 Agent 或自动格式修复重发。

聊天/候选可按明确保留策略清理，固定/未决内容受保护；删聊天不删除 intent、账本或原回执。v3 不含聊天/提案/预算，启用及备份界面明示并提供独立导出；不改变 v3 格式。

## renderer 契约接缝与 v1 冻结

| 当前静态接缝 | R1-A 最小改造 / 未来动态化边界 |
|---|---|
| contracts.ts 的 requests 常量、加载时 commandRegistry | v1 导出保留冻结；新宿主 v2 描述符独立类型/校验器。R1 只需静态官方 v2，不需要动态社区注册 |
| mcp.ts 的 callSchema 静态 z.enum、会话一次生成 tools | 新名字先按版本分流再 parse；旧 v1 列表/调用形状不变。未来动态 v2 需有界分页、registryEpoch、list_changed 与客户端验证，未做前不声明 listChanged |
| service.run 的 Object.hasOwn(requests,name) 与硬编码 mutating | v1 路径保留；v2 用宿主固定描述符的副作用/权限/幂等元数据，不将新名字偷偷塞入旧列表。UI/AI/MCP 共用相同领域 handler |
| operationRepository 固定命令/旧 recovery 枚举 | 新版本操作独立解码/查询分流，不能扩成任意字符串通配重试；v1 查询先过滤新类型，不能先旧 parse 后过滤 |

外部新命令使用 version=2 的独立严格信封/错误，不扩充 v1 data、Action、scope_get 或 resultSchema。MCP 协议版本不是应用信封版本。名称在实施时固定，不提供 execute_anything/invoke/SQL 万能入口。

本轮 `v1ContractGolden.test.ts` 冻结当前 23 名、实际 tools/list 输入/输出 schema 的 JSON 字节摘要、成功 data 所在输出 schema、错误枚举与 scope_get.actions；保留协议正反例测试。后续改造必须与固定基线相同，不重新生成基线让破坏通过。摘要不代替执行语义/恢复/授权测试。

R1-A 同步提供发现、生成任务 get/cancel/retry、提案 get/apply/reject 与容量查询的版本化 AI/MCP 接口，和 UI 使用同一 handler。系统/人工批准返回可续办待确认，不允许 AI 自批。既有导出/历史恢复/后台编辑维持原能力清单与限制，未迁移不被本次范围排除宣称完成。上线能力逐项登记 handler、工具与测试；受系统限制的例外记录原因、替代入口、验收人和复查条件。

## 验收与停止

- T 与 G-mini：两类真实端点、认证/重定向/目标/超限/取消负例、已保存 key 不返 renderer；独立桌面身份与存储核验。缺配置或启动失败保持阻断。
- 正向：改写只改选区且一次 undo；新建不切走草稿；保存原回执、重开正文、原 task/intent 可核验；UI 与两客户端查询一致。
- 负向：IME、旧 TipTap、跨项目/非活动/过期选区、撤权、重复 apply、异参 operationId、容量满、磁盘满、CAS 后/claim 后崩溃、丢响应、未知 patch；保留草稿与原映射。
- 模型：完整响应/SSE 的真实状态；断线半帧、截断、未知 usage、超时/取消、重复收费风险、恶意来源指令。无流能力可显式等待完整响应，不以第二请求伪装续流。
- 工程：v1 黄金及原正反例、类型/lint/适当前端与原生检查、键盘/主题/小屏/真实 IME。不达门槛就停，不靠平台重构解除 R0 阻断。

R1-B 只增独立导图语义树校验/新建及当前可见活动 session 修改；布局/尺寸由宿主计算，半截 JSON 不入库。R1-C 单独验收补全，均不扩张本页 R1-A apply 范围。
