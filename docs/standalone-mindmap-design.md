# 独立思维导图工作台设计

日期：2026-10-21。状态：已实现（迁移 0017、src/mindmap/、src-tauri/src/mindmap.rs、mindmap_io.rs）；本文保留为设计记录。依据当前 README、STATUS、DEVELOPMENT、CONTRACTS、PRODUCT 与代码，不扫描历史归档。

## 1. 产品定位与边界

独立思维导图成为与笔记并列的一类项目文档。用户可以从空白中心主题开始，完全不创建、不打开、不绑定任何 Markdown 笔记，完成编辑、保存、重启恢复、导入导出。不存在后台服务器依赖，继续使用 Tauri 原生后端和 SQLite。

参考用户提供的成熟导图软件截图中的组织方式：主题/子主题工具、自由画布、布局与样式属性栏、导入导出、缩放和大纲。保留 MosaicMind 的项目、资料来源、隐私和恢复能力。效果图是产品概念，不表示相应功能已存在；没有据此宣称完成竞品功能调研或格式兼容。

| 能力 | 权威数据 | 用户能否自由编辑 | 与其他内容的关系 |
|---|---|---|---|
| 独立思维导图（新增） | MindmapDocument / Topic / Relationship | 可以，主题和内容由用户创建 | 可选关联笔记、素材和实体；不自动改它们 |
| Markdown 结构导图（另立能力） | Markdown content.source | 经局部源码命令编辑章节 | 正文的版本化投影，与正文同一 undo |
| 知识层级（现有实体导图） | Entity / Relation / Evidence | 通过明确的知识操作 | 编辑会影响共享知识模型 |
| 知识图谱（现有） | 同一共享知识模型 | 显式知识操作 | 展示多对多关系和来源 |

不将独立主题自动变成 Entity，不将主题名称自动写成 Markdown 标题。已有 mindmap_node_layouts 以 entityId 为键，不能作为新导图的主题存储；现有 ExplorerCanvas 也不能只改名称就承担主题树的全部语义。

## 2. 界面与交互

### 工作区

- 顶部应用菜单：文件、编辑、插入、格式、视图、工具、帮助。文件菜单提供真实新建、导入、导出、保存和恢复动作。
- 文档工具栏：导图名称、撤销/重做；同级主题、子主题、自由主题；关系线、概要、边界；备注、图片；导入和导出。尚未完成的功能不以可点击假按钮上线。
- 左侧：当前项目导图列表、搜索、新建、回收站、返回工作区；可折叠为更大的画布空间。
- 中央：双向/单向导图、折叠分支、自由主题、关系线、框选、缩放和平移；提供导图/大纲切换。
- 右侧按选择显示“样式 / 内容 / 来源”；无节点选择时展示整图布局、主题与背景。面板按需关闭。
- 底部：保存状态、真实主题数、缩放和视图控制。模型计数包括折叠主题，另显示可见数量时必须区分。

效果图路径：`docs/audit/imagegen/standalone-mindmap-20261021/mosaicmind-standalone-mindmap.png`。保持浅色专业工作台，不引入会员入口、云同步假状态、广告和无意义进度。

### 操作约定

| 操作 | 结果与约束 |
|---|---|
| 新建导图 | 新建独立文档与中心主题；默认“未命名导图”，名称可修改 |
| 单击主题 | 选中并更新属性，不自动打开关联笔记或抢走其他窗口焦点 |
| 双击 / F2 | 编辑主题文字；composition 期间不处理提交快捷键；Esc 取消 |
| Enter / Tab | 显式进入画布主题编辑上下文后，分别新建同级/子主题；中心主题 Enter 新建一级主题 |
| 普通 Tab/Shift+Tab | 默认在 UI 控件间移动焦点；不能在浏览上下文创建内容；Esc 退出主题编辑上下文，界面显示当前模式 |
| 新建自由主题 | 生成无父级的浮动主题，可以继续添加子主题；不是全局实体 |
| 拖动主题 | 默认提供重排/换父的明确投放区；画布普通位移与结构投放以手势状态/显式模式区分，松手前显示将执行的动作 |
| 自由布局 | 显式进入自由布局后拖动仅改变位置，不改 parent/order；可锁定位置 |
| 关系线 | 创建独立的跨分支有向/无向关系，可有标签；不改变父子树，可形成关系环 |
| 主题备注 | 节点内存独立纯文本备注，首期不嵌套一个完整 Markdown 编辑器；不能当作关联笔记正文 |
| 删除主题 | 默认删除其分支并提示数量与关系影响；另提供“删除本主题、子主题提升”；中心主题不可直接删除 |
| 折叠分支 | 不删除后代；重新展开恢复选择和布局；关系端点隐藏时折叠/聚合显示并说明数量 |
| 关联笔记/素材 | 保持节点自己的名称与备注，提供打开来源；不自动双向同步 |
| 多选粘贴 | 重映射主题、关系、边界成员 ID；一次粘贴一个 undo，不能意外连接到原导图 |
| 切换导图 | 保留各自会话、选区、视口和 undo；未解决的保存/恢复问题明确展示 |

只读大纲必须支持同样的选择、改名、增删、重排和折叠命令。箭头键导航主题，菜单显示快捷键。节点编辑器、全局快捷键和 React Flow 内置删除不能重复响应同一次输入。

### 初期功能与后续扩展

第一版闭环：空白导图、新建/改名/回收站、主题增删与换父排序、自由主题、折叠、双向/右向布局、基础节点样式、备注、跨分支关系、撤销重做、保存恢复、大纲、原生格式导入导出。

第二版：图片和附件、边界、概要、更多布局与模板、PNG/SVG 导出、来源关联、已保存版本历史 UI。效果图展示目标工作台，其中概要、边界等按钮只有实现后才进入产品。

第三版：第三方导图格式适配、Markdown 导入/导出和关联比较、AI 建议。外部格式不能只按扩展名假称兼容；XMind/OPML 等各自需要适配、损失预览和实际样本验收。

## 3. 前后端结构

```mermaid
flowchart TB
  UI[导图画布 / 大纲 / 工具栏 / 属性栏] --> CMD[同一类型化命令层]
  CMD --> SESSION[MindmapSession 本地文档与动作历史]
  SESSION --> RF[React Flow 有界视图投影]
  SESSION --> WORKER[可取消布局 Worker]
  WORKER --> PREVIEW[版本化布局预览]
  PREVIEW --> CMD
  SESSION --> SAVE[固定意图保存协调器]
  SAVE --> REPO[MindmapRepository]
  REPO --> IPC[Tauri 命令与 Rust 领域校验]
  IPC --> SQL[SQLite 原生事务 / revision / 收据 / 版本]
  SAVE --> JOURNAL[独立导图草稿检查点]
  UI --> NAV[可选来源导航]
  NAV --> EXISTING[已有笔记 / 素材 / 知识模型]
```

推荐新增模块职责（拟定路径，不表示已创建）：

```text
src/mindmap/domain/              文档 schema、树约束、命令与变更集
src/mindmap/session/             多文档会话、动作历史、保存/恢复适配
src/mindmap/components/          Workbench、TopicNode、Outline、Inspector
src/mindmap/layout/              节点尺寸、分支布局、Worker 客户端
src/mindmap/io/                  版本化导入导出、资源 manifest
src/repositories/mindmapRepository.ts
src-tauri/src/mindmap.rs         事务入口、校验、收据和 revision
src-tauri/src/mindmap_drafts.rs  独立文档草稿恢复
```

复用已有 React Flow、Zustand、主题 token、布局任务取消模式、模态焦点、Repository 与关闭保护基础设施。现有 layout.worker.ts 主要是单向固定间距布局，不能宣称已有双向、按节点尺寸防重叠和局部布局能力。保存/草稿代码绑定 Note 类型，优先新增遵守相同协议的导图适配器；证明共性后再抽泛型，避免一开始重写成熟正文保存链路。

## 4. 领域模型与数据库

采用“规范化文档图 + 派生显示坐标”。前端 Session 是未保存编辑态，SQLite 是已提交权威；ReactFlow Node/Edge 只是显示投影，不能持久化组件回调、库内部状态或 DOM 尺寸测量结果。

| 拟新增表 | 主要字段与职责 |
|---|---|
| mindmap_documents | id、project_id、title、root_topic_id、schema_version、revision、layout_type、theme_json、created_at、updated_at、deleted_at |
| mindmap_topics | map_id、id、parent_id、role、order_key、text、note_text、style_json、side、layout_state、manual_x/y、width_override、collapsed |
| mindmap_relationships | map_id、id、source_topic_id、target_topic_id、label、direction、style_json、控制点（手工时） |
| mindmap_annotations（第二版） | map_id、id、kind=boundary/summary、label、style_json；只允许当前图中的合法成员 |
| mindmap_annotation_members（第二版） | map_id、annotation_id、topic_id；保持成员去重和作用范围 |
| mindmap_links（第二版） | map_id、id、topic_id、source_type、source_id、source_revision、locator_json、display_label |
| mindmap_resources（第二版） | map_id、resource_id、topic_id、immutable_storage_key、mime、size、sha256；资源读取验证所有权 |
| mindmap_operations | operation_id、map_id、request_hash、expected_revision、committed_revision、receipt_json、created_at |
| mindmap_versions | map_id、revision、snapshot_hash、snapshot_json（或有界快照+增量）、reason、created_at |
| mindmap_view_states | map_id、window_id、viewport、selection、panel_state、view_revision；与内容 revision 分离 |

节点 ID 使用 UUID，不按名称生成；建议以 (map_id,id) 建唯一约束，父节点和关系端点用复合外键限制同图。root_topic_id 的循环引用使用可延迟外键或等价的事务内校验，保证新建文档和根主题一起提交。链接到不同类型来源使用服务端逐类型验证，不声称 polymorphic ID 自带外键完整性。

主文档 revision 为聚合级并发边界，首期不增加每节点乐观锁制造多套提交语义。created/updated 时间由原生端生成；删除文档采用软删除，节点结构删除由版本历史和本地撤销恢复，不留下被视图误当活跃节点的半删除分支。

### 必须由原生端验证的规则

- 一个活跃文档恰有一个 main-root，main-root 无父；topic 必须有父；floating-root 无父但可以有子树。
- 每个节点除 main-root/floating-root 外恰有一个父节点；树父链无环，禁止自身为父，禁止把祖先移入后代。
- 树边由 parent_id 派生，不重复存为 relationship。跨分支关系允许成环，不参与树排序、后代删除计算和树布局。
- 父子、关系、资源、注释成员均在同一 map；来源必须符合项目权限，不隐式跨项目引用或混入未归属数据。
- 同一父节点的 order_key 唯一。换父、批量排序或秩重平衡在同一事务完成；不用浮点数反复二分排序。
- 使用排序键或有间隔整数，插入无间隔时局部重排；main-root 与浮动根的排序分别处理，并对 NULL parent 的 SQLite 唯一性单独建立索引/校验。
- 主根不能通过 Delete 主题命令删除；删除全图是单独动作。删除子树同时处理相关关系、链接及注释成员，不删被链接的笔记/实体。
- 样式为版本化白名单 JSON，不保存任意 CSS/HTML/脚本；数值有限、坐标范围与文字长度有界。

初始工程上限建议（待测量确认，不是现有能力）：每图 5,000 主题、10,000 关系、树深 128、单主题标题 4,096 字符、备注 64 KiB、无资源结构载荷 8 MiB。序列化、解析、遍历使用有界/迭代方法；超限显示明确错误并保留草稿，不静默截断。资源另按独立字节限制计算，不能把图片 base64 塞入结构 JSON。

当前迁移最大编号为 0015；实施时重新检查后从下一个未占用编号追加并在 lib.rs 注册，禁止修改既有迁移，也不要在本设计阶段预占实际编号。

## 5. 命令与撤销

所有入口调用同一类型化命令：CreateTopic、RenameTopic、SetTopicNote、ReparentTopic、ReorderTopics、MoveTopics、SetTopicStyle、SetLayoutType、SetCollapsed、Add/Update/DeleteRelationship、DeleteSubtree、PromoteChildren、Attach/DetachSource。概要、边界和资源命令在第二版补齐。

前端纯 reducer 校验并生成 before/after 或正逆 patch；每条命令携带 mapId、sessionId、baseLocalVersion、commandId。菜单的 canExecute、画布投放预览和大纲复用领域判断。原生端保存时再次验证整个提交结果，不能信任前端生成的 inverse、资源路径或权限声明。

一次拖动、一次粘贴、一次批量样式调整各占一个 undo 分组。连续文字输入按编辑提交分组，IME 候选确认后才结束编辑；不能全局吞掉输入框 Enter/Tab。尚未提交的节点文字也参与草稿与关闭保护，不能只保护 blur 后的 reducer 状态。

独立导图的主题、备注、样式、手工布局、关系和折叠操作属于该导图自己的动作历史，不调用正文 undo，也不借用项目实体 history。纯平移、缩放、鼠标悬停和选择不进入内容 undo。多文档维护各自 session，缓存淘汰只能移除已经安全保存且不处于恢复/未知状态的会话。

首期跨重启保证已保存版本恢复，不承诺跨重启逐手势撤销。内存 undo 与数据库版本历史不同：600ms 合并提交可能包含多次手势。恢复旧版本产生新 revision，不倒退 revision，不复活已删除外部来源。

## 6. 保存、冲突、恢复与关闭

建议 Tauri 接口（设计名）：

```text
list_mindmaps(projectId, query, cursor)
load_mindmap(mapId)
save_mindmap(mapId, operationId, expectedRevision,
             sessionId, localVersion, schemaVersion, snapshot)
get_mindmap_receipt(operationId)
trash_mindmap / restore_mindmap / duplicate_mindmap
write_mindmap_checkpoint / list_mindmap_checkpoints
list_mindmap_versions / restore_mindmap_version
read_mindmap_resource / export_mindmap / import_mindmap
```

新建也使用不可变请求和 operationId，不能响应丢失后重复创建。导入、恢复副本和版本恢复同样需要固定意图与幂等收据。查询与写入都重新校验当前项目归属和文档状态。

### 正常提交

1. Session 累积命令，600ms 防抖；单在途保存，后续编辑保留为更新的本地状态。
2. 捕获不可变 snapshot 与固定 operationId/requestHash/expectedRevision/localVersion；进入原生提交前将完整意图与当前草稿落检查点。
3. Rust 在同一事务中先查 operationId 收据：相同请求直接返回原收据；不同请求拒绝重用。不能只比较当前 revision 判断原提交是否成功。
4. 验证文档 revision、完整结构、来源、资源、大小和样式；diff 由原生端基于已提交状态计算，不信任 UI patch。
5. 原子更新文档、变更主题/关系/索引、版本记录和收据，revision +1；不能跨 IPC 拼 BEGIN/COMMIT。
6. 返回原始收据和 committedLocalVersion。只确认对应版本，若仍有后续编辑继续显示未保存；不以旧 snapshot 覆盖新主题文字或坐标。

结构使用有界快照作为首期协议便于恢复和完整性验证，原生按差异更新规范化表，避免每次删全图重插。若 5,000 节点实测传输成为瓶颈，再引入带基线哈希的增量协议；不能先牺牲固定意图语义换取小包。

### 异常和恢复

- 响应丢失：状态进入 unknown，按原 operationId 查收据；未知时保留完整意图，重试同一请求，不重新生成 ID。
- revision 冲突：保留本地草稿和原基线，不采纳其他写入者 revision 后强写。首期提供另存冲突副本、查看差异或保留待处理，不做自动树合并。
- 750ms 合并导图检查点，记录当前草稿与待提交意图；generation 防止旧写入清除新草稿。目录、schema 和记录类型独立，不能把导图强塞进 Note 草稿。
- 启动恢复：先核对原收据；完整确认前 recoveryHold 阻止自动保存。原图被修改/删除时安全恢复为副本，保留来源引用失效状态。
- 关闭：收集正文、所有脏导图、草稿、资源、布局及其他已有维护任务；尝试所有 flush，聚合失败后阻止关闭。不能一张图失败就跳过其他文档，也不能取消 UI 后后台卸载丢掉恢复信息。
- 检查点与版本历史均有大小/数量限制，未确认草稿不得自动淘汰。沿用现有恢复预算原则，但实现时明确多文档合计预算，防止每个模块各自把总上限占满。

只承诺已完成检查点的耐久性，不承诺每字符都可在断电后恢复。

## 7. 布局与性能

前端 React Flow 继续负责画布交互和渲染，不承担权威领域模型。主题尺寸由文字测量、换行和用户宽度覆盖得到；布局 Worker 只接收节点尺寸、父子树、方向、间距、锁定约束，不接收原生路径、密钥或完整资料正文。

首期布局：双向思维导图、右向逻辑树、自由布局。后续再增加左向、组织结构等。自动位置是可重算派生结果；手工坐标、布局选择、左右分支归属与锁定属于文档状态并可撤销。纯窗口视口状态单独保存，不增加内容 revision 或制造“内容未保存”。

Worker 结果带 mapId/sessionId/localVersion/layoutRequestId/measurementVersion；版本不匹配直接丢弃。拖动每帧只改手势投影，松手一次提交；普通文字改动只重排受影响分支，主动整图重排须预览且保护锁定位置。切文档取消旧布局，单在途加最新排队，不无界创建 Worker。

5,000 主题不等于同时渲染 5,000 个 React 组件：折叠、可见范围裁剪、低倍率简化、文字测量缓存、缩略图低频更新共同控制 DOM。大纲使用虚拟化。保留全图语义与导出完整性，不把视口子集当完整文档。

性能目标须实测建立：建议先验证 500/2,000/5,000 节点不同展开度下的首开、重命名、拖动、布局、保存和内存；交互 p95 可先以 50ms 为目标，布局 100ms 后展示真实计算状态并可取消，不宣称“无限节点零延迟”。必须同时重跑现有正文门槛，不能优化导图却拖慢输入。

## 8. 来源、文件格式与备份

来源关联是弱引用：节点保留自己的文本和备注；引用保存来源标识、版本、可选 locator。来源改名可刷新显示标签，来源删除标记失效，不删除主题。点击可精确打开来源，普通节点编辑不触发外部写入。

用户可执行“从 Markdown 创建导图副本”，这是一次带转换预览的导入；后续各自独立。也可“导出为 Markdown”，关系线、颜色、自由主题等损失需列出。可选未来联动另建绑定与版本比较机制，不默认后台双向同步。

原生交换格式建议 `.mosaicmap`，首期为明确标识 `format: mosaicmind-mindmap`、formatVersion、document、topics、relationships、annotations、resources manifest 的 JSON。节点引用为包内 ID；导入时全部重映射，未知版本拒绝并保留原文件。外部 sourceId 不能直接信任，必须按来源/项目验证。

首期无资源 `.mosaicmap` 可完整往返。第二版有资源时采用同盘 staging 的独立目录包，结构 JSON 引用经 SHA 校验的相对资源；如以后支持 ZIP，必须增加解压路径穿越、条目数、总大小和压缩炸弹限制。导入不执行 HTML/SVG/脚本，不自动抓远程 URL；SVG 导出使用受控纯图形生成，不表示允许 SVG 导入或任意资源读取。

资源借鉴现有权限链和限额，但现有 document_resources 所有权绑定 Note，需新增导图 owner 适配和原生校验，不能复用笔记 ID 绕权限。不可变资源先写入本次拥有的 staging，保存时验权与 SHA，失败可重试并安全清理本次路径。

备份是必需能力：当前 v2 明确不包含图谱/画布等数据，不得因新增导图就宣称已有备份覆盖。新工作台上线需至少提供完整独立导图包恢复，并在 UI 说明 v2 工作区备份范围。后续新增版本化备份格式（如 v3）与恢复映射，将导图、资源和必要元信息原子导入副本，同时兼容旧 v1/v2；不改变旧包语义或自动覆盖原图。

## 9. 实施顺序和验收

| 阶段 | 工作内容 | 可验收结果 |
|---|---|---|
| A | 领域 schema、迁移、Repository、原生事务、固定意图、恢复与回收站 | 无笔记项目可新建导图；重启仍完整；冲突/响应丢失不重复写；回收站可恢复 |
| B | 独立工作台、主题命令、自由主题、双向布局、大纲、样式、关系、undo | 可以自由完成构思；两张图历史独立；切换笔记不丢选区和历史；不创建共享实体 |
| C | 导入导出、便携包、历史 UI、来源、图片、概要与边界 | 文件完整往返；可审阅损失；来源失效安全；资源权限不串图；备份范围真实 |
| D | 大图性能、键盘、真实 IME、DPI/读屏、长稳和强杀 | 正文基线不退化；图状态可恢复；全部人工待验保持清晰记录 |

关键领域/原生测试：自环、祖先换父、深度超限、跨图端点、兄弟重复排序、重复 ID、NULL 父唯一性、根缺失、浮动子树删除、关系环允许、同操作重复请求及异载荷重用、丢响应查收据、revision 冲突、导入 ID 重映射、资源越权、回收站与来源失效、格式未知版本拒绝。

关键会话/组件测试：一次手势一次 undo、输入框 Enter 不创建主题、Esc 不 blur 保存、composition 守卫、拖动取消、旧布局晚到、旧保存回执晚到、未提交文字草稿、切图保存失败、关闭时一处失败其余仍 flush、恢复 hold 不抢写。

工程检查、Rust 检查、布局 Worker 生产构建和适当集成测试必须执行。输入、Worker、缓存、保存、关闭变化要重跑相关性能/长稳/强杀；真实 IME、系统剪贴板、拖放、DPI、读屏及安装不能由模拟代替。所有测试用独立 appId/合成数据，证据写 docs/audit。

本轮只交付效果图和设计，未运行产品实现测试，未改变 STATUS 发布阻断，未提交、安装或发布。
