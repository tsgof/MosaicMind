export const longCode = Array.from({ length: 24 }, (_, i) =>
  i === 22 ? 'const foldingNeedle = "在折叠区域";' : `const item${i + 1} = ${i + 1};`,
).join('\n');
const fence = '```';
const block = code => `${fence}js\n${code}\n${fence}`;
export const codeFoldFixture = [
  '# 代码块折叠', block(longCode), '这是后面的正文。',
  block(longCode.split('\n').slice(0, 10).join('\n')),
  block(longCode.split('\n').slice(0, 11).join('\n')),
  block(longCode),
].join('\n\n') + '\n';
