# Markdown 拼音注音

2026-11-26。直接写 `今天是 :pinyin[重阳]{reading="chóng yáng"} 节。`，也可在可写 Markdown 写作栏点击标题右侧的「拼」图标。选中一个汉字或一个词时，表单固定选区并聚焦读音；无选区时填写汉字与读音，确认后插入。该入口只做插入；修改和删除既有注音可编辑源码。按 Esc 或取消不写入。选择正确读音由用户负责，无拼音字典、联网、自动转写、通用字上短注或每字对齐承诺。

## 来源与兼容规则

- [Cherry 0.11.13 原版基线](../research/CHERRY_RUBY_BASELINE.md)，提交 `3a5868d51ce28634cafbf4259e4ff6e3eb36fb57`。复用原 `ch-icon.ttf` U+EA59 字形轮廓，转成 SVG，不引入字体/运行时；Apache-2.0 原版权与适配见 [第三方声明](../../public/EDITOR-THIRD-PARTY-NOTICES.txt)。用户批准独立表达格式，不复制旧语法、同文回显和工具栏切换删除。读音表单沿项目现有写作浮层，不新增文档开关。
- 复用 `remark-directive@4.0.0`（MIT）。仅行内 `:pinyin[汉字]{reading="pīn yīn"}` 且字段校验通过时生成 `<ruby>`/`<rt>` 文本节点，不允许原始 HTML 或额外属性进入渲染。旧 `{name|fallback}`、代码中的字面语法及非法指令不产生注音。正文限汉字（可用单个空格分组，最多 64 UTF-16 单元）；拼音限拉丁拼音字母和声调，可用空格、连字符或撇号分隔，最多 256 UTF-16 单元。不是读音字典或音节正确性验证；表单提交将读音去外侧空白、按 NFC 规范化，预览不改原文字节。
- 原始 Markdown 和 Markdown 源码导出携带指令；预览、HTML、富文本剪贴板及 PDF 的打印 HTML 使用原生 ruby。DOCX 显式降级为 `重阳（chóng yáng）`；不宣称 Word 本身或不支持扩展的编辑器能保持字上排版。没有把 PDF 的 HTML 输入验收作为 PDF 页面视觉验收。
- 新增动作只写固定活动会话、版本、原文和单选区的局部补丁，一次撤销；无静默保存、重排全文或绕过真实 IME。原始 UTF-16 范围与渲染语法由共享 planner 校验；不改码点边界、旧链接、已有指令、HTML 或代码。读模式显示注音但不开放写入。
- `markdown_pinyin_insert_v1` 是独立工具，需 `draft_read + edit`；UI 和工具共用 planner。原 `notes_patch` 操作 ID、回执、取消与重试，冻结 v1 命令和枚举不变。外部工具不读本地表单和剪贴板；现有 `notes_read` 仍输出原始 Markdown。见 [动作矩阵](../mcp/capabilities.csv)。

## 复验

```powershell
npm test -- src/application/markdownPinyin.test.ts src/application/markdownPinyinTool.test.ts
node scripts/check-markdown-pinyin.mjs
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/run-markdown-chart-desktop.ps1 -Scenario pinyin -CdpPort 19974
```

- 浏览器专项 10 项、写作栏回归 70 项通过，控制台错误 0。证据：`docs/audit/markdown-pinyin-1795672554741/`、`docs/audit/cherry-workbench-1795672687563/`。
- 独立 Windows WebView2 Release 6 项、重启 4 项通过，验证兼容输入、撤销、SQLite 持久化和正常关闭。证据：`docs/audit/cherry-pinyin-desktop-20261126135457/`。
- 协议与导出定向检查见 `docs/audit/markdown-pinyin-implementation/protocol-final.log`；非 PDF 格式渲染回归见 `docs/audit/markdown-format-render-1795672629858/`。
- 真人中文 IME、系统读屏、实际 PDF 版式及真实模型跨进程调用未验。
