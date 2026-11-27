# Markdown 单图装饰

在可写分栏点受管图片旁的「图片样式」，打开两排就地浮条。上排依次切换边框、阴影和圆角；下排提供左／中／右对齐、左／右浮动，重复点已选对齐可清除。可用 Tab、Enter 操作，Escape 关闭并回到当前引用的入口。图片原有的单击灯箱、调整图片面板、拖宽、替换和裁剪继续独立工作。只读和阅读模式只显示效果，不提供写入入口。

## 对照和写入范围

- [上游基线](markdown-image-decoration-baseline.md)：Cherry 0.11.13，`3a5868d51ce28634cafbf4259e4ff6e3eb36fb57`。复用 Apache-2.0 原版 `uEA81` 至 `uEA88` SVG、分组、控件顺序和装饰样式；宿主替换 DOM 事件、浮层定位、焦点及配色，不载入上游预览器或图标字体，第三方声明随构建更新。用户已确认单击保留灯箱、独立按钮打开浮条。对齐绕排沿[宿主现有边界](markdown-image-float.md)。
- `:image[…]{align="inline" decoration="border shadow radius"}` 只接受白名单组合。保留原图片语法、替代文字、标题、资源字节与其他引用。每次点选只提交当前固定会话和快照的一处补丁，可一次撤销；选区外的其他正文编辑会使浮条失效。组合输入、只读和弹窗不写入；不新增保存路径。
- 改宽和替换按现有路径保留装饰；旧图片工具仍只接收原宽度和对齐 schema。Markdown 与文档包保留原语法；已有打印路径提供实际受管图像时，给 `<img>` 输出白名单样式，不改变原有占位规则。即时编辑不承诺完整图片装饰效果；Word 等占位导出不保留装饰。
- `markdown_image_styles_v1` 查询已授权活动快照中的引用样式，不返回原图字节；`markdown_image_style_set_v1` 按固定 `imageFrom` 设置单个开关或对齐，需要 `draft_read + edit`，沿用 `notes_patch` 回执、撤销、取消和重试。旧工具输入与输出 schema 保持不变。

## 复验

```powershell
npm test -- src/application/markdownImageStyle.test.ts src/application/markdownImageTool.test.ts src/editor/markdownImages.test.ts src/application/service.test.ts
node scripts/check-markdown-image-decoration.mjs
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/run-markdown-chart-desktop.ps1 -Scenario images-decoration -CdpPort 19972
```

- 上述定向测试 39 项通过；浏览器专项 12 项通过，验证图标、组合和取消单项、实际计算样式、独立引用、回焦、一次撤销、对齐、深浅色／窄窗、过期拒绝和查看器兼容。证据 `docs/audit/markdown-image-decoration-1795667788158/`。
- 图片调整 41 项、浮动绕排 3 场景和通用格式渲染 12 种通过，证据分别在 `docs/audit/cherry-workbench-1795667612404/`、`docs/audit/markdown-image-float-1795667612016/` 和 `docs/audit/markdown-format-render-1795667613487/`；通用格式渲染不等于实际 PDF 装饰验收。
- 隔离 Release／WebView2 首跑 33 项、重启 5 项通过，控制台错误 0，两阶段正常退出。覆盖原生选图、原图片流程、装饰开关和撤销、精确原文落盘、重启圆角回读及新工具的 SDK 发现。证据 `docs/audit/cherry-images-decoration-desktop-20261126123653/`。
- 标准工程检查 9 项通过，包含前端 1579 项和仓储集成 139 项；证据 `docs/audit/checks-20261126-123653-2d515b44/`。未跑 `-Full` 的 Rust 单测；本轮未改 Rust，Release 由桌面专项构建。能力矩阵生成器拆分后单独以 `python scripts/mcp-capabilities.py --check` 核对输出一致。
- 真人中文 IME、读屏、物理 DPI 和完整模型会话不在自动化结论内。
