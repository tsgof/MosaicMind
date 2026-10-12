# MosaicMind

MosaicMind 是面向 Windows 的本地优先知识工作台。当前代码为第一阶段可工作的笔记基础，不包含 AI、素材导入、画布、图谱或同步。界面只展示已接通本地持久化的操作。

## 当前功能

- TipTap 富文本笔记：新建、编辑、600 ms 防抖自动保存、撤销和重做。
- SQLite 本地存储：版本化迁移、Repository 层、乐观修订号，写入冲突不会覆盖原文。
- 标题与正文搜索，支持中文子串；软删除、回收站恢复。
- 深色与浅色主题、响应式三栏工作台、键盘操作（Ctrl/Cmd+N、K、S）、可见焦点与保存失败重试。
- 关闭窗口前尝试保存；保存失败时阻止关闭，并保留当前草稿。当前不提供永久删除。
- 保存队列与 SQLite 操作收据：固定提交快照和幂等 ID，响应丢失后重试不重复提交，不采纳其他写入者的新修订号。
- 本地备份与恢复：侧栏打开，备份所有笔记及回收站；SHA-256 校验，恢复前确认，整批事务恢复为独立副本。

## 开发环境

需要 Node.js 22、Rust 1.90+、Windows C++ 构建工具及 WebView2。先运行 `npm ci`，再运行 `npm run tauri -- dev`。仅执行 `npm run dev` 时会显示桌面环境提示；浏览器模式不会写入另一份数据，避免与 SQLite 工作区分叉。

验证命令：

```sh
npm run typecheck
npm run lint
npm test
npm run test:integration
npm run build
node node_modules/@tauri-apps/cli/tauri.js build --no-bundle
cargo test --manifest-path src-tauri/Cargo.toml --lib
```

桌面数据库通过 `tauri-plugin-sql` 访问；迁移位于 `src-tauri/migrations/`，注册于 `src-tauri/src/lib.rs`。前端数据操作仅通过 `src/repositories/`。测试使用 SQL.js 执行同一份迁移 SQL，覆盖实际查询、修订冲突和回收站行为。

## 可靠性修复说明（2026-10-11）

- Windows 本地备份保存在当前账户 LocalAppData 下的 com.mosaicmind.desktop/backups 目录，界面显示实际完整路径。建议复制到另一磁盘；文件包含笔记明文，校验码用于检测损坏，不提供加密或签名。
- 恢复仅接受 MosaicMind v1 备份，最多 32 MiB / 10,000 篇；先校验、再确认、再事务恢复为独立副本。回收站状态和原始时间保留，新副本 revision 从 1 开始，不覆盖或删除现有笔记。
- 备份不包含主题、凭据、操作收据或尚未保存的草稿。窗口内备份会先等待当前草稿保存成功；错误时保留窗口并中止。
- TypeScript 7 编译器保持不变。ESLint 的 TypeScript 6 解析器位于 tooling/lint，根目录 npm ci 的 postinstall 会安装其锁定依赖；手动跳过安装脚本时需补运行 npm ci --prefix tooling/lint。
- 0002/0003 为追加迁移，不修改 0001。操作收据保留完整提交结果以支持幂等重试，会增加数据库体积，当前不自动清理。
- 原始记录见 docs/audit/2026-10-11-可靠性修复与回归报告.md；紧凑布局修复、原生 760×560 窗口及混合恢复的复验证据见 docs/audit/2026-10-11-可靠性复验补充报告.md。用户人工视觉签收、其他 DPI、输入法和读屏复核尚未完成，不能据此进入下一功能阶段。

## 阶段边界

目前没有 API Key 输入、云端请求或 AI 生成路径。后续加入 AI 前，需要先建立系统凭据库存储、来源证据模型、结构化结果 JSON Schema 校验，以及可预览、确认、撤销的建议流程。后续导入 PDF/图片时还需实现真实的逐项处理进度、失败原因与重试。现有搜索为参数化子串查询，数据量增大后应迁移到适合中文的全文索引。
