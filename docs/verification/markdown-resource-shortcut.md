# Markdown 图片或附件快捷键

2026-11-27。在「快捷键帮助 → 自定义快捷键」录入「插入图片或附件…」。默认未绑定；沿用现有键位池、冲突拒绝、候选确认、保存、单项解绑和总开关。仅从可写 Markdown 正文触发；选择器和批次面板与现有插入工具共用。

| Cherry 0.11.13 原版 | MosaicMind（已批准差异） |
|---|---|
| 改绑图片后打开选择器，选择前不写正文 | 改绑后打开现有图片／附件选择器；已有批次则显示其状态，不另起批次 |
| 合成上传回调成功后，图片引用直接替换所选的 `alpha` | 不上传、不替换所选原文。用户先选择文件，再确认准备资源，最后显式插入到固定目标文档的当前光标处；取消不写正文，插入可一次撤销 |

复用现有 Cherry 快捷键面板和 MosaicMind 资源工作流，不复制上游上传或写入逻辑。原版固定提交 `3a5868d51ce28634cafbf4259e4ff6e3eb36fb57`（Apache-2.0），简体中文默认分栏。原版观察见 `docs/audit/cherry-image-shortcut-upstream-1795759263005/`。

AI/MCP：该入口只配置和触发本机按键，不暴露选择器、文件路径权限或远程按键。替代入口为工具栏「插入 → 图片或附件…」或工作台附件按钮；外部能在授权快照上用 `notes_patch` 编辑已绑定引用，不等于准备或授权新文件。编辑器与 MCP 维护者负责；待有独立文件授予、撤销、绑定校验和等待用户确认的可恢复流程时复查。沿用 `workbench.local_view.writing_shortcuts` 与现有资源权限边界，不改变任何工具 schema。

## 验收

```powershell
$env:MOSAICMIND_CHROMIUM = 'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'
node scripts/check-markdown-shortcuts.mjs --resource-only
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/run-markdown-chart-desktop.ps1 -Scenario shortcuts -CdpPort 19977
```

- Edge 本机 6 项通过、控制台错误 0：`docs/audit/markdown-shortcuts-1795762302293/`。标准／兼容输入、未绑定、冲突、确认前不写、取消、插入保留选中文本和一次撤销、重开批次结果、只读、查找框、合成组字、禁用和重载。
- 隔离 Windows WebView2 首次 84 项、重启 19 项通过，控制台错误 0：`docs/audit/cherry-shortcuts-desktop-20261127145620/`。独立 appId 的选择夹具提供合成 TXT，后续走真实原生授权、受管资源准备和正文插入；验证确认前不写、取消、一次撤销及禁用状态和绑定重启恢复。
- 快捷键偏好与资源协调器定向测试 36 项通过。系统选择器的真人操作、真实输入法和读屏不由合成夹具代验。
- 默认工程检查除单测进程启动 `EBUSY` 及超时外，其余 8 项通过，见 `docs/audit/checks-20261127-144734-565ea622/`。桌面构建结束后，以 `VITEST_MAX_WORKERS=6` 独立重跑全量单测，201 文件、1638 项全部通过：`docs/audit/resource-shortcut-test-final.log`。
