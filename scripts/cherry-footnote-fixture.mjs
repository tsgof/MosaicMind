export const footnoteFixture = [
  '# 脚注预览',
  '首处[^Alpha]，同一脚注再次出现[^Alpha]，另外一条[^Beta]，缺失[^missing]。',
  '右侧引用：' + '用于定位。'.repeat(13) + '[^Beta]',
  ...Array.from({length: 28}, (_, i) => `用于验证滚动的第 ${i + 1} 段。`),
  '[^Alpha]: 富文本 **加粗**、`代码` 和 [外链](https://example.test/footnote)。\n    第二行脚注。',
  '[^Beta]: 另一条 *独立* 脚注。',
].join('\n\n') + '\n';
