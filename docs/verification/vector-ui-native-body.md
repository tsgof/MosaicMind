# 历史记录：兼容正文 SVG 绘制（2026-11-14）

> 本页保留当时实验结果与失败；其中全量SVG目标、待迁移/纯度条件已于2026-11-14取消。当前实现与验收以[绘制收敛](rendering-convergence.md)、[技术边界](vector-ui.md)为准，不以历史实现冒充当前通过。

`nativeMarkdownInput` 按扩展注册、原会话、导航测量和绘制拆分。原 textarea、CodeMirror 文档/事务/历史、IME 输入与保存链不变；不生成第二正文状态，不写输入值、选区或滚动来实现绘制。

`NativeMarkdownPaint` 的不可编辑测量层保留浏览器换行，用相邻的最多 2048 UTF-16 单元 Text 节点缓存布局。保留未变前后节点；二分定位可见块，再测量可见行。跨缓存边界的同一行合并后由 SVG shaping，tab 保留原生锚点。测量层受裁剪，不增加即时编辑的文档高度。原生 transient value 直接投影到 SVG 预编辑字形和下划线；提交前不改 content.source。SVG 选区和光标沿原 textarea 选区。

本实现复用固定 CodeMirror 和浏览器布局，无新增依赖或 vendor 修改。背景、原生滚动条及其他剩余装饰仍按台账 S1/S2/F1 处理，不能将字形完成写成全部绘制完成。真人系统 IME 候选、物理 DPI 和读屏仍待人工验收。

## 验证入口

- `node scripts/check-vector-ui.mjs --native-editor-only`：真实迁移后的 SQL.js/Repository/CAS、100k 输入、跨模式同一 textarea/撤销、原生点击与 SVG 字形坐标、选择/光标、CDP 预编辑和提交/撤销、1MiB 多行/单段、即时编辑高度、缩放/高对比及隐藏绘制层负例。
- 同命令增加 `--native-editor-negative-control`，预先隐藏 SVG，必须在像素断言被拒绝。
- `scripts/check-vector-editors-desktop.mjs` 加入兼容正文。仅由既有独立 appId/合成存储启动器调用；先核验 PID、EXE、StartTime、native 身份及数据库路径，再操作。原生 SQLite 写入由 UI/Repository 完成；检查完成正常关闭。

## 已有结果和修复

最终生产 Edge 完整检查 `docs/audit/vector-ui-1794657227761/` **240项、错误0**：兼容100k输入 p95 **33.1ms**，单段1MiB首开 **1273ms**、末尾48个SVG run，单段输入 p95 **112.9ms**。不宣称大正文输入无延迟。专项较早 `vector-ui-1794656437345/` 16项通过，单段首开1142ms/p95 106.4ms；原生点击坐标已在最终完整检查覆盖。

像素负例 `vector-native-negative-verified.log` 在目标字形断言拒绝；较早与其他工作重叠的负例先触发性能门槛，保留 `vector-native-negative.log`，不冒充目标负例成功。

首个隔离 Release `vector-editors-desktop-20261114194116/` 自动检查39项，正常关闭；截图暴露原保存状态误报：固定快照的回执在composition期间返回会将状态设为error，结束组合且无新版本时无法恢复。真实Repository集成复现先得到error/saved失败，再修复仅显示状态与组合结束协调；保持原operationId、request、expectedRevision、原始回执及确认协议。真实格式错误仍保留error，由正反集成用例保护。

最终全量前端 **1215/1215、126文件**，类型/lint/构建及生产Markdown/导图Worker通过。日志为 `vector-native-full-tests-final.log`、`vector-native-build-final.log`、`vector-native-lint-verified.log`、`vector-native-{markdown,mindmap}-worker.log`。最终隔离Release **40项、错误0**：`vector-editors-desktop-20261114195216/`，PID22852；正常关闭durable=true/forced=false。已查看最终组合输入、普通和高对比截图；明确检查组合撤销后回到已保存，未以重试按钮掩盖状态错误。CDP输入不冒充真人系统IME验收。

早期两次高对比截图超时，分离缩放/高对比后复验通过；同时修正空 font shorthand 的显式字体属性投影。早期单段夹具缺 textFormat 被 Repository 拒绝，修正夹具；窄屏返回后侧栏保持折叠，测试通过真实导航按钮展开。原始失败日志全部保留于 audit。
