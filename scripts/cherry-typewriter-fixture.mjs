export const typewriterFixture = Array.from({ length: 21 }, (_, n) => [
  `## Section ${String(n + 1).padStart(2, '0')}`,
  '',
  `Marker ${n + 1}: ${n === 9 ? 'A soft wrapped paragraph. '.repeat(12) : 'Short synthetic content.'}`,
  '',
].join('\n')).join('\n') + '\nFinal synthetic row.';
