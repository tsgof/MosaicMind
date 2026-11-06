# D02 SQL 启动验证

> 2026-11-05 决定：用户取消 D02 历史失败调查和后续专项工作。以下为既有轮次的历史记录，其中当时提出的下一步不再执行；根因未确认，取消不表示已修复或验收通过。

日期：2026-11-04。状态：**in_progress；历史启动根因未确认**。本轮用隔离桌面 runner 证实 SQL plugin preload 的阶段边界，复现了受控数据库锁失败，并验证了正常启动、编辑保存、重启回读和失败清理。受控失败不是 2026-10-29 PermissionDenied / SQLite unable to open database file 的根因证明。

2026-11-05 guest-local 续测：未发现已提升的桌面窗口，按备用方案重建独立 appId、Release EXE 与 guest-local native 路径边界；合成 DB 与 EXE 传输前后哈希一致。VM 内一次健康启动：native database-open 0.9484 ms、migration 4.8018 ms，均成功；renderer-ready 与 recovery-check 成功，正常关闭 61.0725 ms，候选进程、专属 WebView、监听器和 DB/TEMP 释放检查通过。历史路径与权限条件未确定，未做猜测性复现或产品修复，D02 仍为 in_progress；本轮未重跑 Full。详见[本轮索引](../audit/D02-20261105-guestlocal-1428/INDEX.md)。

2026-11-05 VM 传输续查确认专用 Win11 VM、来宾身份与共享映射可用，候选 EXE/合成 DB 已经主机侧哈希校验并放入共享目录。但候选嵌入的 `C:\\Users\\LCX\\...` 路径在来宾不存在，标准账户不能在 `C:\\Users` 下创建；HyperHand 管理员命令触发 UAC 后两次超时，未能复制到目标根。没有修改 UAC/ACL，没有在 VM 中启动候选或写 DB，因此本轮没有 native 阶段结果，历史根因仍未确认。下一步通过 VM 桌面已有管理员授权建立原绝对路径并复制后核验 guest SHA256；若不可行，则为 guest-local 根重建候选配置/native boundary。详见[VM 传输续查索引](../audit/D02-20261105-140847/INDEX.md)。

本轮证据与逐次 attempt 索引：[D02-20261104-202740-4a033957](../audit/D02-20261104-202740-4a033957/INDEX.md)。原始日志、截图、数据库、进程快照与构建材料保存在该忽略目录；旧评估 [D02-20261104-01](../audit/D02-20261104-01/assessment.md) 不被覆盖。

2026-11-04 21:02 环境续查仍未获得可用的独立 Windows VM/测试账户：Hyper-V cmdlet 可见但 `Get-VM` 因权限不足失败；本机虽报告 `HypervisorPresent=True`，不代表存在可还原 VM。`CodexSandboxOffline` 与 `CodexSandboxOnline` 本地账户虽启用，但未确认其为历史测试身份或可用的隔离测试会话，因此没有切换账户。未改 ACL、账户或 VM 配置，未启动/停止进程。环境事实与下一最小实验见[本轮环境续查索引](../audit/D02-20261104-envcheck-210246-7f9c2a/INDEX.md)；先前隔离桌面实验见[实验索引](../audit/D02-20261104-202740-4a033957/INDEX.md)。D02 继续 `in_progress`，不以受控 code 14 替代历史根因复现。

2026-11-04 21:11 只读环境复核仍未确认可还原 VM 或独立测试会话；`Get-VM` 权限错误和账户检查结果见[本轮环境索引](../audit/D02-20261104-envcheck-211138-b4c17d/INDEX.md)。本轮未运行桌面实验或 Full。下一轮需先取得可用隔离会话，再还原历史 appId、配置、解析路径和权限条件，按 runner 守卫记录身份/路径、native 阶段与释放状态。D02 仍为 `in_progress`。

2026-11-04 21:16 环境仍不可用：Hyper-V `vmms` 服务运行但 `Get-VM` 权限不足，不能据此确认 VM 可还原。为下次复现准备，`scripts/d02-process.ps1` 的 Launch 现在会在候选启动前写入 `environment.json`，记录身份、token groups、当前/候选 TEMP/TMP、候选路径/ACL 和证据卷空间；快照失败会阻止启动。PowerShell parser 与合成夹具上的函数级快照冒烟通过，未在桌面候选上实测；本轮未跑桌面或 Full。详情见[本轮准备索引](../audit/D02-20261104-envcheck-211603-6c2f11/INDEX.md)。D02 继续 `in_progress`。

2026-11-04 21:21 通过 Hyper-V CIM/WMI 和卸载注册表做只读交叉发现：CIM 仅返回宿主、未返回 VM 或 Hyper-V 管理服务实例，注册表未见 VMware/VirtualBox 产品；`Get-VM` 仍因权限不足失败。该账户无法确认是否存在不可见 VM，更不能证明可还原，因此仍按环境阻断处理。没有运行候选或 Full。详见[环境发现索引](../audit/D02-20261104-env-discovery-212131-a8e4d1/INDEX.md)。D02 保持 `in_progress`。

2026-11-04 安装 HyperHand v0.6.1 并注册 Codex 全局 MCP。服务和本机 loopback MCP 握手通过；只读枚举发现唯一 VM 为 Off 状态的 Ubuntu 22.04，不作 D02 验收、不启动。HyperHand 工具需刷新当前 Codex 桌面会话后才能在工具目录中使用。该端点无认证，虽仅绑定 `127.0.0.1`，任何本机进程都可调用；D02 需专用可还原 Windows VM。安装校验、服务身份、资产哈希、VM 清单结果和卸载回退命令见[HyperHand 安装索引](../audit/D02-20261104-hyperhand-214614-9ca3e7/INDEX.md)。D02 仍为 `in_progress`，历史根因未确认。

候选是独立 appId `com.mosaicmind.releasesmoke.d02.run022026110420274040339572072b2`，EXE `bin/mosaicmind.exe`，SHA256 `AE99F82BFCBA04A17B1ED8D6B2EC2A4F004D8F640F9B18C5129E74C5371D58A4`。数据库与 Tauri config 位于 `storage-final`；WebView user data 位于 `webview-final`；TEMP/TMP 位于 `temp-final`。native 边界插件在 SQL preload 前记录 Windows PID/StartTime、EXE 哈希、appId、规范化路径并拒绝越界。审计候选使用锁定版本 SQL plugin 2.5.0 副本，计时和记录实际 connect/migrate future，不打开探针连接。正式源文件、SQL 插件及 0001–0020 迁移未改。系统安装的 WebView2 runtime 为只读外部依赖；本机 runner 不构成独立账户或 VM 沙箱。

健康路径：空库首次启动应用 20 条迁移并进入 renderer；同一 DB 再启动成功；首次编辑经原保存协调器写入，正常关闭后重启回读相同 ID、正文和 revision；最终候选共三次独立健康启动。另一次 close-protection 监听注册受控失败，阶段诊断给出 `D02_LISTENER_REJECTED`，owner 数归零且一个已注册监听完成 add/remove；显式重试后 close/progress 监听各一个，无重复。健康关闭分别为 140.0431、115.6568、113.5041 ms，均正常关闭且未强制结束。

受控数据库打开失败：PowerShell 持有本轮合成 DB 的 `FileShare.None` 只读句柄。native `database-open` 在 1474.4021 ms 失败，SQLite code `14`；错误链为 `error returned from database: (code: 14) unable to open database file` → `(code: 14) unable to open database file`，Rust Debug 为 `Sql(Database(SqliteError { code: 14, message: "unable to open database file" }))`。panic 包装为 `PluginInitialization("sql", ...)`。没有 migration 或 renderer 阶段；锁释放后文件 SHA256 前后相同，该 EXE/DB 随后成功启动。它只证明独占文件句柄下的失败阶段和错误链，不证明历史故障成因，也未分别注入 ACL、磁盘满、迁移损坏或恢复失败。

Full 11 项全部通过：前端测试 989、集成 129、Rust lib 102，lint/typecheck/build、两个 worker 和 release 均通过，详见本轮 `checks-full/results.json`。历史 16:48 Full 不作为本轮结果。失败 attempt 退出后核对了 PID/EXE/StartTime、WebView 子进程零、CDP listener 零、SQLite 独占打开与 TEMP rename 往返；renderer 重试另核对了 attempt owner 和 listener add/remove。

下一步是在可还原 Windows VM/已确认独立测试会话中，以可恢复的历史 appId、配置、解析后路径和权限条件做最小复现；启动前记录有效身份、ACL、磁盘空间和路径存在性，使用既有 native preload 阶段诊断定位 app-config 创建、database open、migration 或 recovery。仅当阶段、脱敏错误链、路径边界及重复性共同确认根因后，才实施最小修复。现有 runner 的身份/路径守卫与 native 阶段记录能力见[本轮环境续查索引](../audit/D02-20261104-envcheck-210246-7f9c2a/INDEX.md)。上一轮新增 runner 文件为 `scripts/d02-*`；`src/startup/` 与 `src/main.tsx` 是保留的 D01 工作，本轮没有改动。回退本轮文档编辑时保留先前用户改动及审计证据/数据库。本轮没有新增产品修复或迁移，没有提交、推送或发布。
