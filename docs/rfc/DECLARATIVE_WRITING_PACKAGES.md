# RFC R2：按需声明式写作包

日期：2026-10-29。状态：待需求验证，未实现；R1-A 稳定且出现重复写作需求后单独立项。只维护声明式包契约，不引入社区执行平台。决策见 [ADR](../AI_PLUGIN_ARCHITECTURE.md)，生成/apply 复用 [R1-A](../ai/R1A_SPEC.md)，存储/归属只按 [持久化设计](../ai/PERSISTENCE_DESIGN.md)实施。

## 范围与身份

首批只有提示模板、扁平参数表单、单步写作动作、本地包验证及必要设置；JSON + Markdown，没有代码、表达式、条件/循环、自定义工具、任意 Provider 端点或通用 DAG/UI 组件树。主题、多步工作流、布局算法、富 UI/市场另立项。

包是数据，由宿主代表用户执行，不是独立 principal。installationId（宿主分配）、packageHash（宿主计算）、actionId/version、workspace/project scope 用于启用、数据归属与审计；不创建 synthetic principal/activation/bridge Grant/ticket，不把“数据包被启用”当作读取/外发/apply 批准。外部 MCP 委托仍受原调用者权限交集限制，不借宿主用户权限放大。

设置 → 写作动作 → 导入/编辑模板与参数 → 合成文档预览 → 显示来源/费用/范围 → 明确启用。AI 可生成候选包与解释，不能批准安装/启用/提权；导入配置不自动更改模型认证目标。校验大小、文件数/规范相对路径、兼容/schema/hash，拒绝穿越/符号链接/远程 `$ref`；不执行 npm/install 脚本。

## 严格契约

[JSON Schema](../schemas/writing-action-package-v1.schema.json)是设计期格式单源；实例：[选区改写](../examples/writing-actions/rewrite-selection.json)、[周报生成](../examples/writing-actions/weekly-report.json)。它们是契约夹具，不是已运行的产品功能。实施时生成宿主类型/构建期预编译校验器，不在 renderer 运行 Ajv compile，不加 unsafe-eval。

逐层禁止未知字段，runtime=declarative-writing；每包最多 8 个动作，每动作一次生成：

| 字段 | 格式与语义 |
|---|---|
| sources | 最多 4 个具名必需来源，仅 selection.active（当前活动 Markdown 单选区）或 document.saved.explicit（用户明确选择的已保存 Markdown）。无选区/旧格式/超限阻止请求，不隐式换整篇/其他文档 |
| parameters | 最多 8 个扁平 string/enum；字符串 default 不超 maxLength，enum default 必须在 values 内；不开放任意 JSON Schema 表单 |
| prompt | instruction 是不可信作者指令，不能覆盖宿主策略；sections 有序 literal/source/parameter 数据段，不执行模板表达式。引用必须存在，source name 唯一 |
| output | replace-selection 的 targetSource 必须是 selection.active；create-document 的 titleParameter 必须为 string，标题非空且≤200 字符、声明 maxLength≤200。仅 Markdown 提案，明确当前项目，不自动 apply |
| execution | 用户选择具备 chat 的宿主 Provider；包不带 key/端点。输入/输出 token 与总超时取包、宿主、Provider、用户预算的最小值，maxAttempts=1，未知费用须批准 |

actionId 必须位于包 namespace 且唯一；包按紧凑 JSON 的 UTF-8 字节硬限256 KiB，段数/长度按 schema。生成前按含宿主指令的实际完整 prompt 计 token，超限要求用户缩小范围；来源 maxTokens 不授予截断许可，尤其不静默截断待替换选区、不假称处理了全文。

宿主固定 installationId/packageHash/actionId/version、用户参数、Provider/model、ContextManifest、来源 objectId/projectId/revision/sourceHash；选区另含 session/localVersion/from/to/expectedText/EOL。包不能自报 confirmed 或来源版本。读取、草稿读取、外发、费用和 apply 分别沿宿主批准办理。

私有 KV 仅有真实设置需求才建，按 owner/workspace/scope 隔离，不建每插件 DDL。升级保持 installation/dataOwner，卸载默认保留，重装新身份/空间；复制/接管须可信批准和显式 binding CAS。v3 排除须界面明示并有独立导出，不将 schema 校验当数据/网络授权。

## 组合根与扩展注册

R1 宿主创建少量真实静态贡献点：commands.palette、workbench.document.actions、settings.extensions。宿主负责参数表单、菜单/快捷键、主题/键盘/焦点；包只提供受控静态数据，不提供 React/DOM/HTML/CSS/回调。无需通用第三方组件树/侧栏 SDK；有限扁平只读条目也须有真实需求后再加。

**允许 App.tsx 作为组合根挂载组件/注入依赖/注册；不在 App.tsx 添加包专属业务分支。** 新增第二例包应只增加包/注册数据。不改领域实现、编辑器会话或保存协调器，不增加第二写入路径。

R2 实施与两例验收以 diff 检查 `src/domain/`、`src/repositories/`、`src/editor/` 无改动；其他已有保存/会话路径也人工核对。必要新存储放独立扩展 Repository + 窄原生事务，不借“只挂载”修改核心行为。若核心确缺端口，先单独评审并完成共享 handler 改造再开始 R2；不能把该改造混进例包后宣布零改动。

贡献按 namespace 唯一，重复 ID 报错；Provider 必须命名并由用户明确选择，不按加载顺序覆盖核心。配置顺序：内置默认 → 用户 → 明确启用项目 → 当前任务，显示来源；项目配置不能扩大范围/换密钥目标/去预算。项目切换使旧上下文/晚到结果失效；停用不删除草稿、提案、原任务或已生成产物。

## 两例与机器检查

1. 选区改写：生成局部替换提案；期间用户输入会使 apply 拒绝；接受只改该选区且一次 undo，原任务/保存回执可核验。
2. 周报：从用户指定已保存记录生成新 Markdown，来源记录和当前草稿不变；创建不切走草稿，重开正文与原回执一致。

均需 UI/AI/MCP 查询、取消、原任务重试、撤权/超预算/半帧/未知 usage/冲突/幂等/容量失败/重载恢复负例；一次生成、不自动收费重发。真实端点和界面端到端通过后才算功能验收，不能仅凭 JSON 校验。

`node scripts/check-writing-actions.mjs` 已纳入 run-checks：严格编译 schema、两例通过、namespace/重复来源与动作、source/parameter 引用、默认值、output 类型/标题目标；内置变异负例保证拒绝，不把错误夹具通过当成功。此脚本是 Node 设计检查，不是产品运行时验证/授权。新包格式变更须同步 schema/脚本/夹具，不能只改 prose。

R2 只有在出现明确“声明式数据+官方适配器无法满足”的需求且收益/成本清楚时才考虑 [R3](EXECUTABLE_EXTENSIONS.md)；完全可以长期停在 R2。
