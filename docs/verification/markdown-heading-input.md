# 标题输入时预览闪动（2026-11-17）

分栏在部分可用宽度下，预览状态从“预览已更新”切为“正在更新预览…”时，格式说明会换行。隔离浏览器在编辑区域宽度 660／670／680px 复现状态栏高度 19.25→38.5px，整块预览随每次输入与解析完成上下跳动。源码窗格与玻璃底板几何未变化。

修复：预览状态文字使用独立固定宽度槽位，保留真实的更新／完成／错误提示；窄窗允许格式说明换行，但状态切换不改变换行结果。复用现有 CSS flex 布局，无新增依赖或领域／AI/MCP 接口，不改变原文、解析防抖、保存或编辑事务。

验证入口：`node scripts/check-heading-input.mjs`。使用独立 Edge profile、内存仓储及合成文档／图片，启动和结束时核实 PID、EXE、CreationDate、profile；不访问真实笔记库。

- 标准／兼容输入 × 明／暗主题 × 660／680／760px，共 120 项通过、控制台错误 0。真实输入 `#`、空格与中文标题、退格和撤销；逐帧覆盖 pending/ready，验证状态栏高度、既有元数据位置、窗格、两侧滚动、玻璃样式、编辑器实例及焦点稳定。
- `node scripts/check-heading-input.mjs --negative-control` 仅在隔离页面恢复旧宽度行为，退出 1，失败于 `standard/light/660: stable statusHeight`。
- `npm run typecheck`、`npm run lint`、`npm run build` 通过；构建仍有大 chunk 提示。
- `npx vitest run src/editor/MarkdownPreview.test.tsx src/editor/cherry/markdownToc.test.tsx src/editor/cherry/cherryFormatting.test.tsx src/editor/markdownDerived.test.ts`：4 文件、51 测试通过。

原始复现：`docs/audit/heading-width-probe.log`；通过截图和结果：`docs/audit/heading-input-1794925279656/`；负例：`docs/audit/heading-negative.log`。浏览器合成输入不代表真实 IME 候选窗或桌面 WebView2 已验收，本轮未改原生代码、未重建或替换现用安装。
