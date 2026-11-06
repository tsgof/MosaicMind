# D03 原生测试环境与资源释放

2026-11-05：D03 进行中，历史失败根因尚未确认。

使用本轮审计目录中的独立 TEMP/TMP，原失败备份用例 `independent_restore_preserves_revision_gaps_hashes_and_followup_save` 与导出用例 `directory_publication_handles_utf16_name_lengths` 分别单跑，各 1/1 通过；Rust lib 默认并发 102/102 通过。备份用例第一次误加 `--exact` 运行了 0 项，随后已修正并运行 1 项。原始日志见 `docs/audit/D03-20261105-144906-5897b406/`。

`powershell -NoProfile -ExecutionPolicy Bypass -File scripts/run-checks.ps1 -Full` 本轮 11 项命令退出码均为 0，包括 Cargo 与 Release；结果及日志见 `docs/audit/checks-20261105-145015-fe7eb31b/`。这证明当前环境下该命令完成，不证明历史环境问题已定位，也不代替桌面或人工验收。

检查脚本仅在 Cargo 子进程运行期间将进程 TEMP/TMP 指向当轮检查证据目录下的 `native-temp`，结束后在 `finally` 恢复；目录保留供检查，本轮 Cargo 后为空。没有修改产品代码或测试断言。回退时移除 `scripts/run-checks.ps1` 中 TEMP/TMP 保存、设置和恢复的本次改动即可；保留现有其他工作。

当前系统 TEMP 的 ACL 显示当前用户有 FullControl，但不能据此推断 2026-10-29 的权限状态。备份清理占用和导出发布权限错误本轮未重现，无法区分历史环境与句柄生命周期原因；尚需可靠的失败环境或可重复证据，不能宣布 D03 验收完成。
