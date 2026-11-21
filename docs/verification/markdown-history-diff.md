# R06 · 历史版本逐行差异

2026-11-21 · **已接入，浏览器和隔离 Windows 已验。** 从文档的「文件 → 查看版本历史」选一个修订，再和「当前已保存」或「可见草稿」比较。每处变化以 `−`／`+` 行标记，右上显示增删行数；「核对精确字符差异」仍可展开 UTF-16 偏移和转义原文。正文相同仍比较标题和格式。跨格式或损坏历史不做 Markdown 比较。

## 原版对照与批准差异

[上游基线](markdown-history-diff-baseline.md)固定 Tencent Cherry Markdown 桌面端 0.5.3／`3a5868d51ce28634cafbf4259e4ff6e3eb36fb57`。从 `VersionHistoryDialog.tsx` 复用行差异区域的边框、等宽文本、12px 行字、10px 边距、3px 色条／正负号和右上摘要，不移植 Vue、文件访问或维护／应用命令。Apache-2.0 来源及作为算法依赖的 jsdiff 9.0.0（BSD-3-Clause）均在 `public/EDITOR-THIRD-PARTY-NOTICES.txt`。

| Cherry 原版动作／结果 | MosaicMind 入口／结果 | 证据或边界 |
|---|---|---|
| 右栏把两处变化隔开显示，右上 `+2 −2` | 同一夹具两处都可见，10 行共同行各只显示一次；方向沿用「历史 → 选定目标」 | 同夹具对照及 SQLite 实际修订 |
| 默认读取磁盘，切换「差异／原文」 | 保留「历史源码／安全预览」和既有两个比较按钮，比较对象是点击时的快照。目标改变只提示重新捕获 | 已批准不移植原读盘路径或替换恢复流程；浏览器验证回焦与快照 |
| 前 5,000 行截断会隐藏尾部改动 | 只省略未改变的上下文并注明数量；第 5,002 行仍显示。超预算有说明，退回原连续精确差异 | 长文、过量编辑、负对照均跑过 |
| 原算法处理部分短序列会丢／误报行 | 令牌保留真实 LF／CRLF／CR 和末尾无换行；差异行标记特殊行尾，BOM 和尾随空格可展开精确核对 | 改用有界 diffArrays；空／重复行、终止符、同原文不同元数据及损坏记录覆盖 |
| 原版最小宽度在 560px 窗口溢出 | 历史宿主维持自适应；有键盘可聚焦的滚动区域、可读增删标签和非颜色提示 | 深色、窄窗、高对比和减少动效浏览器；正常桌面键盘通过，人工读屏未验 |

实现只读。逐行比较限制两侧合计 262,144 UTF-16、每侧 6,000 行、192 行编辑距离、50ms 算法超时选项及 480 个渲染行（含省略提示）。超量不显示部分计数或误称相同。短文保留所有共同行；超出展示预算时逐步缩减每个不变区间的上下文，改动行从不被删。未改正文、保存、历史维护与恢复协议；唯一正文权威不变。`history.note.diff` 已更新本机证据；不扩大 MCP 历史访问或改冻结 v1，外部仍限已授权的 `notes_read` 范围。

## 复现与证据

```powershell
npm test -- src/services/noteHistoryLines.test.ts src/services/noteHistory.test.ts
node scripts/check-cherry-history-upstream.mjs
node scripts/check-cherry-history-upstream.mjs --negative-hide-tail # 应在末行改动断言失败
powershell -ExecutionPolicy Bypass -File scripts/run-markdown-chart-desktop.ps1 -Scenario history-diff
```

- 隔离浏览器 13 条观察（Cherry 6、MosaicMind 7），控制台错误 0：`docs/audit/cherry-history-baseline-1795256996993/`。刻意丢掉尾部新增行的构建，在第 5,002 行检查按预期失败：`docs/audit/cherry-history-baseline-1795257022207/`。
- 隔离 Windows WebView2 真实 SQLite **8 项**、正常重启 **8 项**，控制台错误 0：`docs/audit/cherry-history-diff-desktop-20261121183021/`。通过应用 UI 生成 r2／r3，核对源文和 revision 比较前后相同；两次正常关闭且回执确认草稿已持久化。首次脚本因空工作台存在两个同名按钮而停在建笔记前，限定到空状态按钮、核对库仍为空后用相同 EXE 复测。未触碰真实库。
- 全量 Vitest **160 文件／1,425 项**，类型、lint、构建、Rust Release `--no-bundle`、MCP 矩阵和差异空白检查通过。窗口显示、焦点与键盘已验；人工读屏、物理键盘／IME 以及正式发布未验。R06 不新增写入或真实 IME 路径。
