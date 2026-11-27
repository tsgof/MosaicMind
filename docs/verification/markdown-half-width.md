# Markdown 全角符号转半角

源码或分栏左侧：标准输入悬停在标记符号上可见原版提示，按住 `Ctrl`（macOS：`Cmd`）单击转换。两种输入都可选中一个可转换符号，按 `Ctrl+Shift+P`，执行「将选中的符号转半角」。兼容输入继续使用原生 textarea，不叠标记或透明点击层。即时编辑与阅读预览不提供本机转换入口。

| 原版操作／预期 | MosaicMind 行为与证据 |
|---|---|
| 单字标记：原版颜色、指针、悬停提示，普通单击不写。 | 标准源码／分栏复用 `.cm-fullWidth` 样式和原文提示；强制颜色额外加点状下划线。浏览器 `01`、`02`、`04`；普通单击负例通过。 |
| 逐字转换，共 12 种。 | `·` → 反引号、`￥` → `$`、`、` → `/`、`：` → `:`、`【】` → `[]`、`（）` → `()`、`《》` → `<>`、`「」` → `{}`。浏览器对每个符号验证完整原文和一次撤销，保留 CRLF。 |
| 重复和行内代码仍可处理，不能猜测位置。 | 实测紧邻两个 `：`，只写被点击／选中的第二个，浏览器 `02`–`03`、`05`–`06`。 |
| 原版还标记英文 `"`，但点击不写。 | 用户批准差异：不标记无实际转换的 `"`；不标记 `Ａ１！，。“”`，不做通用 Unicode 归一化。浏览器标记清单与协议负例通过。 |
| 兼容输入不能附同一 DOM 标记。 | 用户批准差异：命令面板接受单字符选区，完成返回原生输入框。宽选区、只读和正在组合输入不修改。 |

来源：[原版专项基线](../research/CHERRY_FULLWIDTH_BASELINE.md)，Cherry Markdown 0.11.13，提交 `3a5868d51ce28634cafbf4259e4ff6e3eb36fb57`，Apache-2.0。复用其映射、提示和 CSS 声明；标记按 MosaicMind 现有 CodeMirror 可见范围生成，定位使用标记 DOM 对应的源码位置，不导入上游的 DOM 写入路径、不升级依赖。源码只写固定活动会话、版本、原文与单字符区间，使用宿主补丁和撤销；不新增保存路径，不批量转换。读模式不写，过期不重定位。

`markdown_half_width_v1` 使用同一个转换规则，要求 `draft_read + edit`、完整原文及显式 UTF-16 区间，不读取本机选区。走现有 `notes_patch` 授权、操作回执、取消与重试协议，不主动保存；冻结 v1 不变。[能力矩阵](../mcp/capabilities.csv)。

## 复验

```powershell
npm test -- src/application/markdownHalfWidthTool.test.ts src/application/v1ContractGolden.test.ts
node scripts/check-markdown-half-width.mjs
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/run-markdown-chart-desktop.ps1 -Scenario half-width -CdpPort 19986
```

- 隔离 Edge 专项 38 项通过；控制台错误 0。浏览器记录：`docs/audit/markdown-half-width-1795742820429/`。组合输入拦截使用合成事件，不能替代真人中文 IME。
- 独立 appId 的 Windows WebView2 Release 首轮 7 项、冷重启 4 项通过，控制台错误 0。两种输入、撤销、SQLite 持久化和两阶段正常关闭均已验证。记录：`docs/audit/cherry-half-width-desktop-20261127092703/`。
- 协议定向检查 2 项通过，覆盖独立发现、授权拒绝、取消、过期、错误原文字段/区间/符号及原操作回执重放；冻结 v1 黄金契约不变。
- 统一工程检查 8/9 项通过。默认全量 Vitest 1627 项通过，3 项工作台用例超过 5 秒：备份与导航文件复跑通过；文档组织 T6 在只运行该用例时通过。未把定向复跑计作全量通过。日志：`docs/audit/checks-20261127-093158-6896b90f/`、`docs/audit/half-width-workspace-rerun.log`、`docs/audit/half-width-t6-solo.log`。
- 真人中文 IME、系统读屏、macOS 实机及真实模型跨进程调用尚未验证。
