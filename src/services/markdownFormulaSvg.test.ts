// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { formulaSvg } from './markdownFormulaSvg';
import { portableFormulaSvg } from './portableFormulaSvg';
import { NeedsFormulaFont, renderFormulaVectors } from './renderFormulaVectors';

const formula = (latex: string, displayMode = false) => ({ latex, displayMode, from: 0, to: latex.length + 2 });
const parse = (xml: string) => new DOMParser().parseFromString(xml, 'image/svg+xml');

describe('portable formula vectors', () => {
  it.each([
    ['x^2+1', false], [String.raw`\frac{1}{2}`, true],
    [String.raw`\begin{pmatrix}a&b\\c&d\end{pmatrix}`, true],
    [String.raw`\sqrt{x}+\sum_{i=0}^n i`, true], [String.raw`\color{red}{x}`, false],
  ] as const)('renders %s to independent, deterministic geometry', async (latex, display) => {
    const output = await formulaSvg(formula(latex, display));
    expect(await formulaSvg(formula(latex, display))).toBe(output);
    const svg = parse(output);
    expect(svg.querySelector('path')).not.toBeNull();
    expect(svg.querySelector('text,image,use,style,foreignObject,[href]')).toBeNull();
    expect(svg.querySelector('title')?.textContent).toBe('数学公式');
  });

  it('uses outline metrics when spacing and fitting fallback characters', () => {
    const input = '<math xmlns="http://www.w3.org/1998/Math/MathML"><mtext>中文字</mtext></math>';
    expect(() => renderFormulaVectors(input, false)).toThrow(NeedsFormulaFont);
    const result = parse(portableFormulaSvg(renderFormulaVectors(input, false, () => ({
      path: 'M0 0 L1200 -1100 L1200 100 Z', w: 1.3, h: 1.1, d: 0.1,
    }))));
    expect(result.querySelectorAll('path')).toHaveLength(3);
    const [x, y, width, height] = result.documentElement.getAttribute('viewBox')!.split(' ').map(Number);
    expect(x).toBeLessThan(0);
    expect(y).toBeLessThan(-1100);
    expect(width).toBeGreaterThan(3900);
    expect(height).toBeGreaterThan(1200);
  });

  it.each([String.raw`\href{https://example.invalid}{x}`, String.raw`\includegraphics{https://example.invalid/x.png}`, String.raw`\unknown{a}`, 'x'.repeat(16_385)])(
    'rejects unsupported or unsafe input without returning an artifact (%#. case)', async latex => {
      await expect(formulaSvg(formula(latex))).rejects.toThrow();
    },
  );

  it.each([
    '<image href="https://example.invalid/x.png"/>', '<path d="M0 0" onload="alert(1)"/>',
    '<path d="M0 0" fill="url(https://example.invalid/x.svg)"/>', '<text>文字</text>', '<foreignObject/>',
  ])('rejects non-portable output: %s', markup => {
    expect(() => portableFormulaSvg(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10">${markup}</svg>`)).toThrow();
  });
});
