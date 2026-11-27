import { formulaCopyLimit, type MarkdownFormulaSource } from './markdownFormulaSource';
import { formulaMathml } from './markdownFormulaOutput';
import { portableFormulaSvg } from './portableFormulaSvg';
import { renderFormulaVectors, NeedsFormulaFont } from './renderFormulaVectors';

import { FormulaSvgError } from './formulaSvgClipboard';

export async function formulaSvg(formula: MarkdownFormulaSource): Promise<string> {
  if (formula.latex.length > formulaCopyLimit) throw new FormulaSvgError('公式太长');
  const math = new DOMParser().parseFromString(formulaMathml(formula, true), 'application/xml').documentElement;
  if (math.localName !== 'math') throw new FormulaSvgError('公式无效');
  // The original LaTeX is available via the separate copy action, not in the portable file.
  math.querySelectorAll('annotation').forEach(node => node.remove());
  if (math.querySelector('merror') || math.querySelectorAll('*').length > 2_048) {
    throw new FormulaSvgError('公式无效或过于复杂');
  }
  const text = math.textContent ?? '';
  const unsupported = /[\p{Variation_Selector}\p{Cf}]/u.exec(text)?.[0];
  if (unsupported) throw new FormulaSvgError(`不支持字形控制字符 U+${unsupported.codePointAt(0)?.toString(16).toUpperCase()}`);
  const input = new XMLSerializer().serializeToString(math);
  try {
    return portableFormulaSvg(renderFormulaVectors(input, formula.displayMode));
  } catch (error) {
    if (!(error instanceof NeedsFormulaFont)) throw error;
    const { loadFormulaOutlines } = await import('./formulaOutlineFont');
    return portableFormulaSvg(renderFormulaVectors(input, formula.displayMode, await loadFormulaOutlines(text)));
  }
}
