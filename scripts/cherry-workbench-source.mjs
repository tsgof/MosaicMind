export const cherryWorkbenchSource = `格式目标

# 格式与双栏验收

!!red 红色!! !24 大字! x^2^ H^^2^^O ==高亮== /下划线/

| 左对齐 | 居中 | 右对齐 |
| :--- | :---: | ---: |
| **加粗** | 内容 | 42 |

:::center

**居中段落**

:::

:::warning

提示面板内的 **文字**。

:::

- [x] 已完成
- [ ] 待处理

公式 $E = mc^2$

${'`'.repeat(3)}mermaid
flowchart LR
  A[开始] --> B[结束]
${'`'.repeat(3)}

末尾原文  

未知扩展 :unknown[原文]

:::unknown
保留未识别的 **原文**
:::
`;

export const searchFixture = '# 查找基准\n\ncat Cat scatter cat_cat cat.\n中文 中文词 前中文 cat中文 中文cat\naaa aaa\ncat-42 cat-7\n';

export const tableSizeFixture = '# 表格尺寸\n\n保留选中文字\n\n尾部内容  \n';

export const cherryWorkbenchHtml = '<!doctype html><html data-theme="dark"><meta charset="utf-8"><link rel="icon" href="data:,"><title>Isolated Cherry editor acceptance</title><div id="root"></div><script type="module" src="./editor.tsx"></script><style>html,body{margin:0;width:100%;height:100%;overflow:hidden}#root{display:flex;width:100%;height:100dvh}.synthetic-resource-control>button{display:none}</style></html>';

export const tableCellFixtureTable = '| 字段 | 值 |\n| :--- | ---: |\n| 普通 | 目标 |\n| **加粗** | 上<br>下 |\n| [链接](#目标) | 甲\\|乙 |';
export const tableCellFixture = `# 单元格基准\n\n${tableCellFixtureTable}\n\n${tableCellFixtureTable}\n\n${'后续段落。\n\n'.repeat(48)}`;
