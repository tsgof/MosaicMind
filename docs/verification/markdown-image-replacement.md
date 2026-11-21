# Markdown 受管图片引用替换（2026-11-18）

- 在「图片调整」选定一处受管图片，点「替换图片」；原生选择一张 PNG/JPEG，先「确认准备资源」，核实就绪后再「确认替换此处引用」。如有暂存的宽度/对齐修改，先应用或放弃。已有资源批次时先处理或关闭该批，避免混用结果。
- 沿用受管资源副本、关联回执、原生核实与未决恢复流程，不覆盖原始文件。只改当前图片所在的原文范围；保留 alt、标题及显示宽度与对齐。共享定义不变，引用式图片只将选中的那一处改成内联；其他引用、文档和旧版本不改。一次撤销恢复旧引用。沿正常草稿保存协调器，不主动保存正文。
- 固定项目、文档、编辑会话、原文版本和原文；等待期间不重绑。取消、失败、过期、关闭面板、只读、IME、关闭结果或重复确认不产生额外改动。已关联资源留在原生命周期，未确认回执不能清理；仅由既有校验安全清理自己的未关联暂存。

## AI / MCP

`planMarkdownImageReplacement` 是独立的类型化局部补丁逻辑，由活动编辑会话调用；不绕开正文事务，也不改旧 v1。`markdown_images_v1` 返回的逻辑 ID 是查询元数据，不是使用授权；资源回执与原生文件选择能力属于可信桌面宿主，当前无外部主体、项目和文档绑定的资源 ID/回执授权入口。因此未开放替换工具，也不接受模型路径或自报回执。参见[覆盖矩阵](../mcp/capabilities.csv) `note.image_replace_ui.replace`（验收人：产品负责人；复查条件：具备绑定当前主体、项目、文档的授权/回执，并用独立版本工具通过越权、幂等和界面一致性验收）。无新增依赖、Provider 或后台任务。

## 复现

```powershell
$env:MOSAICMIND_BROWSER_NODE_MODULES = "$PWD/docs/audit/browser-runtime/node_modules"
node scripts/check-cherry-workbench.mjs --images-only
node scripts/check-cherry-workbench.mjs --images-only --image-negative-control
node scripts/check-cherry-workbench.mjs --images-only --image-width-drag-negative-control
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/run-markdown-chart-desktop.ps1 -Scenario images-replace -CdpPort 19896
& scripts/run-checks.ps1
```

## 实测

| 范围 | 结果与证据（`docs/audit/`） |
| --- | --- |
| Release 构建 / 独立 WebView2 | `cherry-images-replace-desktop-20261118200742/`：替换专项 15 项、正常重启 5 项，控制台错误 0。核对 PID/EXE/StartTime、独立 appId/SQLite、生产 bundle 后，以 Windows 原生对话框选择两张合成 PNG。选图和准备均不改原文；显式确认后只改目标，键盘回焦、一次撤销和重做成功；SQLite 历史和副本保留原引用，副本能读取原 PNG 但未获新资源权限。重启精确读回保存原文并重新解码两张图。 |
| Edge 图片回归 | `cherry-workbench-1795003047339/`：37 项通过、控制台错误 0，包含调整、拖宽、深浅和窄窗。尺寸、拖宽两项故障注入分别命中图像尺寸与拖动暂态断言（`cherry-workbench-1795003072784/failure.json`、`cherry-workbench-1795003280661/failure.json`）。 |
| 既有图片桌面回归 | `cherry-images-desktop-20261118201158/`：WebView2 / 真实选图 / 既有 MCP SDK 限权与回执 27 项通过，正常重启 5 项，控制台错误 0。 |
| 工程检查 | `checks-20261118-200836-76fcc207/`：typecheck、lint、生产构建、仓储集成 131 项、两项 Worker、写作契约和矩阵检查通过。同轮与桌面构建重叠，Vitest 两项工作台用例超时或等待不到编辑器；独立重跑 `npm test` 通过 144 文件 / 1,307 项（`image-replacement-final-suite.log`），未调高超时。 |

桌面截图：`images-replacement-panel.png`、`images-replacement-selected.png`、`images-replacement-ready.png`、`images-replacement-applied.png`、`images-replacement-undone.png`、`images-replacement-restart.png`，均在 `cherry-images-replace-desktop-20261118200742/`。原始证据不提交。

定向用例覆盖共享定义、BOM/CRLF、alt/title、取消选图、导入错误、错误文档回执、停留在确认过程时会话/项目/原文过期、只读、合成 composition、重复确认和异步清理期间拒绝写入。旧 `markdown_image_v1` schema 快照保留，拒绝 replace、裸 ID、自报回执和文件路径。

真实选图正例只覆盖 PNG；未手工验证 JPEG 选图或原生对话框取消（取消分支有端口测试）。未实测真人中文 IME、读屏、物理 DPI、正式安装/发布和真实模型；无新 MCP 替换能力可测。Rust 源码未改，以独立 Release 编译、Windows 对话框和真实资源库读写验证，未重跑 Rust 单测。
