# Markdown 文首 YAML 字段编辑

在可写 Markdown 文档的**分栏预览**中，打开文首「文档元数据 · YAML」下的「编辑 YAML 字段」。选择字段，修改「字段值」，再点「应用字段」。打开、输入和取消不修改正文；一次应用只写一个值，可一次撤销。阅读预览只展示，不提供写入口。

支持已闭合的 YAML 1.2 顶层块映射中现有的单行文本、布尔值和有限数字。保留注释、键名、字段顺序、分隔符、原有换行和其他内容；原值带引号时保留引号样式，纯文本的新值若会被 YAML 识别为其他类型，则只对本值补引号。列表、嵌套对象、多行值、别名或带锚点的值不提供编辑。重复键、合并键、语法错误和其他歧义会拒绝面板写入。TOML 仍只展示，可回源码修改。

本功能不新增或删除字段，不改变工作区的笔记名称、标签或分类，也不重排或序列化整个 YAML。前置块上限为 16,384 个 UTF-16 单元，单次输入限 512 个 UTF-16 单元。内容变化后，旧表单不得写回；「重新读取」会获取当前字段，旧值不会被静默重试。

## 实现边界

- Cherry 的 `getFrontMatter`/`setFrontMatter` 是 API，不是字段面板。本功能沿用宿主的分栏元数据卡与正文事务，不复制上游写回，不启用任意 HTML 或 YAML 自定义类型。采用固定 `yaml` 2.9.1（ISC）的 YAML 1.2 AST 和原文范围，不转换对象、不解引用别名、不 stringify 整块。确保补丁只覆盖所选值，并复解析验证新值仍是原字段和类型。
- 分栏绑定当前会话、草稿版本和整段原文，组合输入、关闭、只读和恢复场景沿用宿主保护。原生文件及数据库层未新增权限或迁移。已有认证客户端可用固定范围 `notes_patch`，独立字段查询/写工具未开放，冻结 v1 不变。

## 复现

```powershell
$env:MOSAICMIND_CHROMIUM = 'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'
node scripts/check-markdown-metadata-fields.mjs
npm test
npm run lint
npm run typecheck
npm run build
npm run test:markdown-format-render
python scripts/mcp-capabilities.py --check
```

- 全量 Vitest **1,538 项通过**。YAML 专项覆盖精确范围、BOM／CRLF、引号和注释、转义、类型校验、不可编辑复杂值以及重复键。
- 隔离 Edge 生产夹具 **6 场景通过，控制台错误 0**。覆盖标准和兼容输入、Enter 应用、一次撤销、旧表单拒写、重读后应用、阅读只读、窄窗与重复键。证据 `docs/audit/markdown-metadata-fields-1795414649024/`。
- 未为此增量单独复验原生 Tauri/WebView2、实体输入法或读屏。
