# AI/MCP：实施与验证边界：business

[返回总览](verification.md)

## Markdown + 独立导图业务闭环（2026-10-28）

本轮仅完成独立 Markdown/导图的核心业务工具，不扩展全 343 动作；21 个严格契约工具，矩阵 36 动作 partial、严格完成仍 0。**原 T14 发布阻断保留。**

- 应用层新增 `mindmapCommands.test.ts`：14 个组合用例，真实迁移后的 SQL ledger，合成导图领域端口；覆盖完整中文多层创建/范围核验、创建不切活动草稿、同操作原参幂等/异参拒绝、批次全预检/单撤销、并发冲突不重基线、原领域回执与重启原固定保存恢复、导图独立对象/动作/草稿权限、授权收窄、仅导图授权取消排队、检查点后撤销保存 guard、路径注入拒绝和可信导出续办。原生导图发布增加真实文件身份/内容篡改回读负例。
- 隔离真实桌面：`docs/audit/mcp-documents-20261028-183159/`，独立 appId/EXE/存储；每次写入和正常关闭前核对 PID、EXE、StartTime、appId、真实 SQLite 路径。SDK 外部进程经过 EXE bridge→named pipe→renderer→现有事务，共创建阶段 24、重开阶段 11 项通过；正常退出后两次物理库只读核验均通过。
- 实际创建《项目实施计划》CRLF/Unicode Markdown 和五个分支、每支两个子主题的 16 主题导图；结构编辑后 17 主题、right 布局，原 operationId 保存到 revision 2，UI 打开定位。核对全部分页、原领域 requestHash/receipt 与持久操作记录，重开仍存在。
- 两份源导出须可信面板批准，复用原生选择边界（此自动测试仅独立 appId 使用合成选择夹具，**不等同真人操作原生对话框验收**）；真实发布 `.md` / `.mosaicmap`，从磁盘完整回读、哈希/字节数与固定保存快照一致。现有不覆盖/目录钉定边界保留；不增加任意路径工具。
- 实际 `codex-cli 0.165.0-alpha.1.2` 独立无凭据配置经 `mcp add` 创建配置，app-server 返回全部新增工具 schema；证据 `documents-codex-discovery.json`。该过程**没有模型 turn，不证明模型理解和完成任务**，不将工具直调折算为模型会话。
- 首轮 `mcp-documents-20261028-183000`：24 项业务检查通过，物理校验器将 Windows 扩展路径与普通路径误判为不同；已改用实际文件身份等价校验。该轮 finally 恢复默认构建时还出现一次 notices 文件写入 UNKNOWN，原日志保留；不删除失败或补算重开通过。首轮物理核验修复后补查通过，正式结论使用完整重跑目录。

仍待验：用户提供合适的独立模型配置后的真实 Codex 完整模型会话；真人授权/原生文件对话框体验、真实 IME/读屏/物理 DPI；跨用户/远程与安装升级/断电等原门槛。UI/第二客户端并发、取消、授权及原保存恢复本轮有应用测试；新增导图的全部跨进程故障组合并未穷举。文件发布前重启丢失原生目标授权时保留 unknown，不自动重选目标；不能把领域保存恢复通过扩张为全部文件故障均已恢复。

复现命令见 DEVELOPMENT 和 clients。真实模型验收应由用户在专用 Codex 配置中提供可用模型认证，复制当前实例配置、可信授权，再提交 clients 内的双文档提示词；核对实际模型 turn、工具轨迹、软件 UI、原回执和重开持久性。不得读取现用密钥、用 mock 或 app-server 直调代替。

最终桌面复验使用 `docs/audit/mcp-documents-final-20261028-185003/`：创建阶段 26、正常重开阶段 13 项，合计 **39 项通过**，两次退出后物理核验通过，默认 Release 恢复成功。补充实际面板 TOML 由 Python tomllib 解析并逐值比较 Windows command/args、真实 MCP emoji 范围读取、软件中导图定位截图；Codex discovery 仍只记宿主发现，不记模型会话。应用层最终还覆盖仅导图许可下的 SQL 任务分页/游标隔离、未提交新建导图重启原任务续办，以及撤销后已提交丢回执的可信 UI 核实（零额外写入）。

最终 Full runner：`docs/audit/checks-20261028-185322-d4030f1e/`，**10/10 检查通过**：能力矩阵、类型、lint、前端 949、集成 128、生产构建、Markdown/导图 Worker、Rust 96、Release no-bundle。`git diff --check` 无空白错误。本轮保留全部未提交工作；未提交、未发布，也未改现用 Codex 配置。


## 2026-11-12 Drawnix 独立增量

当前矩阵为 440 动作、138 项部分接入，严格完成 0；renderer 传输增加独立 `whiteboards_v1`，当前共 38 工具。旧 v1 输入/输出、scope_get.actions 与错误枚举冻结。白板 UI/AI/MCP 共用 handler，项目/对象/动作独立授权，文件与文档切换需可信确认续办。最终真实合成 WebView2/SQLite/stdio 桌面 47 项通过（运行时错误 0），含回执/重复身份/非活动与未授权资源拒绝；完整范围及桌面性能见 [白板专项](../verification/whiteboards.md)，真实模型与系统 IME 未完成不登记全功能通过。

v4 备份包含已保存白板和资源，原 `workspace_backup` v1 不返回新增白板数据；独立 `workspace_backup_v2` 适配器有单测，尚未注册外部传输，保持覆盖清单 missing。用户可在既有可信备份 UI 完成；不能将该适配器描述成外部 MCP 已通。
