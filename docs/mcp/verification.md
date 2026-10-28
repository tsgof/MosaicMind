# AI/MCP 基线与笔记实验链路验证

2026-10-28。阶段 0 基线已建立；阶段 1 部分贯穿链路可运行，**尚未达到阶段 1 完整验收门槛**。阶段 2–5 未完成，不声明全功能可操作或商业发布就绪。

## 本轮可核验结果

- 能力矩阵：339 个具体动作，10 项部分接入（2.95%），严格完成 0 项。该统计把全部生命周期/安全/宿主门槛作为完成要求；30 项桌面检查不是 30 个完整能力。
- 8 个严格 schema 工具：notes_list/read/open/create/patch/save/markdown_copy、operations_get。权限来自 native 连接和可信 UI；局部补丁走挂载编辑器事务，创建和保存复用现有工作区/Repository 入口。其余 UI/内部 AI/局部 Tools 尚未全部收敛。
- Windows bridge：同一 EXE 的 stdio 模式、overlapped named pipe、owner/SYSTEM DACL、拒绝远程、原生 PID、独立实例选择、不初始化 Tauri/SQL、不启动应用。
- 有损副本确认：5 分钟期限，绑定原 operationId、目标、会话、本地版本、固定转换快照和授权对象身份。MCP 无批准工具；可信窗口继续原任务，模型查询原结果。变更、到期、撤销和拒绝均不创建副本。

最终桌面证据：忽略目录 `docs/audit/mcp-phase1-20261028-4/`，前一同口径通过轮 `mcp-phase1-20261028-3/`。两轮均 **30 项通过、0 项失败**，使用独立 appId、合成库，写入和关闭前核实 PID、EXE、StartTime、应用身份与存储；都正常关闭。另以只读物理 SQLite 连接核对：3 份笔记、主笔记 revision 3、精确 CRLF/Unicode/组合字符/尾空格/未知围栏；旧富文本原字节和 revision 1 保留，新 Markdown 副本真实存在，integrity_check=ok。

外部进程场景：官方 SDK `@modelcontextprotocol/sdk@1.32.2` 的 stdio 子进程完成 initialize/tools/list/call/结构输出校验；独立无 SDK 客户端完成现代生命周期 -32601 回退、固定协议协商、第二客户端未继承授权、共享会话读写与过期冲突。共同完成创建/幂等重放/异参拒绝、源文读取、局部编辑、原回执保存、UI 同步、关闭重开、可信确认继续、授权撤销。测试用 CDP 只驱动隔离可信 UI 和观察状态，产品通路不依赖它。

## 保留的失败

`mcp-phase1-20261028-1` 保留第一次外部 SDK initialize 超时（此前类型/lint/cargo check 均通过）。字节探针将问题定位为同步 Windows File/try_clone duplex ReadFile/WriteFile 阻塞；改为 Tokio overlapped ClientOptions 后，`-2` 的 16 项原子集通过，`-3/-4` 扩展矩阵通过。失败应用经身份复核后正常关闭，没有强杀真实应用；独立无库 byte probe 的模式/路径/PID/开始时间核对记录也保留。此失败证明 `handle()` 成功不足以替代外部通信。

确认服务单测初次运行时，Node 测试环境缺少生产 Markdown Worker，副本资源核对返回 unknown；测试使用真实 analyzeMarkdown 的明确适配后重跑通过，没有删除生产资源检查或把 unknown 改为成功。

## 验证范围与未过门槛

| 项目 | 当前证据/缺口 |
|---|---|
| 单测 | 严格参数/未知字段、无授权不查库、越项目/对象/草稿、异步收窄授权、原请求幂等、跨客户端异参 ID、IME 忙碌继续、丢回执、过期 revision、可信确认变更/期限/撤销/拒绝；真实 CodeMirror 的 CRLF、选区映射、单次撤销和实例保留 |
| 原生 | owner 正例连接、listener 抢占拒绝、异步双向字节、非法 endpoint 在 Tauri/SQL 初始化前拒绝；跨用户/远程负例仍待验 |
| 全工程 | 最终 Full 的 10 项全部通过（含能力 CSV 一致性检查）；前端 67 文件/914 测试，Rust 92 测试，集成、构建、两类生产 Worker、Release no-bundle 均通过。证据 docs/audit/checks-20261028-145040-6463bf2d/。桌面 -4 后增加的授权收窄结果检查、标准 _meta/ping 校验由该最终工程测试验证，未另称新增桌面场景已验 |
| 持久恢复 | 现有笔记/副本原子回执与草稿恢复继续生效；外部连接 operation 表尚为内存，断连/重启后的统一查询和完整原任务恢复未完成 |
| 取消与未知 | 断连不假称业务取消；保存提交不可回滚。取消通知目前仅接收、未提供可取消查询和统一应用 taskId/state 查询；仍是阶段 1 缺口 |
| 权限与确认 | 当前面板项目全部笔记预设；服务支持对象白名单，UI 尚缺收窄控件/自动化预设。确认继续只覆盖有损副本，尚无持久通用确认任务 |
| 宿主 | SDK 与 minimal 实测不等于 Codex/DeepSeek Harness 实测。Harness 仓库/版本/配置已核对，实际业务待验；Codex 官方文档请求受 403 限制，未猜配置、未改现用配置 |
| 性能与人工 | 本轮未做频繁查询、大文档/图、多连接长期运行性能测量，不能挪用旧 UI 数据。真实 IME/读屏/DPI/断电/安装升级仍待验 |

正式发布仍受 STATUS 原 T14 阻断、关闭超时根因与原生内存未归因等约束。矩阵、[架构](architecture.md)、[接入](clients.md) 是继续阶段 1 的入口；只有完整门槛通过后才进入后续阶段验收。
