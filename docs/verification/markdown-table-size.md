# T04 · 按尺寸新建表格

2026-11-20 · **已接入**。生产写作栏「表格 → 新建表格」打开 Cherry 9×9 原版尺寸网格；「快速插表」保留原两列模板，「文中表格…」仍编辑已有表格。旧布局由「插入 → 按尺寸插入表格」进入同一网格。

## 上游与动作对照

固定使用 Cherry Markdown 基础库 **0.11.13**、`3a5868d51ce28634cafbf4259e4ff6e3eb36fb57`、默认 `zh_CN`、`edit&preview` 浅色 1200×760 和 `editOnly` 深色 640×560。原版由「插入 → 表格」的 `toolbars/hooks/Table.js` 打开 `toolbars/BubbleTable.js`，不使用 `QuickTable`。生产移用网格 DOM、矩形高亮与 `sass/cherry.scss` 的尺寸、间距和主题规则，保留 Apache-2.0 来源及产物声明；不加载第二个编辑器，不调用上游回写。

| Cherry 0.11.13 动作／结果 | MosaicMind 入口／结果 | 证据与状态 |
|---|---|---|
| 打开 174×174 浮层，9×9 格、每格 16px，无输入框；鼠标移动高亮左上矩形，缩回时撤掉多余高亮 | 同一尺寸和 DOM 顺序；网格在宿主表格菜单的触发按钮旁，窄窗自动避让；保留浅、深色 | 上游 `01–03`、`07`；本地 `t04-hover-4-by-2`、`t04-keyboard-9-by-9-dark`；网格已对齐 |
| 点击 1×1 或 9×9，生成 `Header`、`------`、对应 `Sample` 数据行；表头不算数据行；原选中文字保留 | 同一模板，选区末端（反向选区取右边界）插入一个顶层 GFM 表格，选中文字和表外原文不重新写回；预览同步，可一次撤销 | 上游 `04–05`、`08`；浏览器、领域及隔离桌面；模板和结果范围已对照 |
| 原生 `td` 默认不可 Tab 聚焦；实测点外部不改正文但浮层仍可能原地保留 | 单一 Tab 焦点、方向键选尺寸、Home/End 到列边界、Enter/空格确认、Esc 取消回按钮；外点、切文档、正文变化或切换模式关闭；选区变化后拒绝旧确认，不写正文；高对比保留轮廓 | 上游 `06` 与控件快照；浏览器焦点、取消和负例；宿主无障碍与会话适配 |

网格范围是 1–9 列、1–9 数据行，不改变产品表格编辑容量。没有新增数字框或第二套表格模型。一笔补丁沿现有 `content.source`、换行映射、活动会话和保存协调器。拒绝过期位置、只读／关闭中／候选输入、多选、非安全块内部及会使顶层表格不成立的位置；不拆开文档元数据。旧固定模板及冻结工具不变。

`markdown_table_size_insert_v1` 是独立版本承诺：显式尺寸和固定原文/UTF-16 选区、`draft_read` + `edit`；沿 `notes_patch` 一次撤销、原 operationId、可查询/取消/原任务重试。查询、修改和删除使用既有表格工具；不操作窗口光标或尺寸浮层。例外、替代入口、责任人与复查条件见 `note.table_size` 覆盖记录。

## 复现与验收

```powershell
npm pack cherry-markdown@0.11.13 --pack-destination docs/audit
node scripts/check-cherry-table-size-upstream.mjs docs/audit/cherry-markdown-0.11.13.tgz
npm test -- src/application/markdownTableSizeTool.test.ts src/application/service.test.ts
node scripts/check-cherry-workbench.mjs --table-size-only
node scripts/check-cherry-workbench.mjs --table-size-only --table-size-stale-negative
powershell -ExecutionPolicy Bypass -File scripts/run-markdown-chart-desktop.ps1 -Scenario table-size
```

- 上游 8 条观察、控制台错误 0，`docs/audit/cherry-table-size-upstream-1795184906258/`。使用合成笔记、校验过的原 npm 产物和独立浏览器 profile。
- 本地浏览器 T04 19 项通过，`docs/audit/cherry-workbench-1795184832398/`；原快照保护移除后，旧按钮误插入的断言按预期失败，`docs/audit/cherry-workbench-1795184841048/failure.json`。同轮写作栏 47 项、已有表格 42 项通过，分别见 `cherry-workbench-1795184353611/`、`cherry-workbench-1795184524437/`。
- 新尺寸工具/服务测试 18 项通过，覆盖尺寸与 Unicode/CRLF、权限、取消、过期和回执重试；浏览器额外验证工具结果、预览与同一正文撤销。隔离 WebView2 8 项交互及保存检查、4 项重启检查通过；两次正常关闭，控制台错误 0。实测键盘、真实 SQLite 与重启，不使用真实库。证据 `docs/audit/cherry-table-size-desktop-20261120222401/`。
- 类型检查、lint、写作契约、MCP 矩阵、生产构建通过；前端全套 149 文件、1337 项通过，见 `docs/audit/t04-engineering-20261120222108/npm-test-final.log`。无原生源码改动；本轮原生验证为隔离 Release。
- 真人中文候选、读屏、物理 DPI 与真实跨进程模型会话未验。单元格原位编辑和可视换行属于 T03，仍未实现。
