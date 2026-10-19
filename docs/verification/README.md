# 验收与清理记录

日常开发先读 ../STATUS.md。本目录只保留影响下一步决策的精简证据，不作为每次任务的必读上下文。

## T14 冻结依据

- acceptance-matrix.json：54 项原始矩阵，40 通过/1 失败/13 待验。
- verification-summary.json：结论与执行边界，releaseReady=false。
- performance-summary.json：包含失败轮次与完整慢样本口径。
- package-final-result.json：最终程序/安装包的哈希与未安装、未签名事实。
- t14-checks.json：原 T14 八项工程检查结果。
- manual-acceptance.md：人工待验步骤，包括用户确认无隔离环境后的安装/升级/卸载交付。
- ime-20261018.md：真实百度输入法问题与修复反馈，不能用模拟替代。
- checks.json：本次整理后重新执行的工程检查（不等于重跑桌面验收）。

冻结 JSON/IME 文档来自清理前原件；其中相对证据路径仍指向原 docs/audit/markdown-t14-20261019 或对应历史目录，原始截图、DB、日志、失败样本均在下述 ZIP 中。旧路径不再是仓库内的实时链接，也不应为凑通过重写原始结论。需要单项原始证据时从 ZIP 按路径提取到仓库外，避免重新引入副本堆积。

## 2026-10-19 文件整理

清理前审计目录 8,218 文件、769.41 MiB；脚本 112 个。保留源码、测试、15 个迁移、锁文件、构建配置、图标原件、第三方许可证和回归依赖。移除整套阶段源码快照/截图/日志/夹具、旧阶段任务提示、重复检查与一次性报告生成器、两份无产品引用的自行车演示和图片 API 冒烟图。有效需求合并为 STATUS、DEVELOPMENT、CONTRACTS、PRODUCT；根 AGENTS 给出最短阅读路径。脚本移除 53 个，保留 59 个，再新增统一 run-checks.ps1，共 60 个。

本次用户明确授权整理、删除和 Git 提交；清理前已有未提交的 T10–T14 功能工作均保留并随本次提交交付。241 个产品/配置文件与归档比较，运行实现及 15 个迁移原样保留；唯一源码差异为 document_backup_tests.rs 的测试目录清理：完整并行 Rust 测试两次遇到 Windows 文件共享错误，单项通过，故仅对清理阶段的错误 32/33 最多重试约 2 秒，断言与持续失败行为不变。首轮失败、重试及编译修正均记入 checks.json。

打包入口改为自行归档构建前产物；desktop 入口可建立新的日志父目录。四个迁移专项改为显式提供旧隔离库的 SourceEvidenceFile，不再暗中依赖旧审计路径；仍须提供真实旧合成库，详见 DEVELOPMENT。

清理前完整恢复包（在仓库之外，不进 Git）：

`C:\Users\LCX\Desktop\MosaicMind-cleanup-20261019\workspace-before-cleanup.zip`

ZIP 174,543,084 字节，SHA-256：

`fc9a60e24b55fee9a80ef0534aa5a76503f2bb6f9b2b6c8aa501584d740faac0`

同目录 manifest.json 记录 8,588 个归档文件的原路径、字节数与 SHA；head/status/working-tree.patch/staged.patch 保存清理前 Git 状态。ZIP 已校验 CRC 与完整路径集合。归档排除 .git、node_modules、target、dist 和环境密钥；未读取或复制真实应用私有数据。Git 历史未改写。

恢复时先核对 ZIP SHA，解压到新的仓库外目录，再对照 manifest 选择文件；不要覆盖当前源码或应用数据。旧二进制仍保留在原本忽略的 src-tauri/target/markdown-t14-artifacts；这些大文件不进入日常上下文。归档目录属于本机恢复材料，其他机器需单独复制。

后续原始证据写 docs/audit（已忽略）；只更新当前状态和必要结果，避免继续叠加阶段报告。已有 Git 历史仍含旧审计文件，普通检索不再包含它们。
