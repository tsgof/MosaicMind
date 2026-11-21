# Word／网页富内容粘贴

## 行为与边界（2026-11-12）

- Markdown 正文 Ctrl+V 优先接收剪贴板 text/html，转为 Markdown；Ctrl+Shift+V 保留原生纯文本。支持标准 CodeMirror 和兼容 textarea；标题、搜索、表格面板和旧 TipTap 不走此转换。
- 保留标题、粗斜体、删除线、绝对 HTTP(S)/锚点链接、引用、列表、任务列表、代码和简单表格。适配 Word 内联 mso-list 编号/项目符号/层级、MsoHeading1–6、内联粗斜体及 StartFragment。只有 RTF 的来源继续走纯文本，不解析 RTF。
- 无表头表格首行用作表头并提示；短行补空格。合并、嵌套、超过100行或32列表格转为分段文字并提示。表格中的换行转为空格；单元格 pipe 转义。字体、字号、颜色、页布局、批注、修订和其他 CSS 不保真；下划线、上下标、高亮保留文字。
- 图片保留 alt 占位并提示通过原“插入资源”入口选择确认；HTML 与文件并存时不将整次粘贴误判为纯文件。纯文件粘贴仍走原资源批次。不读取 file:/data:/相对图片、不请求远程图片，不绕过资源租约或确认。
- 在 inert template 内解析，移除执行标签、隐藏节点、事件及非语义属性，过滤相对/危险链接。HTML 不插入可见 DOM。输入最多1,048,576 UTF-16单元、20,000节点/64层；固定原文和输出各262,144 UTF-16单元。超限/无文字显式失败，不截断后写入。
- 单选区局部替换、块内容必要空行、一笔事务/撤销；未触及正文、BOM、CRLF、尾空格与未知语法保持原样。多选区不隐式批量粘贴；composition、只读、关闭中或弹窗阻止富内容写入，保留原候选和草稿。失败可缩小范围、Ctrl+Shift+V 或重新粘贴，不自动重复写入。

2026-11-20：剪贴板同时提供不同的 Markdown 和可用纯文本时，可在粘贴后切换；见 [W01 专项](markdown-paste-format-switch.md)。

## 复用与扩展

使用锁定的 `mixmark-io/turndown 7.2.2` 和 `mixmark-io/turndown-plugin-gfm 1.0.2`（均 MIT，可商业分发）；开发类型 `@types/turndown 5.0.6`。安装包 LICENSE 已核对，依赖许可证闭包由 `scripts/editor-license-notices.mjs` 纳入 `public/EDITOR-THIRD-PARTY-NOTICES.txt`。宿主仅补 Word 特殊列表、HTML 安全边界、表格 pipe/表头和原文事务，未自研通用 HTML→Markdown 引擎。

转换/计划入口：`richPasteConversion.ts` / `richPaste.ts`；UI 为 `cherry/richPasteEvent.ts`。新增独立 `markdown_rich_paste_v1` 描述符，经既有 Markdown 工具注册进入 MCP；旧 v1 枚举/描述符不扩展。复用活动编辑器 patch port，不引入正文权威、Repository 或保存旁路。

工具接收调用者明确提供的 HTML 与固定 source/from/to/eol，返回原 `notes_patch` 结果及 warnings。查询沿 notes_read/notes_state，修改/删除沿 notes_patch，撤销沿 UI 共用历史；状态/取消/重试沿 operations_get/cancel/retry，固定 operationId 不重建任务。权限、session/version/revision、草稿/恢复/IME和冲突由原领域服务核验。AI 无系统剪贴板读取权限；例外、替代入口、验收人及复查条件在生成能力矩阵 `note.paste.clipboard`。

## 验证入口与限制

- 领域：`src/editor/richPaste.test.ts`，覆盖 Word/网页结构、危险 HTML、表格降级、固定原文/CRLF/Unicode与容量。
- 真实挂载：`src/editor/cherry/richPaste.test.tsx`，覆盖两输入通道、可见预览、混合HTML/文件、单次撤销/重做、composition、纯文本、只读及实际领域服务/MCP 的权限/取消/冲突/幂等/原任务。
- 独立版本 schema 黄金测试：`src/application/markdownRichPasteTool.test.ts`；既有契约黄金测试继续运行。
- 浏览器：`node scripts/check-cherry-workbench.mjs --rich-paste-only`；`scripts/check-rich-paste.mjs` 也进入完整工作台脚本。仅独立 Edge profile、内存仓储和合成 DataTransfer，不接触真实库或系统剪贴板。
- 负例：附加 `--rich-paste-negative-control`，仅本轮浏览器拦截转换模块并删除加粗标记，必须由实际粘贴结果检查拒绝。

2026-11-12 最终前端 **1162/1162**（100文件），数据库集成 **129/129**（已包含在前端总数），原生 lib 串行 **107/107**。写作设计契约、能力矩阵、typecheck、lint、生产构建及两个生产 Worker 均通过。构建保留既有大 chunk 提示，无新增原生代码或迁移。

独立 Edge 粘贴专项 **22项**、完整工作台 **284项**，控制台错误均0；已目视核对源码/实际预览、Word编号、pipe表格及图片占位截图。去掉加粗标记的最终负例在实际粘贴格式断言失败，未修改工作区实现。覆盖矩阵为 **411动作、110项部分接入、35工具，严格完成0**；未将系统剪贴板或真实模型验收登记为完成。

证据（均在忽略的 docs/audit）：

- 工程首轮 `checks-20261112-172559-bbb447ec/`；其中前端1161通过/1失败，为既有 `CanvasView.test.tsx:176` 的异步来源状态断言。该文件独跑10/10通过（`rich-paste-canvas-rerun.log`），随后未修改其实现/测试，全套复跑1162/1162（`rich-paste-tests-final.log`）。不改写首轮 exit1。
- 原生 `rich-paste-native-20261112-172621/cargo.log`，使用独立 TEMP 和合成测试数据。
- 专项 `cherry-workbench-1794475386808/`；完整 `cherry-workbench-1794475823726/`，含 results.json、身份和截图；完整日志 `rich-paste-workbench-full.log`。
- 最终负例 `cherry-workbench-1794475811874/failure.json`、`rich-paste-negative.log`，在“preserves emphasis”语义断言拒绝。
- 最初浏览器 `cherry-workbench-1794475234370/failure.json` 为 Vite 重扫旧 audit 扩展页面导致依赖504；验收启动器已限定当轮 index.html 并禁用浏览器扩展，后续正常/负例均实际运行。

真实 Word/浏览器复制到桌面 WebView2、RTF-only/系统位图、真人 IME/读屏及跨进程真实模型会话尚未验证；未安装、提交或发布，不解除既有发布阻断。
