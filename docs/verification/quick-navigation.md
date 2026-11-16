# Markdown 左侧快速导航

2026-11-16。仅 Markdown；旧 TipTap 不显示入口、不转换。现有右侧目录保留。按用户要求分阶段提交并构建本地 EXE，未发布或操作用户真实数据库。

## 行为与边界

- 编辑区内部预留窄栏：标题长线、段落短线、当前位置轮廓和独立书签图标。每组最多 48 项，可翻组；当前项跟随实际滚动或选区。无标题也可导航。分栏跟随最近操作的源码/预览侧，同步滚动不争抢控制。
- 悬停或聚焦只展开一个摘要卡片，复用已有 Markdown AST 派生的纯文本（最多 320 码点），不请求 AI、不改正文或选区。卡片使用已有 Floating UI 进行窗口边界约束，移入卡片保持展开，离开后 200ms 关闭。键盘右方向键进入操作按钮，Esc 关闭；窄窗由单入口展开列表。支持主题、可见焦点和减少动态效果。
- 明确定位才滚动并闪示目标；源码沿原编辑器选区/滚动入口，阅读或分栏预览侧保留源码选区。CM 使用行装饰，textarea 复用原生镜像坐标只照亮目标文字行，保留原背景。不重建编辑器、不切文档/模式、不写正文或清除撤销历史。组合输入、模态窗口及过期快照拒绝定位。
- 外观设置中的“左侧快速导航”沿原设置仓储持久化。隐藏界面后，共享领域入口仍可用于已授权查询/定位。
- 书签支持创建、取消、查看、定位、改名、删除及显式“绑定当前段落”。书签元数据独立保存，具有稳定 UUID 和 CAS 版本；添加/取消立即同步卡片、导航和 MCP。每文档最多 256 个有效书签，单目标原文最多 8192 UTF-16 单元。
- 位置绑定 noteId/sessionId/localVersion/revision/sourceHash；原文片段及前后文用于再次校验。相同快照也核对原片段；不同快照禁止直接使用旧偏移。CRLF 原文偏移与 CodeMirror LF 通过现有行/列映射转换，保留 UTF-16/代理对边界。目标删除、文本改变或匹配不唯一时显示失效，须用户重新绑定；不能可靠证明位置时宁可拒绝定位。
- 原文唯一权威仍为 `content.source`。摘要只在解析阶段为标题/段落派生，卡片按需创建；不整篇 stringify、不重复解析全文。

## 存储、备份与接口

追加迁移 **0022**，原生 `BEGIN IMMEDIATE` 内完成作用域/已保存 revision/书签版本检查、元数据写入及原回执持久化。回收站保留元数据，恢复后重新校验；真正删除文档时 FK 级联删除书签。原操作回执永久保留，不自动清理不确定请求；每文档最多 1024 个书签记录（含墓碑），每窗口最多 256 个待核对操作记录，核验持久回执后释放相应内存记录。未知结果以原 ID/原参数重试，不能换 ID 重放；连续 260 次已提交修改后仍可读取首次原回执。

备份升级为 **v5 / MMBK0005**：包含书签元数据（可能含草稿定位片段、上下文和快照哈希），不包含完整未提交草稿会话。预检和恢复显示书签数量；恢复为副本时重映射书签及所属文档 ID，保留原片段再核验，资源 URL 改写无法核验时失效。v1–v4 仍可读，界面明确提示旧包没有书签；原环境操作回执不随包恢复。

UI、内部消费者和外部 MCP 共用 `navigationHandler` / `createNavigationTool`。独立 `markdown_navigation_v1` 描述符与版本信封提供 query/locate/create/update/delete，不扩充冻结旧 v1 Action 枚举。查询需要当前文档范围 read + draft_read，定位及元数据修改另需 edit；异步边界复核授权、活动会话和原生文档归属。返回明确的权限、冲突、容量、取消、失效与未知结果以及可核验原回执。只操作当前活动文档；不自动打开其他文档或覆盖草稿。

覆盖矩阵新增 6 项：query（含书签查询）、locate、create/update/delete 五行部分接入；visibility 显示设置仍登记 UI 入口及待接入原因、验收人和复查条件。SDK 通过不代表真实模型会话通过，严格完成计数保持 0。

复用已有 `@floating-ui/react` **0.26.28 / MIT**（floating-ui/floating-ui）、CodeMirror 和本项目派生/滚动映射，无新增生产依赖。验收用 Playwright **1.65.1 / Apache-2.0**（microsoft/playwright），仅安装到忽略的审计目录。

## 验证入口与证据

```powershell
npm run typecheck
npm run lint
npm test -- --maxWorkers=2
npm run build
cargo test --lib --manifest-path src-tauri/Cargo.toml
python scripts/mcp-capabilities.py --check
$env:MOSAICMIND_BROWSER_NODE_MODULES=(Resolve-Path docs/audit/navigation-browser-runtime/node_modules).Path
node scripts/check-quick-navigation.mjs
node scripts/check-quick-navigation.mjs --locate-negative-control
node scripts/check-quick-navigation.mjs --validation-negative-control
node scripts/check-cherry-workbench.mjs --outline-only
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/run-quick-navigation-desktop.ps1
```

两个负例命令必须非零退出，分别破坏真实定位和锚点校验。桌面脚本要求先构建前端；为每轮生成独立 appId、EXE 副本及全新合成存储，操作及正常关闭前核验 PID/EXE/StartTime/appId/数据库路径，绝不使用默认应用或真实库。

本轮结果和最终证据目录在下方登记；原始截图、日志、合成夹具均只在忽略的 `docs/audit/`。

- 浏览器：末两轮各 79 项通过，`quick-navigation-1794819097834/results.json`、`quick-navigation-1794819190821/results.json`。四模式 × 两输入、原始 CRLF/代理对、130 段长文分组、无标题和重复段落、真实源码/预览滚动定位、卡片移入、正文插入后书签跟踪、删除重复目标不误认剩余段落、同步图标、模式切换保留实例/撤销、窄窗键盘/卡片边界、深浅主题、外观开关与右侧目录。三个兼容输入模式另以实际截图像素验证目标行变化、相邻行不变；取样前移出摘要卡片，避免采到卡片遮盖区域。截图见同目录 `standard-分栏.png`、`compatible-源码.png`、`narrow-keyboard.png`；桌面截图见下方目录。
- 桌面：最终构建 `quick-navigation-desktop-20261116165308`，创建 7 项、重启 9 项、真实 SDK 16 项通过。含原生事务/持久原回执、设置恢复、原文精确恢复、跨新会话定位、SDK 拒绝未授权读取、同参数幂等/异参拒绝、CAS 冲突、定位和 UI 同步。进程均已正常关闭。早期 `quick-navigation-desktop-20261116163819` 的即时回执计数断言失败；独立复查见两条请求/回执与元数据一致，最终驱动显式等待持久结果再核验，未确定归因，失败及复查日志保留。
- 工程：typecheck、lint、build 通过；前端 129 文件 / 1229 项通过（`quick-navigation-tests-confirmed.log`），原生 111 项通过（`quick-navigation-native-final.log`）。并发构建时曾出现一项既有 MCP 5 秒超时，独立及全量复跑通过，未扩大阈值；原始失败日志保留。备份工具末次描述变更后另跑 16 项通过。
- 负例：禁用真实定位后，在真实选区/滚动断言失败（`quick-navigation-locate-negative-final.log`）；破坏锚点解析后，取消书签按钮未同步，验收失败（`quick-navigation-validation-negative-final.log`）。未将“样式仍正确”视为通过。右侧目录独立专项 35 项通过，`cherry-workbench-1794817005524`；其布局负例也按预期拒绝（`quick-navigation-outline-negative.log`）。
- 驱动时序：早期快速连续切换滚动区时曾出现滚轮命中源码但实际未滚动、标记等待超时（如 `quick-navigation-1794817784319/failure.json`，wheel 未被 preventDefault）。脚本现以 600ms 分隔独立滚轮手势，并同时等待真实滚动位置和标记变化，末两轮通过；没有接管生产滚轮或放宽断言，早期失败证据保留，浏览器内部原因未作确定归因。
- 位置与领域单测覆盖原文纯文本、CRLF/代理对、失效和重复匹配、过期会话、权限撤销、取消、原操作重试及响应丢失后读取原回执。原生测试覆盖事务回滚、重开库、回收站、级联删除、保留原回执、v5 实际归档回读/恢复及旧版兼容。

真实微软/百度 IME、读屏、物理 DPI、多显示器及真实模型会话尚未验收；浏览器 composition 事件只验证保护条件，不能替代真人输入。桌面使用 WebView2 合成库，不代表干净安装或升级验收。原发布阻断保持。
