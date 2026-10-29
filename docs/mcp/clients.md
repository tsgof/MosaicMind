# 接入与宿主实测边界

2026-10-28。当前为实验实现；默认关闭，不代表正式发布或全部宿主兼容。

本轮用户已确认没有专用隔离模型配置；完整模型会话仍待验，不读取现用登录或密钥。官方 Codex MCP 页面再次返回 403，配置以当前 CLI help 和重新生成的 app-server schema 交叉核对，资料见 `docs/audit/mcp-gates-docs-20261028/`。本机 Codex 版本仍为 0.165.0-alpha.1.2；Harness CLI 的公共 latest/alpha 分别为 0.2.1-rc.2/0.2.2-alpha.2，未执行完整 CLI；插件实际安装 0.2.2-alpha.2，官方 client 实际安装 2.2.0（registry latest 2.4.0 不是实测版本）。

真实 renderer 异常退出后可通过页面重载恢复；旧原生传输在新主页面开始加载时停止。恢复后的面板默认关闭，必须重新启用并配置新 endpoint、显式重新授权；不会自动继承原主体许可或批准。原任务查询/恢复仍使用原 operationId，详见 verification 的追加证据。

## 本地 stdio

1. 启动 MosaicMind，明确选择项目，打开「AI 与外部连接」，启用本地连接。
2. 将面板给出的 `command` / `args` **原值**配置到宿主；command 是当前运行 EXE，endpoint 只对应本次应用实例。安装使用安装目录 EXE，不使用源码、npm 或开发服务器。
3. 宿主启动 bridge 后，在应用窗口核对连接 PID，选择只读/可编辑、独立草稿权限，必要时按对象/动作收窄。恢复旧任务须显式选择原主体；默认新主体不继承。PID 不证明模型或厂商身份。
4. 调用 notes_list → notes_create → notes_open → notes_read(draft) → notes_patch → notes_save → notes_read(saved)。局部补丁返回 draft_applied，不等于保存；只有核实原请求回执才返回 committed。
5. notes_markdown_copy 请求有损转换时，应用显示固定目标/操作及期限；用户明确确认后自动继续原 operationId，通过 operations_get 查询结果。工具参数不能批准。

应用关闭/升级/重启或服务重新启用后，旧 endpoint 失效。bridge 不启动应用、不选择默认库、不关闭应用。断连/停止撤销连接授权。用户在可信 UI 显式重新授权原主体后，可在当前范围内用 scope_get 和 operations_get/list/retry/cancel 核实、分页、续办或取消原任务；新连接不能靠显示名/PID/operationId 继承权限。确认须重新审阅，原批准不继承；补丁结果不明不能重放。界面也支持分页任务查询/原重试/取消。覆盖笔记及独立导图核心子集；文件原生目标的重启限制见下文，不是全领域任务恢复服务。

本机 MCP 读取正文仍可能使正文进入宿主云端。授权前应了解宿主数据处理方式；MosaicMind 无法获知宿主取得数据后的去向。工具没有凭据读取、SQL、Shell 或任意文件路径能力。

## 已核对的宿主

| 客户端 | 版本/来源 | 传输与证据 | 状态 |
|---|---|---|---|
| 官方 TypeScript SDK Client | `@modelcontextprotocol/sdk@1.32.2`，tooling/mcp 锁文件 | 真实启动 EXE 子进程→pipe→renderer→Repository；见 verification | 本轮笔记子集通过，不等于完整产品验收 |
| 独立 minimal client | scripts/mcp-minimal-client.mjs | 不依赖 MCP SDK，独立 stdio 进程，现代 discovery 拒绝/旧 initialize 协商、严格 JSON stdout、第二客户端读写/冲突 | 本轮子集通过 |
| Codex | 本机 `codex-cli 0.165.0-alpha.1.2` | 实际 CLI help、mcp add、app-server generate-json-schema 核对参数；子进程独立 CODEX_HOME，无真实凭据；app-server 实际 mcpServer/tool/call 完成笔记业务 | app-server 业务子集通过；未运行模型完整会话 |
| DeepSeek Harness | 指定仓库 commit `f3803c96974ad4a94195fb97e5c637e9c2a3afe3`；发布 MCP plugin `@deepseek-ai/dsh-mcp-client@0.2.2-alpha.2`，官方 client `2.2.0` | 独立 Node 24.14.0，真实 Cordis Context/SystemPrompt/ToolRuntime/NativeToolExecutor 和发布插件；ctx.tools.execute → MCP → 应用完成笔记业务 | 插件/运行时子集通过；未运行完整 dsh CLI/模型会话 |

SDK v1 README 明示该分支是维护线、最高覆盖 2025-11-25，本产品固定协商 2025-06-18。没有以 SDK 主线/最新规范代替实际版本。生产端是受限手写协议，不宣称采用官方 SDK Server。工具资源、订阅、prompts、协议级 tasks 和 HTTP 均未声明。

DeepSeek **Harness** 原生支持 MCP，无需另造产品 tool-call 薄桥。真实插件已走临时探测进程→server/discover -32601→旧 initialize 回退→正式连接，并验证正式连接起初无授权；探测进程权限不继承。自动重连生成新 clientId，须可信 UI 重新授权。当前验收关闭自动重连，尚未覆盖 Harness 自动重连/全部确认冲突恢复矩阵。

Codex 官方 MCP 页面与 `.md` 本轮重试仍为 403；该限制不等于 Codex 不支持。实际配置与调用来自本机 CLI 和生成 schema，原始资料在忽略目录 `docs/audit/mcp-continuation-docs-20261028/`。没有猜配置、改用户现用配置、登录或读取真实凭据。Codex 会请求未声明的 resources/list/templates 并记录 -32601 警告，当前仅 tools，不为消除日志虚增资源接口。

Harness CLI 包名是 `@deepseek-ai/dsh`（查询版本 `0.2.1-rc.2`），不是无 scope 的同名 `dsh`。插件版本不能代替 CLI 版本。当前验证脚本是外部测试宿主装配，不是新生产业务层，也不模拟 LLM。

## DeepSeek Harness stdio 配置（插件运行时已测）

以下结构来自其 [MCP client README](https://github.com/deepseek-ai/deepseek-harness/blob/f3803c96974ad4a94195fb97e5c637e9c2a3afe3/packages/mcp/mcp-client/README.md)，应放入目标 Cordis scope；command/args 必须替换为面板原值，不能复制占位符启动。

```yaml
- id: mosaicmind-mcp
  name: '@deepseek-ai/dsh-mcp-client'
  config:
    serverName: mosaicmind
    transport: stdio
    command: '<面板给出的 command 原值>'
    args: ['--mcp-stdio', '<面板给出的本次 endpoint>']
    failOnStartupError: true
    reconnect:
      enabled: false
```

关掉 reconnect 是当前「断连即撤销、实例 endpoint 易失」策略的配置示例，不是 Harness 的默认值。文档还提供 toolCallTimeoutMs、cwd/env 等，但本应用不需要通过环境变量传明文凭据。Harness 暂不支持其文档列出的 human-input elicitation、协议任务/订阅；本应用确认始终在可信窗口，不能依赖宿主弹窗。

## 复现

安装验证客户端：`npm ci --prefix tooling/mcp --ignore-scripts`。工程使用根 `npm ci`；不把 SDK 加入产品运行时。

```powershell
python scripts/mcp-capabilities.py --check
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/run-checks.ps1 -Full
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/run-mindmap-validation.ps1 -Attempt <全新审计目录名> -CdpPort 19861 -SoakMinutes 0 -Driver scripts/mcp-desktop.mjs -Phases features
python scripts/check-mcp-database.py docs/audit/<同一全新审计目录名>
```

完整专项在 PowerShell 中传 `-Phases @('features','crash-ready','crash-recover','reopen','lifecycle')`。真实宿主测试需独立安装上述 Harness 插件和 native executor，通过 `MOSAICMIND_MCP_HARNESS_RUNTIME` 指向专用验证目录，`MOSAICMIND_MCP_HOST_NODE` 指向满足版本要求的 Node（本轮 24.14.0）；不使用用户全局配置或真实密钥。缺环境时原始失败和未验状态必须保留，不能跳过后宣称宿主通过。

桌面 runner 使用独立 appId 和合成库，校验 PID/EXE/StartTime/应用身份/存储后才写入；结束前重新核对，只有 crash-ready 强制结束已核实的合成实例，其余正常关闭。CDP 只控制测试 UI/观察或暂停 renderer，产品接口不依赖 CDP/DOM/模拟输入。此验证不代表真实断电、人工确认可用性、IME、读屏、安装或升级验收。

## 安装、升级和诊断

stdio bridge 与应用在同一 EXE，未来沿用同一签名和安装升级路径；本轮未新增安装器操作，不能认定 NSIS 的干净安装/升级已通过。遇到连接失败先确认应用已运行、面板已启用且 endpoint 为当前实例；停止/重新启用后重新复制配置和授权。

错误发生时保留 operationId，先查原操作。unknown 不等于失败，不能换 operationId 重新创建。关闭受保护草稿仍交给现有保存/恢复协议；不提供 forceQuit。面板只留本次进程最多 100 条状态元数据，当前没有持久连接审计和诊断导出功能。不要把正文、密钥或完整工具 IO 粘贴到诊断日志。

## Markdown 与独立导图闭环（2026-10-28 增量）

连接面板现在同时提供通用 JSON 和 Codex `config.toml`，值来自当前实例真实 EXE 与 args，Windows 反斜杠由 JSON/TOML 基本字符串转义，不使用占位路径。仅供用户手动复制；不修改现用 Codex 配置、不读取登录或密钥。本机 `codex-cli 0.165.0-alpha.1.2` 的 `codex mcp add --help` 核实 `codex mcp add <NAME> -- <COMMAND>...`；验证脚本只在独立子进程配置目录执行。官方 MCP 页本次仍返回 403；真实模型会话单列待验。

1. 启动应用并选定明确项目（也可明确选择“未归属内容”），打开“AI 与外部连接”，启用 MCP。
2. 复制面板 Codex 配置到专用测试配置，启动 Codex 连接；应用必须保持运行。
3. 在可信应用窗口核对连接，勾选读写；**另勾选“独立授权思维导图”**，草稿读取和源文件导出均独立勾选。对象收窄时笔记 ID、导图 ID 分开；创建新对象要求对应项目 all + read/create。
4. Codex 先 `scope_get`，使用 `notes_create` 和 `mindmaps_create` 保存两份独立文档。导图输入是平铺主题树：稳定主题 id、parentId、order、text，可选 note/collapsed；恰好一个根，父链无环。无需配置产品模型 Provider。
5. 核实 `committed`、稳定 noteId / `{kind:'mindmap',id}`、revision 与原领域回执，再以 `notes_read(saved,expectedRevision)`、`mindmaps_read(saved,expectedRevision)` 读完所有范围。导图每页在完整响应 1 MiB 预算内最多 128 个完整主题，页长可缩短，必须沿 nextOffset 继续，nextOffset=null 才读完；高级关系与背景二进制不包含在该范围 API，明确返回数量/存在标志。
6. `notes_open` / `mindmaps_open(topicId)` 在软件打开定位。当前草稿/IME 阻止导航时，先在软件处理，再重试；不丢弃草稿。
7. 编辑笔记用 UTF-16 expected 原文补丁及 session/version 前置条件；导图用 `mindmaps_edit` 一次批量预检/应用。查询 `notes_state` / `mindmaps_state` 后固定快照保存，draft_applied 不等于 committed。自动保存可能先完成，须以真实状态及原回执为准。
8. 可选 `documents_export_source` 只接受对象、固定 revision 和 operationId；在应用面板逐任务确认，再由原生对话框选择**新目标**。不接受模型路径，沿用不覆盖规则；`operations_get` 核实实际发布与 SHA-256/字节数。`.mosaicmap` 始终包含完整源结构；不接入本轮以外的图片/PDF。

可直接给 Codex 的提示词：

> 在当前明确授权的项目中创建《项目实施计划》Markdown 笔记和一份独立思维导图。导图包含目标、阶段安排、技术方案、风险、验收标准，每个分支至少两个子主题。先查授权，只通过 MosaicMind 正式 MCP 工具操作；使用稳定主题 ID，保存两份文档，核实原回执与 revision，再按固定版本分页读完全部内容并在软件打开定位。遇到草稿、冲突或人工确认就说明下一步，不覆盖用户内容。若我要求导出，则请求源文件导出并等待我在软件确认和选择目标。

断连即撤销；实例 endpoint 失效后必须重新复制配置、重新授权主体。重启后查询原 operationId；未确认的导图保存可按原固定意图续办。文件选择授权属于原生运行时：发布前重启且原生目标身份已失时只报告 unknown，**不会重选目标或重复发布**；需要用户核实旧文件，不能把持久元数据当作重新读取文件的权限。

原文范围读取的 offset/nextOffset 都是原始 UTF-16 坐标；不要自行按字节或 LF 重新计数。页尾可能为避开 CRLF/代理对而缩短，必须沿返回的 nextOffset 继续；若 limit=1 无法读取完整字符，增大到至少 2。只有 nextOffset=null 才完成该快照核验。

## 2026-10-29 兼容与维护

仍固定 MCP 2025-06-18 与 v1 应用信封，共 23 工具。无参数 scope_get 可以省略 arguments；显式 null 或必填参数缺失仍由严格 schema 拒绝。tools/list 提供按命令类别生成的对象输出 schema，不新增 resources/prompts/tasks 能力。内部异常只返回脱敏错误；传输失败不等于业务失败，保留 operationId 查询原任务。

mindmaps_read 的 limit 为 1–128，默认 128；可选 summary=true（只要 header/计数）、topicIds、subtreeId，过滤范围内 offset/total；summaryOnly 明示省略主题。单个最大合法主题仍能进入帧预算，超大结果会缩页；高级关系/背景仍须完整源文件导出。普通已保存页使用原生范围查询，SQLite 仍需解析 snapshot_json；未引入全图 JS 缓存。

mindmaps_list 首页返回 mapListVersion。续页传 offset 和 listVersion=前页版本；任何导图写入使 epoch 变化，须从首页重读。旧客户端缺版本的 offset>0 明确返回 invalid_arguments；不能将其当空页或完成。新版 schema/说明已同步发现接口；不改变原有 operationId 指纹归一化语义。

operations_capacity 返回同库全局聚合计数与存储字节（metadataBytes 含 metadata UTF-8 及 gzip 结果的 base64 实际字节），不含其他主体/对象详情；不是磁盘物理大小。operations_maintain 需项目全部对象 read/edit，当前主体/项目每批最多 50 个合格终态，返回真实 maintained 数，可重复直至 0。终态结果无损压缩，不省字节则原样归档；保留所有身份和原回执，读取透明还原，不需要文件/上传确认，不会清理 unknown/恢复输入。活动上限 4096，永久身份无终身条数硬限；磁盘满须先释放外部空间，再查/重试原任务。

恢复主体显示可信窗口设定的名称、建立时间和最近授权时间，scope_get 仅返回本次已授权主体的这些显示信息；旧主体建立时间标未知，不据此继承许可。原生 EXE/启动时间仅为本地 bridge 的进程观测，签名标未核验，不证明宿主厂商或连续存活。稳定实例定位本轮未启用；端点失效按面板重新启用、复制当前配置、连接并明确授权。
