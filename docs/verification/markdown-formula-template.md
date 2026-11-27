# Markdown 公式模板

2026-11-26。可写工作台「插入 → 公式模板…」打开选样面板；保留「行内公式」「独立公式」快捷项。目录包含快捷工具、公式模板、文本样式，合计 10 个子分类、78 个离线可选项。选类别不写正文；选择条目按模板类型插入行内或独立公式，保留选中文字，插入后选中公式正文方便修改。Escape 关闭并返回「插入」；外点或离开面板不写入。

## 对标与边界

- [固定原版基线](markdown-formula-template-baseline.md)：Cherry 0.11.13，提交 `3a5868d51ce28634cafbf4259e4ff6e3eb36fb57`。沿用原 `bubble_formula.scss` 面板布局、主／子分类顺序、符号网格和公式单列。参考布局来源 Apache-2.0，许可证见 [Cherry 声明](../../vendor/cherry-editor/LICENSE)。适配宿主主题、窄窗及原生可聚焦按钮。
- 用户批准使用独立编写的 LaTeX 目录与项目现有 KaTeX，本机渲染，不分发原 SVG、不接外链。黑色文字使用兼容颜色写法；四角标改用 KaTeX 兼容的左右角标。条目字形、选中效果以及空白字符不作像素级或逐字对齐。
- 固定活动会话、正文、版本与选区。一次显式确认使用现有局部 patch 事务和撤销链，不自动保存；只读、组合输入、旧选区、现有公式／链接／代码等不兼容位置拒绝写入。仅处理有界原文，以原始 UTF-16 和 EOL 校验，再用 Markdown AST 验证新公式和既有公式；不重写整篇文档。
- `markdown_formula_templates_v1` 返回稳定模板 ID、分类、LaTeX 与块级标记，不读取用户数据；`markdown_formula_template_insert_v1` 需当前活动会话 `draft_read + edit`，比对完整快照，按原 `notes_patch` 的 operationId、回执、取消和重试协议执行。UI 与 MCP 共用目录和计划，原格式工具与冻结 v1 不变。

## 复验入口

```powershell
npm test -- src/application/markdownFormulaTemplate.test.ts src/application/markdownFormulaTemplateTool.test.ts
node scripts/check-markdown-formula-template.mjs
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/run-markdown-chart-desktop.ps1 -Scenario formula-template -CdpPort 19972
```

- 领域与协议：遍历 78 项 KaTeX 渲染和 Markdown 插入，核对 BOM／CRLF、嵌套拒绝、权限、取消、过期及幂等回执。
- 隔离浏览器 10 项通过，覆盖键盘与鼠标、双输入、选区变化、撤销、深浅色、窄窗及模拟强制色／减少动效；控制台错误 0。证据：`docs/audit/markdown-formula-template-1795662835547/`。
- 隔离 Release／WebView2 首次运行 6 项、重启 5 项通过；核验独立身份与合成存储、键盘插入、撤销、Escape 回焦、保存与重启后的精确原文。两阶段控制台错误 0，按正常关闭协议退出。证据：`docs/audit/cherry-formula-template-desktop-20261126111832/`。
- 标准工程检查 9 项通过（含 1577 项前端测试、139 项仓储集成测试）；证据：`docs/audit/checks-20261126-111355-bbe44971/`。未跑 `-Full` 附加的 Rust 单测；Release 由上述隔离桌面专项构建。
- 真人中文 IME、系统读屏、物理 DPI、完整模型跨进程验收仍未运行；浏览器模拟不代替这些检查。
