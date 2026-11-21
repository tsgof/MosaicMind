export const mobileSections = Array.from({ length: 9 }, (_, index) => {
  const name = `第 ${index + 1} 节：${index === 4 ? '锚点检查' : '排版检查'}`;
  const paragraph = '这段合成文字用于对照手机画布的换行、文档滚动和返回宽屏时的锚点。';
  return `## ${name}\n\n${paragraph.repeat(5)}\n\n${paragraph.repeat(3)}`;
});
const wideTable = ['第一列文字', '第二列文字', '第三列文字', '第四列文字', '第五列文字', '第六列文字', '第七列文字'].map((word, index) => `${word}${index + 1}`);
export const mobilePreviewFixture = ['# 手机宽度 · 合成文档',
  '比较宽屏和 375px 画布：下面包含宽表、跨行段落和可定位的章节。',
  `| ${wideTable.join(' | ')} |\n| ${wideTable.map(() => '---').join(' | ')} |\n| ${wideTable.map(word => `\`nowrap-${word}\``).join(' | ')} |`,
  ...mobileSections,
].join('\n\n') + '\n';
