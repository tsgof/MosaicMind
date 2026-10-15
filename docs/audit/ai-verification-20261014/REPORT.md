# AI 流水线验证报告

本轮停止功能开发，未修改 src、src-tauri、依赖或现有 scripts。仅新增本目录的验收脚本、结果、截图和报告。正式用户数据库未操作，桌面验收使用唯一隔离应用 identifier。此前工作区实现改动保留，不属于本轮修改。

## 1. 通过检查

| 检查 | 命令/方式 | 结果 |
|---|---|---|
| 类型检查 | npm run typecheck | 退出 0 |
| 测试总套件 | npm test | 14 文件、61 测试通过；包含集成测试，不是 61 项纯单元测试 |
| 专项集成测试 | npm run test:integration | sqliteNoteRepository 11/11；与总套件重叠 |
| 前端生产构建 | npm run build | 退出 0；2160 模块 |
| Lint | npm run lint | 退出 0，max-warnings 0 |
| Rust 单元测试 | cargo test --manifest-path src-tauri/Cargo.toml --lib | 3/3 |
| 差异空白检查 | git diff --check | 退出 0，仅 LF/CRLF 提示 |
| 原生开发构建 | 隔离 tauri dev | Rust 编译完成，WebView2 启动 |
| 基础桌面操作 | desktop-regression-ready.mjs | 35 项断言通过：编辑、保存、离线、错误恢复、删除焦点、富文本、备份与恢复、待保存关闭等 |
| AI 后续操作 | ai-page-acceptance.mjs | 15 项断言通过，见条件说明 |

模拟 Provider 正常、无效 JSON、Schema 错误、超时、429、部分失败、取消、证据伪造、自行确认、重新分析均在总套件内通过。AI Repository 测试也覆盖 SQLite 事务、回滚、版本冲突、合并与撤销。

## 2. 失败/未完成检查

**页面验收未全部通过**。存在素材时 `.asset-tray` 浮层遮挡顶部工具栏、视图标签和滚动后的审核控件。真实鼠标点击 AI 状态按钮没有进入审核页；批量选择受遮挡影响。证据：ai-failure.png、ai-01-pending-preview.png。

后续测试通过侧栏进入审核，并仅在测试 DOM 中设置浮层 visibility:hidden，才继续完成拒绝、撤销、编辑待确认、单条/批量确认、未确认端点阻断、原文高亮、图谱、撤销级联、搜索索引更新和最小窗口检查。因此这些通过结果有此条件，不能宣布产品页面完整通过。

原始 scripts/run-desktop-regression.ps1 首次失败：desktop-regression.mjs 在 Tauri IPC 未就绪时调用 invoke。独立副本等待 IPC 且按 URL 选择 CDP target 后，基础 35 项断言通过。组合脚本还曾在基础脚本关闭窗口后尝试 AI 验收而出现 ECONNREFUSED；AI 改为独立窗口运行后成功。新验收脚本的初版选择器转义错误已在本目录修正，未修改产品。

本轮未执行完整重启校验：基础流程关闭后，后续 AI 使用新的隔离 identifier；不能沿用旧报告的重启通过结论。截图已视觉检查，但这属于 CDP 驱动真实窗口及截图复核，不能替代真人中文输入法、DPI、读屏器验收。

未验收：真实 Provider HTTP 调用、真实 PDF/扫描 PDF、真实图片 OCR、真实音频转写及原文件播放/页面定位、UI 中完整分析/取消/重新分析/合并确认流程、打包安装版。流水线的 7 阶段进度已用模拟 Provider + 真实 SQLite 跑通，尚未通过页面触发分析并目视验收动态进度。

## 3. 原因

产品遮挡原因：src/styles.css 的 .asset-tray 使用 fixed、z-index:5、top:54px，并且 src/App.tsx 在有 assets 时跨页面渲染 AssetTray。遮挡不随审核内容滚动移动。

脚本启动问题：CDP target 出现早于 Tauri IPC 就绪，原始主流程缺少就绪等待。测试工具故障和产品布局缺陷分别记录。

## 4. 修改文件

本轮仅新增：
- ai-page-acceptance.mjs：隔离原生窗口 AI 操作验收。
- desktop-regression-ready.mjs：现有回归脚本副本，仅增加 IPC 等待与 target 筛选。
- run-ready.ps1：隔离启动/清理验收窗口；当前执行 AI 独立验收。
- REPORT.md、ai-page-results.json、desktop-results.json、cdp-target.json、启动日志及 PNG 截图。

本轮没有产品源码或依赖改动。git status 中 README、package 文件、src、src-tauri 的已有改动和此前审计目录均保留。临时 Tauri 配置已由 runner 清理。隔离测试数据库/素材留在各次测试 identifier 的应用数据目录作为证据；构建 dist/target 输出按现有忽略规则保留。

## 5. 遗留风险

- 有素材时的控件遮挡是已复现的阻断性交互问题。
- URL 素材当前分析 URL 字符串，未抓取网页正文。
- 文本/OCR 模型 ID 相同会产生两条配置；Provider 按 ID 取首条后检查 capability，可能错误报告 OCR 不支持，需要复现并修复/明确限制。
- 原文跳转目前是提取文本快照高亮；PDF/音频虽保留页码/时间，未证明能跳到原文件页或播放位置。
- recoverInterrupted 保留结果但 processing 阶段 items 可能为空，中断后部分结果可审核性需专门验证。
- 读取文件时未重新计算 bytes 的 hash，当前数据库保护主要比较资产记录的 hash。
- 收件箱及待确认数量仍有硬编码，素材状态也未在每次审核后同步刷新到工作台列表。
- 模拟/内存 SQLite 测试不能证明真实 Provider、PDF worker/CSP、安装包环境和全部故障恢复可用。

## 6. 下一阶段前置条件

1. 修复素材浮层遮挡，移除测试 DOM 隐藏措施后重新完成 AI 页面全部操作验收。
2. 修复原始回归脚本的 IPC 等待/target 选择，并跑通同一隔离数据库的重启持久化回归。
3. 补齐真实文本/PDF/扫描 PDF/图片/音频、Provider 配置与异常、UI 动态进度/取消/重新分析/合并确认的端到端验收。
4. 明确并处理 URL 正文、同 ID 模型能力配置、原文件定位、中断恢复、文件 hash 一致性及状态同步问题。
5. 完成人工 DPI、中文输入法与无障碍验收，再判断是否可以进入下一功能阶段。

当前结论：静态检查和现有自动化测试通过；AI 页面有已复现缺陷和覆盖缺口，不满足整体签收条件。
