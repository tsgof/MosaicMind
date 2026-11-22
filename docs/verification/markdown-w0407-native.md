# W04／W07 · Windows 桌面续验

2026-11-22 · Windows 11 隔离来宾，WebView2 `157.0.4341.60`，独立 appId `com.mosaicmind.w0407continuation`、独立 WebView profile 与单条合成 SQLite 笔记。构建 `Release --no-bundle`，SHA-256 `16515f8e79d4f18da2ccf57483ccc97fe1b76630677ac401b9a337ba95a4015e`。未访问正式笔记库或替换发布 EXE。

## 复测与修复

| 路径 | 结果 |
|---|---|
| W07 源码／标准、分栏／兼容 | 首版在 WebView2 请求指针捕获后，移动仍投递到正文。改为文档层追踪同一指针，浏览器模拟无捕获专项 28 项通过。隔离桌面双通道验证三段重排、拖动中不写原文或 SQLite、松手后精确落盘、多行转引用保留尾空格、单段引用转回、各一次撤销。 |
| W04 源码／标准、分栏／兼容 | 双通道验证斜杠菜单过滤、插入超链接并选中标题、应用后精确持久化，撤销回原查询；WebView2 组合驱动验未提交不弹候选、不写 SQLite，提交后选括号，光标位置与单次撤销均验。 |
| 真实微软拼音／兼容分栏 | 真实键序 `nihao` 出现系统候选，候选期间无宿主候选且原文未落盘；Space 确认「你好」，只改对应位置，撤销成功。另以 Windows 中文标点键产生 `【`，选择 `[]` 后验证落盘、光标与撤销。修复组合提交时 textarea 与底层投影暂用不同范围造成重复显示：确认提交的事务即可刷新投影，而不等待外围 composition 标志；复测相邻行只显示一次。 |
| 重启 | 正常关闭后重新打开同一条笔记，逐字比对 SQLite 原文和 revision 105；无临时菜单复原。来宾输入法列表已还原，VM 正常关机。 |

最终产物：操作 **20**、真实拼音／标点 **8**、正常重启 **1** 项通过，各最终阶段 WebView 控制台错误 0。`npm test` 162 文件／1436 项通过；lint、类型、Vite、Tauri Release 通过。W04 浏览器 21 组，W06 标题折叠 4 项，W07 无捕获 28 项通过。本次未覆盖人工读屏、物理 DPI、标准通道的真实拼音输入，也不替代正式发布验收。

## 复现与原始证据

- 证据和最终候选：`docs/audit/w0407-native-20261122-161715/`，HyperHand ZIP SHA-256 `4ddb6cfec68e2e1a1a607fec634a57ecdf6ae18f4339215e66035b08f58f36e9`。证据包含旧版失败复现和诊断，计数以上表的最终干净批次为准。浏览器：W04 `docs/audit/cherry-writing-assist-host-1795335534648/`；W07 `docs/audit/cherry-paragraph-handle-1795335598597-no-capture/`；W06 `docs/audit/cherry-source-fold-host-1795335587136/`。
- `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/build-w0407-native.ps1` 构建独立产物。仅在隔离来宾部署产物和 `scripts/check-w0407-native.mjs`；创建新 WebView profile，确保该 appId 的库为空，再用独立 CDP 端口启动。运行 `node check-w0407-native.mjs <端口> <已核验 PID> verify`。操作前核验路径、SHA-256、启动时间和专用 WebView profile；脚本另核对 appId、PID、库路径。`resume`／`repeat` 只用于本轮已校验的既有合成状态，不得接真实库。
- 物理键续验：同一合成文档运行 `os-ime-prepare`，切换到微软拼音，打 `nihao` 后运行 `os-ime-pending`；空格确认后运行 `os-ime-commit`。用中文标点键入 `【`，方向下两次加 Enter，再运行 `os-punctuation-choice`。正常重启后以新 PID 跑 `restart`。
