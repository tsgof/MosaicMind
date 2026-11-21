const fence = '```';
export const richCopyFixture = [
  '# 富文本复制',
  '这是 **粗体** 与 *强调*，以及 [链接](https://example.test/reference)。',
  '1. 第一项\n2. 第二项',
  '| 左列 | 右列 |\n| --- | ---: |\n| 内容 | 42 |',
  `${fence}js\nconst kept = 1;\n  const second = 2;\n${fence}`,
  '> 引用保留。',
].join('\n\n') + '\n';
