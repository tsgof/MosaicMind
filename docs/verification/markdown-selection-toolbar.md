# Markdown 选区浮条

2026-11-18 · [Cherry 差距报告](../research/CHERRY_FEATURE_GAP_2026-11-18.md)续做。

- 源码与分栏源码侧，鼠标选出单个非空行内文字范围后，在选区旁显示加粗、斜体、插入链接和更多格式。更多包含删除线、行内代码；不增加常驻工具栏。代码、HTML、既有链接/图片、表格分隔标记和任务标记不触发；链接仍使用对象入口。即时编辑和阅读预览不显示此浮条。
- 支持标准 CodeMirror 和中文兼容 textarea。键盘选中文字不自动抢焦，按 **Alt+F10** 进入，左右方向键、Home/End 在按钮间移动，Esc 回正文并保留选区。浮条限制在可见源码侧；空间不足、合成输入、只读、多个范围、跨原文行、查找或模态窗口打开时不触发。
- 命令执行前核对活动编辑器、会话、草稿版本、文档和有方向选区；兼容输入另外核对真实 textarea 范围，避免同步前误写。复用原格式命令及一次局部撤销，不重新序列化正文、不隐式保存、不换编辑器。借鉴 Cherry 选区气泡，复用已固定的 CodeMirror / Lezer 与现有主题、按钮和输入几何，无新增依赖。

## AI / MCP

五种写入动作仍用 `markdown_format_v1` 的既有 schema：显式授权 `edit` 和固定活动快照、原始 UTF-16 选区，走 `notes_patch` 事务、原 operationId 回执、取消与冲突检查。浮条显示和焦点不对外开放，不增加外部工具或修改冻结 v1；替代入口、验收人、复查条件见[覆盖矩阵](../mcp/capabilities.csv)。

## 复现

```powershell
$env:MOSAICMIND_BROWSER_NODE_MODULES = "$PWD/docs/audit/browser-runtime/node_modules"
node scripts/check-cherry-workbench.mjs --selection-only
node scripts/check-cherry-workbench.mjs --selection-only --selection-negative-control
& scripts/run-markdown-chart-desktop.ps1 -Scenario selection
& scripts/run-checks.ps1
```

负例只在隔离浏览器拦截浮条的真实格式调用，须命中精确 Markdown 写入断言；启动或路由失败不算。原始数据仅使用合成文档及独立 Edge profile、桌面 appId。

## 实测

| 范围 | 结果与证据（`docs/audit/`） |
| --- | --- |
| Edge 专项 | 23 项通过，错误 0。含鼠标触发、键盘更多与回焦、双输入与一次撤销、窄窗浅色、冻结、多选、代码/链接、合成 IME 和兼容输入尚未同步时的过期点击。`cherry-workbench-1794996084422/`。 |
| 负例 | 禁用实际格式写入后，在「精确 Markdown 与保留其余原文」断言失败。`cherry-workbench-1794996097498/failure.json`。 |
| 隔离 Release / WebView2 | 36 项通过（含浮条与格式 SDK 专项 7 项），正常重启 5 项；错误 0。复用了合成 SQLite 表格夹具及独立 appId，核验了回焦、精确写入、MCP 原回执/过期拒绝和共享撤销。`cherry-selection-desktop-20261118175940/`。 |
| 工程回归 | 9 项检查通过，含 Vitest 1,283 项、仓储集成 131 项、类型、lint、生产构建与 MCP 覆盖；Rust 111 项通过。补上无 `ResizeObserver` 时的回退后全量通过。Cherry 浏览器通用回归 391 项通过。`checks-20261118-175909-3999c3df/`、`markdown-selection-rust-20261118.log`、`cherry-workbench-1794995808279/`。 |

真人中文 IME、系统读屏、物理 DPI 和真实模型会话未重验：本轮使用合成候选输入、CDP 键盘和实际 MCP SDK，不能替代人工与正式模型验收。发布阻断不变。

## 2026-11-22：兼容输入选区回归修复

兼容源码的原生 textarea 取得焦点后，W06 的只读投影可能仍有文档级选区。录制到 CodeMirror 更新该残留选区时会折叠 textarea 真选区：`Shift+End` 先选中首行，随后被清回光标，导致 `Alt+F10` 不弹浮条。现在只清理只读投影内的残留范围，允许 CodeMirror 观察清理结果；真实组合期间仍拦截投影的选区同步。不改浮条样式、原文、保存或撤销协议。

- `node scripts/check-cherry-workbench.mjs --selection-only`：25 项通过，新增验证残留范围清理及真实 `Shift+End` 后 textarea、CodeMirror 一致；源码窄分栏、浮条键盘运行、焦点、一次撤销、陈旧选区、只读和组合态保留。`--selection-only --selection-negative-stale-dom` 仅恢复旧拦截行为，在 `Shift+End` 断言按预期失败。截图 `docs/audit/cherry-workbench-1795329741117/`；负对照 `docs/audit/cherry-followup-selection-negative.log`。
- 同一新构建在隔离 Win11 / WebView2 用合成 CRLF/BOM 笔记通过 4 项真实控件及 SQLite 断言：`Shift+End`、`Alt+F10`、`Esc`、选区操作不改变原文或 revision。系统微软拼音另过 5 项：候选到达，候选期间不弹浮条／不落盘，确认只改光标处，单次撤销完整还原。证据 `docs/audit/cherry-followup-w06-20261122-143456/`。初次脚本对 `compositionend.isTrusted` 的过严断言保留在证据内；改由真实系统按键、可信候选更新和字节级落盘共同验证。
