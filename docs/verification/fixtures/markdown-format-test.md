# MosaicMind Markdown 格式转换验收文档

> 验收目标：检查中文、常见 Markdown 结构、表格、代码和特殊字符在导出时是否保留或安全降级。

## 1. 中文与文本

这是中文段落，包含 **粗体**、*斜体*、~~删除线~~、`行内代码`、链接 [MosaicMind](https://example.com/docs?a=1&b=2) 和符号：A & B、`<tag>`、`{花括号}`、é、🧩。

第二段用于检查段落分隔、空行和换行后的阅读效果。

## 2. 列表与引用

- 无序列表项目一
- 无序列表项目二，含 **强调**
  - 嵌套项目（部分格式可能扁平化）

1. 有序列表第一项
2. 有序列表第二项

> 引用内容第一行。
>
> 引用内容第二行。

---

## 3. GFM 表格与任务项

| 字段 | 示例值 | 说明 |
|:-----|:------:|-----:|
| 名称 | 转换验收 | 中文单元格 |
| 状态 | **通过** | 含格式 |
| URL | `https://example.com/?x=1&y=2` | 特殊字符 |

- [x] 已完成项目
- [ ] 待检查项目

## 4. 代码块

```ts
type ExportResult = {
  format: 'docx' | 'pdf' | 'epub';
  passed: boolean;
};

console.log('中文转换验收', { passed: true });
```

## 5. 图片与安全输入

![远程图片占位检查](https://example.com/image.png)

下方原始 HTML 不应作为可执行脚本写入导出结果：

<script>alert('unsafe')</script>

<!-- 结束：检查末尾内容没有丢失。 -->

## 6. 数学、图表、提示块与脚注

行内数学 $E = mc^2$ 与分块数学：

$$
a^2 + b^2 = c^2
$$

~~~mermaid
flowchart LR
  A[编辑] --> B[保存]
  B --> C[校验]
~~~

> [!NOTE]
> 说明提示块。

> [!TIP]
> 技巧提示块。

> [!IMPORTANT]
> 重要提示块。

> [!WARNING]
> 警告提示块。

> [!CAUTION]
> 注意提示块。

带脚注的正文[^export-note]。

[^export-note]: PDF、HTML 与 EPUB 应展示此脚注。
