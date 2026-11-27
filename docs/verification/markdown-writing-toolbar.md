# Markdown 写作工具栏显隐

2026-11-27 · 已按用户确认的宿主范围接入。打开「页面与阅读 → 更多编辑选项」，切换「显示写作工具栏」；也可打开命令面板（Ctrl+Shift+P），执行「隐藏写作工具栏」或「显示写作工具栏」。未新增全局按键。

## 对照与边界

原版基线：Cherry Markdown 0.11.13（Apache-2.0，提交 `3a5868d51ce28634cafbf4259e4ff6e3eb36fb57`），浏览器分栏、简体中文、Sublime 键位。同一 `alpha` 选区夹具分别运行默认和显式启用 `settings` 的配置。未引入依赖或复制上游 UI；保留 MosaicMind 现有工具栏与外观设置。详见[差距复核](../research/CHERRY_FEATURE_GAPS_2026-11-26.md#链接重绑与工具栏显隐)。

| 上游动作／结果 | 生产入口／结果 | 状态 |
|---|---|---|
| 注册 `settings` 后选择「隐藏工具栏」，整条顶部工具栏收起 | 只收起顶部格式、插入和文字着色工具，保留设置、查找、撤销／重做、复制、导航和模式切换。选区浮条独立可用 | 已批准差异；双输入浏览器已验 |
| 原探针未发现可达的键盘恢复，`Ctrl+0` 无效 | 原设置可恢复，也可用命令面板键盘操作；从被隐藏的控件执行命令后焦点返回正文 | 已批准差异；键盘、窄窗和模拟强制色已验 |
| 收起不写正文，不改选区 | 现有编辑器不重建，保留选区与历史；滚动偏移在新布局可滚动范围内保留。合成 IME 组字期间拒绝切换 | 浏览器已验；真实 IME 待验 |

显隐只属于当前挂载的编辑器会话，默认显示、跨该会话的显示模式保持；不写应用设置、正文、revision 或撤销。依赖工具栏弹出对象选择器的命令在隐藏时会提示先恢复工具栏；能直接执行的格式命令不受影响。AI/MCP 不公开窗口状态或通用按键；本机设置和命令面板复用同一个类型化动作，正文修改仍走已授权的 `markdown_format_v1`。负责人：编辑器与 MCP 维护者；出现远程视图控制需求并能验证窗口级授权、撤销、焦点及 IME 时复查。

## 复现与结果

```powershell
$env:MOSAICMIND_CHROMIUM = 'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'
node scripts/check-cherry-toolbar-link-upstream.mjs docs/audit/cherry-gap-2026-11-26/cherry-markdown-0.11.13.tgz
node scripts/check-markdown-writing-toolbar.mjs
node scripts/check-markdown-writing-toolbar.mjs --negative-control
```

- 原版复测 13 个观察点，控制台错误 0：`docs/audit/cherry-toolbar-link-default-upstream-1795755476401/` 与 `docs/audit/cherry-toolbar-link-configured-upstream-1795755480454/`。
- 隔离 Edge 13 个检查点、控制台错误 0：`docs/audit/markdown-writing-toolbar-1795755996336/`。标准／兼容输入、浅／深色、570 px 窄窗、模拟强制色和减少动效。真实打开查找和选区浮条，检查前后源码、版本、选区、滚动、同一实例及撤销／重做。负例阻止设置复选框生效，按预期失败：`docs/audit/markdown-writing-toolbar-negative-1795755996440/`。
- 工程检查 9/9，单元测试 1638 项：`docs/audit/checks-20261127-130638-9e928328/`。表格尺寸选择器回归（`node scripts/check-cherry-workbench.mjs --table-size-only`）19 项通过：`docs/audit/cherry-workbench-1795756143924/`。
- 未重跑隔离 Windows Release／WebView2；本次仅变更 renderer 的临时显示，无原生调用或系统资源访问。真人 IME、真实读屏和物理 DPI 仍待人工验收；浏览器模拟不替代这些结果。
