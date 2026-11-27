export const inlineLatex = 'x^2+1';
export const blockLatex = '\\frac{1}{2}';
export const formulaFixture = `# 公式对象菜单\n\n行内 $${inlineLatex}$，其后是相同的 $${inlineLatex}$。\n\n$$\n${blockLatex}\n$$\n`;
export const unknownLatex = '\\mosaicUnknown{a & b}';
export const formulaAcceptanceFixture = `${formulaFixture}\n错误回退 $${unknownLatex}$；行内代码 \`$notMath$\`。\n`;

export const portableFormulaFixture = String.raw`# 公式矢量交付

行内 $x^2+1$。

$$
\frac{\text{中文標註龘}}{2}+\text{用于核对完整宽度的简繁體标注}
$$

缺字 $x+\text{𠮷}$。

不可信 $\href{https://example.invalid/reference}{x}$。
`;
