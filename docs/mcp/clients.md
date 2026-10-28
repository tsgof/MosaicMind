# 接入与宿主实测边界

2026-10-28。当前为实验实现；默认关闭，不代表正式发布或全部宿主兼容。

## 本地 stdio

1. 启动 MosaicMind，明确选择项目，打开「AI 与外部连接」，启用本地连接。
2. 将面板给出的 `command` / `args` **原值**配置到宿主；command 是当前运行 EXE，endpoint 只对应本次应用实例。安装使用安装目录 EXE，不使用源码、npm 或开发服务器。
3. 宿主启动 bridge 后，在应用窗口核对连接 PID，选择只读/可编辑和独立草稿读取授权。PID 不证明模型或厂商身份。
4. 调用 notes_list → notes_create → notes_open → notes_read(draft) → notes_patch → notes_save → notes_read(saved)。局部补丁返回 draft_applied，不等于保存；只有核实原请求回执才返回 committed。
5. notes_markdown_copy 请求有损转换时，应用显示固定目标/操作及期限；用户明确确认后自动继续原 operationId，通过 operations_get 查询结果。工具参数不能批准。

应用关闭/升级/重启或服务重新启用后，旧 endpoint 失效。bridge 不自动启动应用、不选择默认库、不关闭应用。断连/停止撤销连接授权。当前外部操作查询只限同一连接/进程；持久保存和副本继续沿用既有 journal/原回执/文件菜单恢复，但尚不能把它宣传为完整外部任务恢复服务。

本机 MCP 读取正文仍可能使正文进入宿主云端。授权前应了解宿主数据处理方式；MosaicMind 无法获知宿主取得数据后的去向。工具没有凭据读取、SQL、Shell 或任意文件路径能力。

## 已核对的宿主

| 客户端 | 版本/来源 | 传输与证据 | 状态 |
|---|---|---|---|
| 官方 TypeScript SDK Client | `@modelcontextprotocol/sdk@1.32.2`，tooling/mcp 锁文件 | 真实启动 EXE 子进程→pipe→renderer→Repository；见 verification | 本轮笔记子集通过，不等于完整产品验收 |
| 独立 minimal client | scripts/mcp-minimal-client.mjs | 不依赖 MCP SDK，独立 stdio 进程，现代 discovery 拒绝/旧 initialize 协商、严格 JSON stdout、第二客户端读写/冲突 | 本轮子集通过 |
| Codex | 本轮未运行外部 Codex 业务调用 | 官方文档 `developers.openai.com/codex/mcp` 及 `.md` 本轮均返回 403；没有据记忆编写配置或修改用户现用配置 | 待验 |
| DeepSeek Harness | 用户指定 `deepseek-ai/deepseek-harness`；核对 commit `f3803c96974ad4a94195fb97e5c637e9c2a3afe3` | 当前源码 MCP plugin `0.2.2-alpha.2`，依赖官方 client `2.2.0`；npm 查询 dsh 是 `0.2.1-rc.2`，不可混当同一版本 | 已核对原生 stdio 能力及配置，未运行 Harness 业务闭环 |

SDK v1 README 明示该分支是维护线、最高覆盖 2025-11-25，本产品固定协商 2025-06-18。没有以 SDK 主线/最新规范代替实际版本。生产端是受限手写协议，不宣称采用官方 SDK Server。工具资源、订阅、prompts、协议级 tasks 和 HTTP 均未声明。

DeepSeek **Harness** 文档确认原生 MCP，不需要另造 tool-call 薄桥；DeepSeek 模型/API 可用本身不是这个判断的依据。其 stdio 协商先创建临时探测进程，再创建正式进程；探测连接不应被误授权为正式调用者。现代 `server/discover` 返回 -32601，客户端应退回旧 initialize；具体 Harness SDK 的临时进程/回退仍需真机实测。自动重连会得到新的 clientId，当前必须在应用重新授权，不能沿用旧 PID 的权限。

## DeepSeek Harness 配置草案（字段已核对，执行待验）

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

桌面 runner 使用独立 appId 和合成库，校验 PID/EXE/StartTime/应用身份/存储后才写入；结束前重新核对并正常关闭。CDP 仅为该测试控制可信 UI/观察一致性，产品 MCP 接口不依赖 CDP、DOM 或模拟输入。此验证不代表人工确认可用性、IME、读屏、安装或升级验收。

## 安装、升级和诊断

stdio bridge 与应用在同一 EXE，未来沿用同一签名和安装升级路径；本轮未新增安装器操作，不能认定 NSIS 的干净安装/升级已通过。遇到连接失败先确认应用已运行、面板已启用且 endpoint 为当前实例；停止/重新启用后重新复制配置和授权。

错误发生时保留 operationId，先查原操作。unknown 不等于失败，不能换 operationId 重新创建。关闭受保护草稿仍交给现有保存/恢复协议；不提供 forceQuit。面板只留本次进程最多 100 条状态元数据，当前没有持久连接审计和诊断导出功能。不要把正文、密钥或完整工具 IO 粘贴到诊断日志。
