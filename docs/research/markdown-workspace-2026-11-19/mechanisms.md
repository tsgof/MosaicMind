# 3 · 借机制，不借按钮清单

2026-11-19 核对第一方材料。下表最后两列是本项目的风险推演和取舍，不是竞品测评。未安装或计时任何竞品；未把插件算成默认功能。未提供客户端 build 的在线手册标注资料版本，不用推测的“最新版”补空。

| 案例／版本、平台、证据 | 解决什么任务 | 怎样触发 | 何时失灵／边界 | 是否借鉴 |
|---|---|---|---|---|
| [Cherry Markdown 0.11.13 配置](https://raw.githubusercontent.com/Tencent/cherry-markdown/cherry-markdown%400.11.13/packages/cherry-markdown/src/Cherry.config.js)，Web 嵌入 SDK，源码默认配置、未运行 | 不离开写作位置改变当前行；另给选中词加样式 | 常驻 toolbar、选择 bubble、行旁 float 分设；float 默认有标题、任务、引用、表格、代码 | 宿主可以关闭这些入口；纯键盘、光标被遮、已有对象≠准备插入，不能从“有 float”推到可用 | A 借就近距离；不引入第二套 Cherry 客户端或整排默认项 |
| [Joplin 3.7 发布说明](https://joplinapp.org/news/20260831-release-3-7/)，桌面／移动 Markdown 编辑器，发行功能、仅文档 | 修改表格结构，而非创建另一张表 | 在已有表格上打开上下文菜单，增删行列 | 没有表格时无从触发；说明不能证明我们的嵌套表或键盘焦点可用 | 借「此表」的对象边界，保留 MosaicMind 的暂存、显式应用和一次撤销 |
| [Obsidian Slash commands 第一方帮助源码](https://raw.githubusercontent.com/obsidianmd/obsidian-help/master/en/Plugins/Slash%20commands.md)，桌面编辑器；2026-11-19 手册快照、未标客户端 build；**可启用的核心插件** | 已知道名称时从键盘找命令 | 启用插件后，在行首或空白后键入 `/` 并筛选执行 | 路径、技术笔记和 IME 里 `/` 本就是正文；用户不知道命令名时，一个空搜索框不提供分类 | 借「筛选 + 明确执行」，不监听正文斜杠，不改 Tab 接受规则 |
| [Notion 写作基础](https://www.notion.com/help/writing-and-editing-basics)／[快捷键](https://www.notion.com/help/keyboard-shortcuts)，Web／桌面基础编辑；2026-11-19 在线手册版，未给桌面二进制版本、非插件 | 把**这一段**变成另一种块，和从空处新增块区分 | 六点块柄打开动作菜单，Turn into 改类型；`/` 选要插入的内容 | 窄边距、无 hover 或多段选区时，单一块柄可能指错；Markdown 并无持久块 ID | A 借行作用域；B 借「目标＋动词」。不把笔记变成块数据库，不借拖拽换序 |
| [iA Writer 8.2](https://apps.apple.com/us/app/ia-writer-get-focused/id775737590)，macOS，开发者商店说明／[版本摘录](../../audit/markdown-workspace-lab/ia-listing.json)，内置、未装机 | 在仍能输入时只关注当前句或段 | 显式进入 Focus Mode，随光标淡化其他内容；材料不足以核实当版菜单层级／按键 | 查上下文、校勘相邻几行时弱化周边有反作用；不等于只读 | 借专注与权限分离，不仿文字变淡（与已有正文配色、玻璃约束冲突） |
| [VS Code 1.69 Command Center](https://code.visualstudio.com/updates/v1_69)，桌面；版本发布说明，**当版需开启 window.commandCenter**、非扩展 | 让菜单用户看得见键盘本来就能叫出的导航／命令 | 开启后点击标题栏中央进入 Quick Open，可选不同搜索/运行入口 | 最近文件、符号、命令混在无约束搜索时，容易选错对象；默认／后续版本不能从此页外推 | 借固定的文字入口和同一命令实现；正文默认只搜可作用于这篇的动作，全局面板仍负责跨文档 |

专注并不等于只读：本项目自己的 `check-ui-workbench` 和工作台专项已经区分「收起两侧」与「阅读预览」。C 单独试验任务视图，不把专注强绑成第五模式。以上只借交互思想，没有复制竞品源码、图标、截图或增加依赖。原型复用已有固定 Cherry/CM、React、预览和表格面板（项目既有许可与 NOTICE），没必要再引入命令面板库。[调研原始核对](../../audit/markdown-workspace-lab/official.json)／[补充出处](../../audit/markdown-workspace-lab/official-extra.json)。

