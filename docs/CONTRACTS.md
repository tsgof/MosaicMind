# 不可破坏的行为约束

本文维护实现和后续修改必须遵守的不变量，不表示全部路径已通过验收。已知实现缺口与修复顺序见 [STATUS](STATUS.md#改进优先级与实施入口)及[架构评审](ARCHITECTURE_PLAN.md#2-当前架构证据与缺口)。具体阈值以代码常量及测试为准，调整须说明兼容、数据与性能影响。

## 原文与编辑会话

- Markdown content.source 唯一权威，标题独立。派生 AST/HTML/plain text 不反向覆盖原文；禁止整篇重新序列化。src/services/markdown.ts 的旧有损转换不能直接当作安全迁移。
- 旧裸 TipTap 文档可读写。转换仅通过明确有损确认新建 Markdown 副本，保留原记录和会话，不能静默覆盖；行为与验证见 verification/workbench-file-workflow.md。
- 分栏代码正文原位编辑是同一会话的输入投影：用户确认实时写回，不逐键保存。绑定活动会话、版本及代码正文范围；只走宿主键入事务，禁止误闭合围栏，保护真实候选，使用主编辑器的撤销。冲突或非法输入不写回，保留未写入内容可复制或退出。
- 区分编码 BOM 与正文 FEFF；保留 Unicode/组合字符、LF/CRLF、尾空格、空行和末尾换行。源码 UTF-16 偏移与 CodeMirror 归一化 LF 偏移须映射。
- 模式/设置/视图切换或保存回执不重建编辑会话、不丢选区、滚动和 undo。真实 composition 期间不覆盖输入、不提交半个候选。标准／兼容输入共用历史；兼容输入仍是单选区。源码／分栏含标题候选时，CodeMirror 提供行号和标题折叠，原生 textarea 只输入活动原文范围；折叠不进入草稿、版本或 MCP 契约。
- 写作候选只在当前输入会话内显示，确认时校验版本和选区；组合未提交不应用。段落拖动按下即锁定会话与原文范围，只在同一连续顶层段落区间松手时提交。转换只针对校验通过的普通段落或单段引用；不由光标/悬停重新猜目标，取消或过期不改原文。
- 文档标签是窗口内会话，不是最近历史。仅确认无未提交草稿的会话可停驻；保存待核实、冲突或恢复暂停时仍持有原会话、检查点和固定请求。切回不接管外部 revision；关闭不删除。见[文档标签专项](verification/document-tabs.md)。

## 保存、恢复与关闭

- 600 ms 保存使用不可变快照、固定 operationId/request/expectedRevision；响应丢失先查原操作收据，重试同一请求。unknown/conflict 保留草稿，不借其他写入者 revision 覆盖；旧收据不能清除新编辑。
- 内容、索引、引用、历史和回执在一次原生事务内提交，不能跨 IPC 拼 BEGIN/COMMIT。所有关闭 flush 路径都尝试，一处失败不能跳过其余正文；未解决时阻止关闭。
- 草稿检查点 750 ms 合并/背压；提交前完整意图落盘，启动时核对原操作回执；recoveryHold 防止自动保存抢写。原文更新/删除时只能安全恢复为副本。仅承诺已经完成的检查点，不承诺每字符断电耐久。
- 草稿 journal 每份 32 MiB，总量 256 MiB/64 会话；未确认草稿不得自动淘汰。
- 工作区副本捕获可见草稿和合法目标，固定 operationId/request；提交前持久化意图，启动加载未确认任务，stage/commit/resolve 失败只重试原请求。正文/位置/附件/资源授权/收据原子提交，原会话和后来输入保留。关闭独立等待副本与素材导入，未确认结果阻止退出。
- 历史分页 20，精确哈希/diff/安全预览，恢复是新 revision。恢复目标和前后版本保护 30 天；200 条/32 MiB/90 天为软限制，最新 20/24 小时及草稿依赖受保护，维护每批 50。已确认收据超过 30 天可压缩，保留永久 operation/request 哈希墓碑拒绝重用；不自动 GC/VACUUM。

## 导入、资源、导出与备份

- 独立导图视觉范围不裁剪 MosaicMap 源文件；范围、预览与最终字节共用固定场景，过期生成不得确认。PDF 分页完整放置节点及关系标签，分页低于 8pt 或超预算显式失败（整图缩放一页低字号仅警告）；原任务重试校验拥有的暂存身份与原始字节，已验证文件篡改不得静默修复。规则见 verification/mindmap.md。

- 导图关系端点调整先预览再确认，绑定会话/文档/折叠快照并重新校验；走线偏移以端点中点为基准。折叠关系按 ID 去重归到最外层可见折叠祖先，内部关系仅计一次；全图列表唯一。画布/导出共用几何，规则见 verification/mindmap.md。

- 独立导图样式优先级为整图默认→一级分支→节点覆盖；缺少 styleOverrides 的旧节点继续使用原 style，不自动移除旧值。主题切换默认保留覆盖，清除须显式选择；格式刷仅写有效格式快照，批量应用/重置单次撤销。画布、测量、导出共享 styles.ts 解析，规则见 verification/mindmap.md。

- 导图系统粘贴必须读系统剪贴板，只有文本、sequence、随机 token 完全匹配才复用应用内结构。外部文本先确认；剪切写入确认前不删源，同图延迟移动校验来源会话及本地版本，跨图确认转为复制且保留来源。一次粘贴/移动一个撤销单元，失败继续保留既有草稿恢复链路；限额与解析规则见 verification/mindmap.md。
- Markdown 导入单文件 1 MiB，最多 32 文件/8 MiB；严格 UTF-8，BOM、统一 LF/CRLF，拒绝混合换行/裸 CR，不修改原文件。
- 外部 `.md` 独立于 SQLite 笔记；仅用户显式授权和保存可写回，固定文件身份、指纹、operationId 和原请求，私有草稿／未决意图不自动重放。详见[原位保存](verification/external-markdown-save.md)。
- 资源单批 16 文件、单份 8 MiB、合计 32 MiB；PNG/JPEG 最大边 8192/1600 万像素，禁 SVG/HTML，不执行附件。权限链 operation→asset→source→storage+SHA，不授权远程/file:/邻居文件/其他文档；不可变文件先落盘再数据库提交。正文内 MP3/WAV/MP4 播放只在显式加载后按文档绑定、MIME、签名和摘要读取，沿用同一上限，不开放外部 URL。 视频封面是独立的同文档 PNG/JPEG 引用，随可见预览加载；原生先核对资源绑定类型再开启文件，不借封面读取媒体。备份／打包按精确源码位置识别封面引用。见[受管视频封面](verification/markdown-inline-media.md#受管视频封面)。
- Word/网页 HTML 粘贴只在 inert template 清理后转成局部 Markdown 原文事务，一次撤销；不插入原始 HTML、不自动加载/授权图片或相对/本地资源。失败/超限保留正文，纯文件仍经原资源确认。AI 只转换调用者提供的 HTML，不读取系统剪贴板；范围与降级见 verification/markdown-rich-paste.md。
- 独立导出为 Windows 目录而非 ZIP，固定可见草稿；只精确 patch AST 指向的合法引用，未知语法和代码原样保留。正文 4M 字节/4096 引用，16 逻辑资源/32 MiB，单份 8 MiB。部分导出必须确认 issues；不覆盖，使用同盘 staging，仅清理本次拥有的路径。
- v2 备份采用已提交 SQLx 一致性快照、流式完整校验，兼容读取 v1。恢复确定性映射 ID、独立副本、整批事务与固定重试。排除未保存草稿、已删历史、AI/图谱/画布/设置/密钥/原始收据，不能宣传完整工作区镜像。
- v3 起在同一快照/恢复事务中纳入独立导图正文及数据库仍保留的全部版本；严格验证主题、关系、样式与嵌入背景，当前索引从正文重建。兼容 v1/v2 原范围和旧恢复意图；未提交笔记/导图草稿仍明确排除，不宣传完整工作区镜像。未知或未确认持久恢复阻止原生另开任务。格式、预算与验证见 [v3 交付约束](verification/mindmap-backup-v3.md)。
- v4 备份仅含已保存白板/白板历史/受管资源，不含草稿或任务。v5 在同一恢复语义上以流式方式加入已提交笔记、独立导图、白板、保留历史与文档书签，兼容读取 v1–v4；书签可含草稿定位片段，但不备份完整未提交草稿会话。恢复沿用固定快照、独立副本、整批事务与固定重试；未知或未确认持久恢复阻止原生另开任务，不宣传完整工作区镜像。
- 备份资源单份 32 MiB、4096 份；manifest 64 MiB、包 512 MiB。哈希检查完整性而非可信身份/加密。T14 第一性能轮 52 历史导致 manifest 超限并可见失败，不能隐藏失败或擅自提高上限。

## 安全、AI 与性能

- 独立导图沿用每图历史 100 条/32 MiB；会话总量 256 MiB 为新会话准入的逻辑估算预算，最多 64 会话，不能借预算自动丢弃已有历史或受保护草稿。启动检查点恢复与安全恢复副本豁免准入预算；已有会话仍可编辑/重试。文字测量缓存最多 6000 条/估算 4 MiB，关闭释放派生测量数组；预算不等于实际 renderer/进程占用上限。见[性能续测](verification/mindmap-performance.md#mindmap-desktop-performance-continuation)。

- 导图画布关系绘制只对共享关系几何做视口裁切，虚线相位延续，裁切处不冒充真实箭头端点；不改存储、布局或导出场景。大纲虚拟树提供完整同级位置/数量，并保持活动后代实际挂载；画布单焦点配合方向键导航，节点/边不重复加入 Tab 序列。性能实测边界见[性能与可访问性记录](verification/mindmap-performance.md#mindmap-desktop-performance-accessibility)。

- Markdown 外链 MP4 是可信本机确认后的临时播放：打开预览不解析来源或请求媒体；只传已审阅的公网 HTTPS 视频地址，确认失效或离开即取消/释放，不写源文、缓存或资源库。见[外链视频](verification/markdown-external-video.md)。
- CSP 的 `default-src` / `script-src` 为 `'self'`，不加 `unsafe-eval`；`connect-src` 另允许 IPC、HTTPS 和 localhost/127.0.0.1，不能描述为所有连接仅限 self，也不因此保证端点支持 CORS。配置以 `src-tauri/tauri.conf.json` 为准。Ajv standalone 校验器构建期生成；历史首启黑屏来自运行期 schema compile 被 CSP 拦截，用预编译和错误重试 UI 修复。
- 云端上传范围/费用明确确认；结构输出 schema 校验，先 pending 人工审核，证据用字符偏移/PDF 页码/音频毫秒定位。模型无数据库权限，API Key 只存系统凭据库，不进日志、源码、明文 DB 或同步。
- 系统凭据库存储不代表已实现原生认证边界：现有 `TauriCredentialStore.get/has` 仍将已保存 key 读回 renderer，Provider 默认 fetch。G-mini 的不返 renderer 要求是待实施门槛，见 [R1-A](ai/R1A_SPEC.md)；不能把目标写成当前保障。
- 预览 150 ms 防抖，以 noteId/localVersion 拒绝旧结果，单在途+最新排队；完整文档消费者使用独立 Worker，不复用裁剪预览结果。
- React 渲染缓存 2048 项/4 MiB，签名校验；图片编码数据 16 项/32 MiB，含在途引用计数、LRU/TTL。失败/取消释放和文档切换有界。
- 100k 宿主输入至第二 rAF p95 ≤50 ms；预览扣除 150 ms 后 ≤300 ms；1 MiB 首开 ≤2 秒、热切 ≤700 ms。保留全部慢样本，双时钟/nearest-rank，不能冒充屏幕扫描、真实 IME 或所有大小实时性。最新大文档限制见 STATUS。

## 验证边界

独立 appId/合成数据；修改或强杀前核实身份、路径、PID/EXE/StartTime。真实库/草稿/凭据/安装不用于试验。CDP、SQL 和故障注入只能证明各自边界；原生对话框、系统剪贴板、拖放、IME、DPI、读屏、断电、安装升级卸载须实际操作并记录环境。缺少隔离环境的项目保留待验。不得覆盖旧失败或把短稳写成 30 分钟；生成证据放 docs/audit，精简结论才进仓库。

## 独立导图搜索与历史

独立导图搜索仅为会话查询：mapId/sessionId/localVersion/requestId + 正文/编辑快照绑定，可取消分片扫描，旧结果不可定位。搜索展开不写 document、checkpoint、view.selection 或撤销栈；定位等待对应布局，退出恢复视口/焦点，IME 期间不接管快捷键。具体文字/备注匹配、编辑和关系规则见 [搜索规则](verification/mindmap-search.md)。

独立导图历史恢复：读事务返回 head/来源版本；确认绑定会话、本地版本、来源 revision 与完整快照，原生事务拒绝过期来源/head/快照。恢复生成新 revision，沿用固定意图/检查点/原回执，禁止借其他写入者 revision 重放。预览不更换当前会话或结束输入；恢复仅允许无未确认任务的干净会话。普通保存保留 20 版，恢复事务不清理已有版本；后续普通保存仍执行原滚动保留。见 [专项](verification/mindmap-history.md)。

## 外部连接实验接口

MCP renderer 恢复边界：主页面开始加载时，原生停止上一 renderer 的管道，撤销其连接授权并释放待回复通道；不取消或重放领域事务，不清除持久原任务/草稿/回执。新 renderer 默认关闭，启用后使用新 endpoint，必须重新授权；旧批准不继承。通道关闭或原生超时只表示回执未核实，不能据此声称事务失败。

MCP 默认关闭，实例专属 pipe 只连接现有应用；clientId/PID 来自 native，模型参数不能授予权限。稳定 principalId 只由可信 UI 显式选择，各次授权独立 generation；断连/停止/退出撤销许可，重连不继承原批准。授权到 project/object/action，草稿读取独立；结果与任务游标披露前重新核对当前范围和对象归属。

局部 patch 使用 content.source 原始 UTF-16 半开区间，禁止切开 CRLF/surrogate，严格原文/会话/版本前置条件，经现有 CodeMirror 单次 transaction，不重建编辑器。保存固定快照/原请求及回执，复用协调器和私有 journal；journal 后、原生提交前再查授权，后续自动 flush 不绕过已撤销的外部提交权限。新操作不替换 pending，不采纳其他写入者 revision。

迁移 0018 在同库持久记录操作身份；metadata 不含正文，独立 recovery 仅为授权原任务恢复存固定输入，不作为诊断。0020 将 4096 改为未归档活动上限，恢复输入仍为 256 条/8 MiB UTF-8。终态、无 recovery 且结果非 unknown/awaiting_user 的任务每批最多 50 条无损转入永久身份层，保留不可变身份及 state/noteId 摘要，完整结果/原回执无损 gzip 存储并在读取时还原；不省字节、超出 128 KiB 或缺压缩 API 则原样归档。禁止删除、重新激活或修改永久记录。准入满时自动维护同主体/项目；UI/MCP 共用 operations_capacity/operations_maintain。计数由同事务触发器维护；永久层持续占用磁盘，不执行 VACUUM，不以清库绕过幂等。详情见 [生命周期设计](mcp/architecture.reliability.md#可靠性与兼容细则)。恢复先核对原领域请求/回执，不确定 patch 不重放。

旧 TipTap 副本确认持久绑定原 operationId、目标、转换及原富文本摘要、范围、5 分钟期限与授权代次，仅可信 UI 可批准。断连/重启须新授权和新批准，不发替换 ID；拒绝/取消可查询。查询/排队可取消，进入系统提交后只核实真实结果，不假回滚；断连/超时不等于取消。详细边界及剩余门槛见 [架构](mcp/architecture.md)和[验证](mcp/verification.md)。

原任务查询仅需 read；operations_cancel 还须 edit（可信 UI 明示），只读重新授权不能取消原待确认任务。operations_retry 仍须通过原命令的动作与范围检查，不借任务查询权限升级写入。

独立导图 MCP 使用 typed object，不改变既有 noteId；笔记许可不授予导图许可。新建必须同时可读取核验；原领域回执方可报告 committed。非激活创建、批量原子草稿命令、固定范围读取和保存 guard 复用原 domain/workspace/checkpoint/事务。源导出固定已保存 revision，独立 export 权限和逐任务可信 UI 确认；模型不能传路径，不覆盖现有文件。原生目标授权不持久重建，发布前重启丢失目标时保持 unknown，不能盲目重选目标。typed object 从迁移 0019 引入；0021 增加独立白板，0022 增加导航/文档书签；当前迁移已至 0022，后续只追加 0023+。实现说明见 [MCP 架构细则](mcp/architecture.reliability.md#0019-业务闭环增量不等于阶段-25-完成)。

MCP 输出按最终完整 NDJSON（含双份 text/structuredContent 与换行）限制 1 MiB；队列与写入最长各 5 秒，失败关闭通道并记录固定脱敏原因，不改领域结果。普通请求队列不阻塞取消通知。意外执行/输出校验错误返回关联 RPC 内部错误；保存可能已完成时查原 operationId。会话停止/断连释放协议任务及 pending channel，不删除领域恢复输入。

导图默认每页最多 128 主题，按完整响应 UTF-8 字节动态缩短；summary/topicIds/subtreeId 可选。普通 saved 读取只传有界候选主题和去正文 header，最终检查轻量归属/revision；草稿重查 session/localVersion，不缓存绕过撤权。列表续页携带 mapListVersion → listVersion，导图库 epoch 变化拒绝续页；缺版本的旧 offset>0 调用明确拒绝，客户端须重读首页。v1 信封、原操作/原回执保持；输出 schema 按 state 和命令类别校验。

## 图示白板独立格式

`mosaicmind-whiteboard/1` 使用独立表和 0021 迁移，不能写入 MosaicMap schema。元素 ID 稳定；只接受固定引擎词汇和受管 PNG/JPEG。保存使用固定快照、原 request/hash、operationId、session/localVersion 和 expectedRevision 的 CAS 原回执；unknown/conflict/recoveryHold 保留草稿，先核原回执，不能采纳其他写者 revision 重放。Plait 同步事务预检与宿主唯一撤销、恢复检查点、AI 效果回执原子落盘及文件边界详见 [白板专项](verification/whiteboards.md)。白板从 v4 起纳入备份，版本和排除项见上文备份规则。

## 界面绘制边界

正式采用混合绘制：成熟编辑器与真实原生会话负责正文、字形、光标、选区、IME、复制粘贴、撤销和滚动；HTML/CSS负责布局、面板、表单和普通文字，SVG用于有明确收益的图标、图形、连线和状态。不设置全量SVG覆盖率，不把原生绘制登记为欠账。绘制层不新建正文状态、保存/撤销链或业务接口；必要的兼容输入桥接仍沿原协调器。当前范围与证据见[绘制收敛](verification/rendering-convergence.md)。
