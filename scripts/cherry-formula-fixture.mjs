export const inlineLatex = 'x^2+1';
export const blockLatex = '\\frac{1}{2}';
export const formulaFixture = `# 公式对象菜单\n\n行内 $${inlineLatex}$，其后是相同的 $${inlineLatex}$。\n\n$$\n${blockLatex}\n$$\n`;
export const unknownLatex = '\\mosaicUnknown{a & b}';
export const formulaAcceptanceFixture = `${formulaFixture}\n错误回退 $${unknownLatex}$；行内代码 \`$notMath$\`。\n`;
