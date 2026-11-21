# Markdown 图片调整（2026-11-12）

## 能力与原文契约

工具栏“图片调整”和分栏图片下的“调整图片”进入非模态面板，支持1–4096像素或1–100%正文宽度、自动等比高度、行内/左/中/右对齐、恢复原尺寸行内、删除此处引用。先暂存，Ctrl+Enter应用；原编辑器一次事务/撤销。真实IME、只读、阅读模式、弹窗、过期快照阻止应用，面板保留修改；未应用修改保护保存/切换/恢复/正常关闭。原资源字节不变，不绕过本篇资源授权、PNG/JPEG校验、缓存限额与租约释放。

尺寸采用 `:image[![说明](mosaicmind-resource:ID "原title")]{width="320px" align="center"}`。`width`可省略，`align`为inline/left/center/right；仅单个图片/图片引用及这两个经过校验的属性生效。复用已有 remark-directive **4.0.0 / MIT**（来源：`remarkjs/remark-directive`，许可证见 node_modules/remark-directive/license），无新增依赖。没有引入第二正文权威；精确AST位置定位，原图语法保留在包装内；重置移除包装，删除不修改共享定义。BOM/CRLF、重复引用、alt/title和未知语法受保护；最多262144 UTF-16原文。

分栏/阅读显示完整尺寸；即时编辑保留原有单行缩略图以免异步高度破坏可见区装饰，显示尺寸提示，完整效果看分栏/阅读。源码模式显示明确包装语法。标准Markdown查看器可能显示包装文字，仍可识别内部标准图片。原文/文档包导出保留包装并继续识别原资源URL；HTML/HTML-plain等沿原安全占位输出宽度/对齐，**不自动嵌入受管图片字节**。Windows PDF 在原生文档绑定验证后可[嵌入受管图片](markdown-conversion-export.md)。其他文本格式按既有转换器降级，不承诺图像排版一致。

## AI/MCP

独立`markdown_images_v1`查询（每页64个实例，alt摘要最多512 UTF-16）、`markdown_image_v1`修改/重置/删除；旧v1枚举与描述符保持冻结。稳定ID为sessionId/localVersion/起点，查询沿固定快照逐页notes_read和draft_read授权；撤权/取消/冲突不返回部分元数据。UI与工具共用`queryMarkdownImages`/`planMarkdownImage`，写入沿原notes_patch：edit范围、同会话/同快照、operationId幂等、operations_get/cancel/retry与原保存协调器。表格和图片复用有界原文查询器。

例外：新增本地资源和[替换此处图片引用](markdown-image-replacement.md)须由用户通过原生资源选择与确认入口；AI 不能代选、传入路径或用查询结果代替资源授权。[裁剪图片](markdown-image-crop.md)为人工入口，生成新 PNG；旋转、重采样和远程加载未接入。验收人：用户；复查条件：明确的文件授权、可撤销图像变换和资源版本方案。新功能当前无独立Provider/后台任务，复用已有编辑命令/视图和持久任务入口；不引入包专属App业务分支。

## 验证

- `src/editor/markdownImages.test.ts`：原文局部补丁/重置/删除、共享定义、资源导出范围、非法属性/URL、容量和安全降级。
- `src/editor/cherry/markdownImages.test.tsx`：真实挂载适配器、暂存/一次撤销、模式/元数据、关闭保护、IME/只读/弹窗/过期、MCP权限/冲突/取消/幂等/原任务重试及UI一致；分页真实领域读取、中途撤权无泄漏。
- `src/application/markdownImageTool.test.ts`：独立描述符黄金契约和拒绝注入权限/路径。
- `scripts/check-cherry-workbench.mjs --images-only`：真实Edge，仅原生字节端口使用明确的单笔记合成PNG，生产解析器/租约/DOM渲染；像素宽高/等比/对齐、兼容输入、深浅主题、560/760响应布局、撤销/工具/冲突/重置/删除。`--image-negative-control`移除实际样式必须失败。

- `node scripts/check-markdown-images-desktop.mjs <manifest>`：使用独立 appId 与合成数据；同身份正常关闭重启后附 `restart`。保留未应用编辑及过期保护，包装后导出仍须识别资源，原图和共享定义不得被改写。

最终工程：`docs/audit/checks-20261112-164415-d3c7d6c1/`九项全部退出0，前端 **1151/1151**（其中仓储集成129已包含）、Rust独立合成TEMP/串行 **107/107**（`images-rust-tests.log`），类型/lint/生产构建/两个Worker通过。独立黄金测试未扩旧v1；覆盖清单 **406动作/106部分/34工具/严格完成0**。

真实Edge：完整 **263项/错误0**（`cherry-workbench-1794473054215/`），最终图片专项 **21项/错误0**（`cherry-workbench-1794473382575/`）。实际宽高/等比/对齐、深浅/窄屏、工具/UI及撤销可见验证；`images-negative-control.log`移除尺寸样式后在240×120断言处失败，恢复后通过。图片最终聚焦用例 **55/55**（`images-final-focused-v2.log`）。

独立Release/真实Windows选图和SDK：`docs/audit/images-desktop-20261112-164715/`，身份`com.mosaicmind.releasesmoke.appearance20261112164715`，**22项/错误0**；正常关闭重启 **5项/错误0**。写入/正常关闭前核对PID/EXE/StartTime/appId及独立SQLite路径，WebView脚本与当前dist完全匹配。合成PNG通过原生对话框/明确准备确认插入、640×320原图解码、240×120显示与同原文落盘；SDK/stdio/pipe发现/授权/查询/180×90真实像素/幂等/原任务重试/冲突与一次撤销。正常关闭保护未应用200px草稿，放弃后关闭；重启精确恢复源文/资源及240×120。两次均正常退出，无强制结束；未启动默认身份/写真实库。

产物：`output/MosaicMind-0.1.1-windows-x64-images-20261112-164715.exe`，21,566,976字节；SHA256 `44F54ABCBA3082FD69FA4AF9F0742318AC9A0EBFB0F62041BE591D729097656B`。正常身份编译后复制交付；桌面使用同一前端bundle的独立身份版本。未安装或发布。

首轮导出扫描漏识别包装内资源、查询元数据UUID校验过严、驱动快照字段及发现工具数断言失败，均修复后重跑通过，日志保留在忽略的`docs/audit/images-*`。原始截图/日志不进入源码测试搜索。真人IME/读屏/物理DPI、完整真实模型会话、其他格式/阅读器图像排版及既有T14发布阻断仍未验收；本轮历史验收不涵盖后续裁剪；旋转与覆盖原资源文件未实现。

## 分栏拖宽（2026-11-18）

- 可编辑分栏中，已加载的受管图片角上显示宽度把手。移动达到 4 CSS px才暂态调整；宽度限制在正文列和既有 1–4096px 范围，高度等比。居中时两边同步，右对齐时拖左边。松手将结果按 CSS px 写入，保留对齐、原图字节、alt/title 和共享定义；一次局部事务/撤销，复用保存链。百分比可继续在「调整图片」面板设置，该面板也是键盘与无拖动替代入口。
- Esc、指针取消/失去捕获、窗口失焦/尺寸改变、候选输入、过期预览或切换模式时取消暂态；候选输入、只读、弹窗和过期会话不能提交。阅读及图片/表格暂存面板不显示把手。分栏预览绑定会话 ID 和版本，重开同一笔记不复用旧会话的结果。设计借鉴调研所列 Cherry（Apache-2.0），图标使用锁定 Lucide 1.55.0（ISC，沿项目许可清单）；无新依赖，无独立工具/持久任务。AI/MCP 用既有 `markdown_images_v1` / `markdown_image_v1.set`，与拖动复用精确图片计划和同一编辑事务，不远程模拟指针。

复现：`node scripts/check-cherry-workbench.mjs --images-only`；分别加 `--image-negative-control`、`--image-width-drag-negative-control`，须在暂存 240×120、拖动实时宽高断言处失败。Windows 独立 Release：`powershell -NoProfile -ExecutionPolicy Bypass -File scripts/run-markdown-chart-desktop.ps1 -Scenario images -CdpPort 19894`。

- Edge 合成数据 **37 项通过**，两项负例按预期失败；对象与阅读 **27 项**、表格 **42 项**回归通过。图片专项涵盖真实拖动像素/原文版本、短位移、取消、过期、弹窗、受控 composition、阅读只读、深浅主题、560px 窄窗右对齐、百分比转像素及一次撤销。证据 `docs/audit/cherry-workbench-1794990679469/`（另有深浅主题截图）。
- 隔离 Windows WebView2 **27 项通过，重启 5 项通过**：真实选图与资源读取，拖动 240×120 → 200×100 暂态原文不变，松手一次写入、撤销/重做、SQLite 读回与重启像素，既有 MCP 工具的 SDK/stdio/pipe 权限与原回执；两个进程正常退出。证据 `docs/audit/cherry-images-desktop-20261118162426/`。
- typecheck、lint、Vitest **141 文件 / 1283 项**、生产 Release 构建、MCP 清单一致性通过。未做人操作的中文 IME、读屏、物理 DPI 或真实模型会话；本条拖宽验收不涵盖[引用替换](markdown-image-replacement.md)，未发布。
