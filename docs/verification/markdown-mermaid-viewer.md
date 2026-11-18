# Mermaid 放大查看与返回源码

2026-11-18 · [Cherry 差距报告](../research/CHERRY_FEATURE_GAP_2026-11-18.md)续做。

- 分栏和阅读预览的 Mermaid 图表可打开大图；默认适应查看区域宽度，200% 后可横向滚动，查看区域可用键盘滚动。Esc 或关闭按钮回焦到放大入口。复用 `WorkspaceDialog` 的焦点循环及既有 Mermaid 12.3.0（MIT）清理后的 SVG 图片，不重新渲染、不插入 SVG DOM、不访问网络、无新增依赖。
- 「返回 Mermaid 源码」按当前预览会话、版本和 AST 行列定位原围栏；分栏保持不变，阅读切换到源码。无正文改动、保存或新增撤销记录。兼容 CRLF 和嵌套围栏；合成候选输入中、旧预览及关闭状态均不移动焦点。渲染失败时保留源码入口和错误提示，不显示放大按钮。
- 两个动作只改变本机窗口状态，无外部焦点控制授权，不新增 MCP 工具、不改冻结 v1。授权调用者仍用 `notes_read` 读取固定原文，原有格式/补丁工具继续负责写入。[覆盖矩阵](../mcp/capabilities.csv)记录限制、替代入口、验收人、复查条件，不计为已覆盖工具。

## 复现

```powershell
$env:MOSAICMIND_BROWSER_NODE_MODULES = "$PWD/docs/audit/browser-runtime/node_modules"
node scripts/check-cherry-workbench.mjs --mermaid-only
node scripts/check-cherry-workbench.mjs --mermaid-only --mermaid-zoom-negative-control
node scripts/check-cherry-workbench.mjs --mermaid-only --mermaid-caret-negative-control
node scripts/check-cherry-workbench.mjs --objects-only
node scripts/check-cherry-workbench.mjs --tables-only
& scripts/run-markdown-chart-desktop.ps1
python scripts/mcp-capabilities.py --check
```

## 实测

| 范围 | 结果与证据（`docs/audit/`） |
| --- | --- |
| Edge 专项 | 21 项通过，控制台错误 0。含实际解码与缩放、键盘滚动和回焦、窄窗浅色、CRLF 及嵌套围栏、候选保护、过期拒绝、兼容输入光标在可见区域、原撤销保留。截图与结果：`cherry-workbench-1794992219581/`。 |
| 负例 | 隔离注入取消缩放宽度，命中实际横向滚动断言；隔离取消兼容输入滚动，命中光标可见性断言。`mermaid-viewer-checks/{zoom,caret}-negative.log`。 |
| 隔离 Release / WebView2 | 42 项通过（其中 4 项检查大图解码与滚动、Esc 回焦、滚动到真实围栏、会话/版本/revision 不变），重启另有 6 项通过，错误 0。合成库、独立 appId 和两次正常关闭均核验。`cherry-chart-desktop-20261118165602/`。 |
| 回归 | Mermaid 定向 74 项、类型、lint、生产构建与 MCP 清单检查通过。兼容滚动调整前，全量 Vitest 1,283 项、Cherry 浏览器 391 项（含对象 27、表格 42）通过；最终滚动由上述定向与桌面复核。`mermaid-viewer-checks/`、`cherry-workbench-1794991970411/`。 |

真人中文 IME、系统读屏、物理 DPI 未验；合成候选输入、键盘及 WebView2 验证不替代人工发布验收。
