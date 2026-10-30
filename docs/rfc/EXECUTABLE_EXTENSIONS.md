# RFC R3：可执行扩展研究与后续能力

日期：2026-10-29。状态：**未立项的研究选项**，不是近期交付承诺，不要求 R1/R2 实现本页的身份/SDK/调度。范围决策见 [ADR](../AI_PLUGIN_ARCHITECTURE.md)。R1-B/R1-C 的独立后续边界也收在本页，避免扩大 R1-A 规格。

## 研究准入与退出

R0/R1-A 保持通过、R2 已有具体无法满足的用户需求、完整 G 网关与投入分别批准后才启动。先限时 **1–2 周 spike**，只回答两个关键问题：①同步 guest 的异步宿主 RPC 能否可靠取消；②AppContainer 下无网络/无工作区和凭据文件访问是否真实成立。不能先造 SDK/市场再补安全。spike 通过仍需独立决定后续工程投入；任何条件失败可停止，保留最终不开放社区 JS 的选择。

候选为 QuickJS 编译 WASM → Wasmtime，禁用 WASI，仅固定受审查引擎；同 OS 限权下原生 QuickJS 作性能/维护对照，不因更快改为全权限。WASM 引擎/绑定/OS 仍是可信基，不能称已证明不会逃逸。拟新增同安装 EXE 的 `--extension-host`，在 Tauri/SQL 初始化前分流，不打开主库；现有只有 `--mcp-stdio` 先例。插件 IPC 独立，不复用 MCP 身份/endpoint。

宿主启动并加载代码前进入无网络 capability 的 AppContainer，ACL 仅运行包/受管临时目录，最小继承句柄和专属 IPC；不授真实库/凭据目录。Job Object 仅管 CPU/内存/子进程/回收，不能充当文件网络沙箱。替代受限令牌/低完整性方案必须跑同一拒绝矩阵，低完整性不等于禁止读用户文件。握手或 OS 限权失败就不执行，不能全权限回退。

| 后续完整验证 | 准入目标（未实测，可解释重估性能，不能放宽安全） |
|---|---|
| 权限负例 | 主库/凭据/任意文件、网络/回环、进程/DLL、穿越/句柄/IPC 伪造全部拒绝；引擎内存故障不提升宿主能力 |
| 取消 | 无限计算、递归、挂起宿主 RPC 各至少 100 次，从宿主收到取消到调用结束每次<100ms；保留慢样本，不声称 Windows 实时调度 |
| 资源 | 初始 guest 内存32 MiB，有界栈/fuel/epoch；进程稳态私有字节目标≤96 MiB，冷启 p95≤500ms；guest heap 不等于 RSS |
| 平台/供应链 | x64/arm64 分别构建和负例；未过平台禁社区代码。固定引擎/绑定/Wasmtime、许可证、SBOM/补丁策略；压缩安装增量目标≤25 MiB |
| 故障/维护成本 | 宿主崩溃/撤权/关闭不影响核心编辑保存；清理无残留，记录冷/热耗时、泄漏、构建/支持成本，任何不可接受项可终止 |

普通进程、Worker、同源 iframe、权限声明都不自动构成沙箱。主 renderer 不加载社区 JS、不加 unsafe-eval。未来富 UI 须独立验证无 Tauri/native、无默认出站、受限导航/IPC 的 iframe/WebView；逻辑宿主通过不证明 UI 安全。

## R3 专属身份与逐命令 ticket

R1/R2 使用宿主 principal，规则在 [R1-A](../ai/R1A_SPEC.md)。从真正的“代码插件调用命令”开始，才引入内部 client/synthetic principal/activation、独立扩展许可面板和能力代理，不塞进外部连接列表，不占其连接名额。

宿主持久分配 installationId/dataOwnerId/principalId，连续升级保持、卸载保留核验身份、重装新建；activationId/clientId 每次新建，绑定真实进程/包版本/hash。按代次保存稳定不可变 Grant 对象，authorize 不临时拼新对象；重授/撤权替换整个对象与 generation，保留原 service admittedGrant 身份检查。renderer 重载不继承 live Grant/确认；首次要求重新授权。稳定 principal 只用于新授权后的原任务核查，不恢复许可。

每次 RPC 有效权限为安装许可 ∩ workspace/project/object/草稿范围 ∩ 调用者链 ∩ 固定任务 ∩ 外发/文件批准。依赖某服务/插件不继承其权限；委托链和有效主体映射由宿主建立并持久绑定，不借宽 Grant 提权。文件仅原生选择句柄，不收任意绝对路径；密钥仅 credentialRef，绝不返回 guest。

细分 Capability 新词表独立版本化，如 saved_read/draft_read/proposals.create/apply/documents.create/delete/clipboard/network/ai/storage；不扩 v1 Action/scope_get。提案创建不是 edit，删除/网络/存储没有 edit 万能投影。兼容桥仅是必要条件，不授通用写能力。

纯函数 `deriveInvocationTicket(liveSnapshot, callerChain, hostDescriptor, fixedPlan, approval, now)` 只读输入、无授权/数据库/网络副作用。descriptor 必须是**宿主注册时校验、冻结、规范化的记录**；requiredCapabilities/副作用/版本来自该记录，不能取插件运行时可变对象。宿主计算 descriptorHash，模型/插件不能自报。

ticket 固定 commandId/contractVersion、**descriptorHash**、canonicalArgsHash、operationId、proposalId/hash、对象/活动 session/localVersion/expectedRevision、原文/主题集、packageHash/activation、parentGeneration 链、expiresAt；派生时逐项检查宿主 descriptor 的权限、批准和全部范围。任何旧 create 无法精确投影固定对象/请求，就使用新领域端口或拒绝，不发宽 create Grant。

执行 guard 检查 ticket、当前宿主 descriptorHash、参数/目标、期限/父代次；在排队后、journal 后、原生提交前及结果披露前重核。ticket 不进永久授权；patch/save 是不同固定步骤，后来的输入不能塞进原 save。重试可获新批准/ticket，但保持原请求/operation/descriptorHash；查原回执不需重新发写票。

必要负例：propose-only apply、saved_read 读草稿、note/map 越域、跨项目/对象/选区、替换 descriptor/requiredCapabilities/参数/save 快照、原 ID 异参、过期/父撤权/journal 后撤权、升级换包、自动 flush 绕 guard；一律无新写入。此复杂桥接不是 R2 数据包前置。

## guest 异步 RPC

窄 ABI 草案：request `{v,activationId,callId,capabilityHandle,method,args,deadline}`；response `{v,activationId,callId,kind:result|error|cancelled,value}`；guest control `start/deliver/pump(maxJobs,fuelBudget)/cancel(callId)`。身份取真实通道，不信消息自报。

`host_request` 只复制/校验有限消息并立即返回 callId，JS wrapper 返回 Promise；WASM import 不阻塞等 HTTP/DB。驱动返回后排队 IO，完成按 activation/callId 投递，再有界 pump pending jobs；同一引擎串行，回调不重入 guest 栈。等待不忙轮询、不持 CPU/写入令牌。

callId 代次内唯一，乱序关联、重复响应最多消费一次，停用后丢旧响应；deadline 是宿主/任务上限最小值。取消在 host 标记并 abort IO，竞争只结算一次，guest 不再运行也能结束挂起调用；运行态由 fuel/epoch 中断。已提交领域操作仅核真实结果，不声称回滚。

先测真实挂起 HTTP/模拟慢 IO、Promise 链/微任务洪泛、无限计算、乱序/重复、回包时停用、crash/回调死锁；等待态和运行态分别计取消。失败不开放 ai/network RPC，不能用同步阻塞凑结果。

## 完整 G 与网络边界

G-mini 是 R1 传输前置，不代替 G。R3 开放 ai.request 前完整 G 必须验收原生凭据、HTTP/SSE、端点/调用链/批准/预算、DNS/peer、取消及用量；保持 Provider 类型兼容，Rust 不执行模型工具/笔记业务。`network.request` 默认不开放，未来若独立批准：

- exact-origin allowlist（HTTPS/规范化 ASCII hostname/端口），无通配、userinfo、原始 IP/任意端口、包自带代理；认证 route 与通用网络分离。
- 每次连接检查全部 A/AAAA 和实际 peer，拒 loopback/RFC1918/link-local/metadata/ULA/multicast/unspecified/IPv4-mapped IPv6 等非公网，混合答案也拒；连接器仅用已核地址，保留 Host/SNI/证书校验，不能检查后再独立 DNS 解析。
- 初期禁重定向/环境代理/任意 CONNECT；将来每跳重核 allowlist/DNS/peer/限跳，绝不跨 origin 转发 Authorization/Cookie。响应/解压比/时间/并发有限，不执行响应代码。
- 本地模型独立批准固定 loopback/端口/服务，不豁免所有内网。无法证明连接库/代理遵守限制就拒该路由，不宣称已防 DNS rebinding。

## SDK、注册与生命周期

先薄宿主注册层，不为框架先拆数百包。后续 manifest 拟含 id/name/version、manifestVersion/apiVersion、runtime=restricted-js、包内 entry、有限 activationEvents、服务版本依赖、细分 permissions、命令/设置贡献和存储/资源版本；官方来源/签名/hash 由宿主核，不由包自报。公共 SDK 只提供有 schema 的 commands/documents/mindmaps/proposals/ai/views/events/storage/disposables，不给 store/Repository/SQLite/EditorView/通配 invoke。

依赖服务契约而非具体 Provider；缺失/循环拒绝，同 commandId 重复报错；算法使用命名 Provider，用户明确选择，不按加载顺序覆盖。包内路径拒穿越/符号链接/远程 import，不执行 install 脚本。第三方 schema 只支持有界子集，拒远程 ref/危险正则/递归/无界数组，宿主不执行插件验证函数，不在 renderer Ajv compile。

作用域 application→workspace/project→document/session→task/step；每个注册/事件/视图/定时器/缓存/请求/进程带归属、配额、取消与 disposer。按需激活，暂存校验整批后发布 registryEpoch，失败整批释放。停用先关入口/订阅、取消可取消任务、归还焦点，已进提交保留核验责任。清理超时只结束经核身份的本插件实例，不清草稿/pending/unknown/恢复输入。

安装本地校验/hash/权限差异→用户批准→原子发布禁用版→明确启用；更新先 draining/核未决/迁移再切换，回退不盲读新格式。连续升级保留 installation/dataOwner；重装/复制/接管按 [数据设计](../ai/PERSISTENCE_DESIGN.md)，不凭 pluginId 继承。安全模式不开社区代码，仍可编辑、查任务、导出数据；崩溃关联不自动删包。HMR 仅显式开发区；生产不替换在途 Provider/会话。

动态命令改造边界在 [R1-A 接缝表](../ai/R1A_SPEC.md)：v1 冻结快照+独立 v2 注册表，tools/list 分页/epoch/list_changed 通过客户端验证才声明；单模型 step 固定 schemaHash/descriptorHash/包/Provider。变更返回新版本 capability_changed/plugin_unavailable，不换实现代跑；确定性工具名编码检查长度/碰撞，不占旧 23 名。

插件操作指纹/不可变 metadata 固定 id/version/packageHash/contractVersion/**descriptorHash**、命令/参数/主体链、proposal/plan/子 operation；v1 指纹不改。按 formatVersion 解码，新任务不流入旧 parser。重试先核原领域回执，固定宿主 plan 可直接续原请求；确需插件计算须精确旧包/descriptor/批准匹配，不用新版重跑。新版重算是新 attempt/proposal，旧任务身份保留。

核心 committed 只来自宿主原领域回执，私有 KV committed 来自独立 namespace 事务回执；插件不能自报。跨文档/领域没有总事务，补偿是冲突检查后的新操作，不声称一次 undo/原子回滚。提案与容量沿数据设计，不另开无限账本。

首期视图仅宿主已有表单/命令与按需有限只读扁平条目，无递归组件树/任意 HTML/CSS/React。编辑效果先声明式候选/诊断/装饰由可信 CodeMirror 适配；需要任意 extension 的功能先做官方适配器，再评估公共协议。SDK major 显式，稳定前 experimental；每 pluginId 单版本，不承诺无限支持期或 Obsidian 二进制兼容。

## 后续补全与计算调度

R1-C 单独验证：自动候选默认关，批准有限上下文后停输约500–800ms请求；候选只装饰，不进正文/checkpoint/历史。绑定对象/session/localVersion/光标/前后文 hash/Provider/request；输入、选区、项目、模式、IME/焦点/弹窗变化即失效，取消未到也丢晚结果。初期单 Provider、单在途+最新排队、短上下文，不每键加载全文/工具目录。

自动灰字不改变 Tab/Shift+Tab 缩进；默认按钮/独立键（如可改绑 Mod+Alt+Enter）接受、Esc 拒绝。只有用户打开设置并显式选择候选后 armed(requestId/session/selection)，才允许 Tab 接受；按钮恢复编辑焦点后重核选区。IME/多选/弹窗/只读/其他补全不接管，Shift+Tab 永不接受。提供明确 Tab 焦点模式（建议 CodeMirror tab-focus，冲突检查后 Mod+M）及帮助；textarea 用候选条遵守同规则。接受最后核验、一次 transaction/undo，真实候选窗/键盘/性能单验。

R3 计算调度才建立 I交互写入/C插件计算/B后台索引，保留唯一串行领域提交入口；共享总准入/公平轮转，写入保留名额，save/close flush 优先。模型/文件等待不持写 lane，跨队列不持令牌互等。查询/取消/撤权/原回执有独立有界控制通道，不能滥用为计算旁路。长任务提供真实进度/取消/查询/原任务重试。

初始实验预算：guest RPC 8 个、普通消息256 KiB、普通逻辑2s、有界燃料中断；活跃社区宿主最多2个；模型交互并发最多2个并共享用户/项目/插件/任务 token/费用预留。预算需测实后固化，不以 guest 内存冒充进程限额。流 UI 合并30–60ms更新、长聊天虚拟化，不每 token 解析全文/布局整图；事件推 ID/版本，需要正文显式读，背压可丢过期派生通知但不能丢事务事实。

跟踪输入/补全接受至第二 rAF、冷启/稳态/泄漏、真实 TTFT/取消、token/费用/产物、后台饥饿/死锁；保留项目既定输入/关闭门槛，不用模拟模型替真实指标。多步 Agent、通用工作流、语义检索、聊天摘要/跨对象后台编辑分别立项，费用/来源/批准不可被摘要或缓存代替；缓存绑定版本/权限/模型/TTL，撤权/切项目失效。

## 参考与适配取舍

原设计在2026-10-29核对的公开参考保留如下，不把参考项目成熟度当本项目保证：

- [DeepSeek Harness 架构](https://github.com/deepseek-ai/deepseek-harness/blob/f3803c96974ad4a94195fb97e5c637e9c2a3afe3/docs/architecture.md)、[Cordis](https://github.com/deepseek-ai/deepseek-harness/blob/f3803c96974ad4a94195fb97e5c637e9c2a3afe3/docs/cordis-primer.md)、[工具服务](https://github.com/deepseek-ai/deepseek-harness/blob/f3803c96974ad4a94195fb97e5c637e9c2a3afe3/packages/core/tools/README.md)、[UI slots](https://github.com/deepseek-ai/deepseek-harness/blob/f3803c96974ad4a94195fb97e5c637e9c2a3afe3/packages/client/ui-slots/README.md)、[插件管理](https://github.com/deepseek-ai/deepseek-harness/blob/f3803c96974ad4a94195fb97e5c637e9c2a3afe3/packages/boot/plugin-manager/README.md)、[模型接口](https://github.com/deepseek-ai/deepseek-harness/blob/f3803c96974ad4a94195fb97e5c637e9c2a3afe3/packages/llm/llm/README.md)：借鉴服务定义/依赖/作用域/disposer/每 step 固定工具，不引入整套 Node 运行时，不把 scope 当沙箱；该 commit 是 developer preview，非稳定 ABI。
- [Obsidian API 固定参考](https://github.com/obsidianmd/obsidian-api/blob/9abd9605ce081383674aae1ed111c456edde0688/obsidian.d.ts)、[示例](https://github.com/obsidianmd/obsidian-sample-plugin/blob/master/main.ts)、[manifest](https://github.com/obsidianmd/obsidian-sample-plugin/blob/master/manifest.json)、[安全说明](https://help.obsidian.md/plugin-security)：借鉴生命周期、命令/视图/编辑扩展/数据体验；不照搬插件继承宿主全部权限。sample/security 是当日默认页面，非固定发布版本。

原公开资料副本位于忽略的 docs/audit/plugin-design-research-20261029/，无需日常扫描。本轮未重新执行参考代码/安装插件，未进行隔离或模型实测；所有数值均为研究目标。
