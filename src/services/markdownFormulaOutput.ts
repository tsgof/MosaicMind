import katex from 'katex';
import type { MarkdownFormulaSource } from './markdownFormulaSource';

type RasterFormulaFormat = 'png' | 'jpg';
export type FormulaImageFormat = RasterFormulaFormat | 'svg';
const renderOptions = { throwOnError: true, trust: false, strict: 'warn', maxExpand: 1000, maxSize: 20 } as const;

export function formulaMathml(formula: MarkdownFormulaSource, rejectUntrusted = false): string {
  let denied = false;
  const trust = rejectUntrusted ? () => { denied = true; return false; } : false;
  const markup = katex.renderToString(formula.latex, { ...renderOptions, trust, displayMode: formula.displayMode, output: 'mathml' });
  if (denied) throw new Error('Untrusted formula command');
  const math = /<math\b[^>]*>[\s\S]*<\/math>/u.exec(markup)?.[0];
  if (!math) throw new Error('No MathML generated');
  return math;
}

export type FormulaClipboardFormat = 'latex' | 'mathml' | 'html' | '\\' | '$' | '$$';

export async function writeFormulaClipboard(formula: MarkdownFormulaSource, format: FormulaClipboardFormat): Promise<void> {
  const { latex } = formula;
  switch (format) {
    case 'html': {
      if (!navigator.clipboard?.write || typeof ClipboardItem === 'undefined' || ClipboardItem.supports?.('text/html') === false)
        throw new Error('Rich clipboard is not available');
      const mathml = formulaMathml(formula);
      await navigator.clipboard.write([new ClipboardItem({
        'text/html': new Blob([mathml], { type: 'text/html' }),
        'text/plain': new Blob([latex], { type: 'text/plain' }),
      })]);
      return;
    }
    case 'mathml': return navigator.clipboard.writeText(formulaMathml(formula));
    case '\\': return navigator.clipboard.writeText(`\\${latex}`);
    case '$': return navigator.clipboard.writeText(`$${latex}$`);
    case '$$': return navigator.clipboard.writeText(`$$\n${latex}\n$$`);
    case 'latex': return navigator.clipboard.writeText(latex);
  }
}

export async function formulaImage(formula: MarkdownFormulaSource, format: RasterFormulaFormat): Promise<Blob> {
  const { default: html2canvas } = await import('html2canvas');
  const host = document.createElement('div');
  host.setAttribute('aria-hidden', 'true');
  host.style.cssText = 'position:fixed;left:-100000px;top:0;width:max-content;padding:8px;white-space:nowrap;color:#000;font:20px/1.5 serif;pointer-events:none';
  const math = document.createElement('div');
  katex.render(formula.latex, math, { ...renderOptions, displayMode: formula.displayMode, output: 'html' });
  const display = math.querySelector<HTMLElement>('.katex-display');
  if (display) display.style.margin = '0';
  host.append(math);
  document.body.append(host);
  try {
    await document.fonts.ready;
    const scale = 2;
    const width = Math.max(host.scrollWidth, host.offsetWidth) * scale;
    const height = Math.max(host.scrollHeight, host.offsetHeight) * scale;
    if (width > 4096 || height > 4096 || width * height > 4_000_000) throw new Error('Formula image exceeds size limit');
    const canvas = await html2canvas(host, {
      scale, width: width / scale, height: height / scale, backgroundColor: format === 'png' ? null : '#fff',
      logging: false, useCORS: false,
      ignoreElements: element => !host.contains(element) && !element.contains(host) &&
        !document.head.contains(element) && !element.matches('style,link[rel=stylesheet]'),
    });
    const mime = format === 'png' ? 'image/png' : 'image/jpeg';
    return await new Promise((resolve, reject) => canvas.toBlob(blob => {
      if (blob?.type === mime) resolve(blob);
      else reject(new Error('Formula image encoding failed'));
    }, mime, 0.95));
  } finally { host.remove(); }
}

export function downloadFormulaImage(image: Blob, format: FormulaImageFormat): void {
  const url = URL.createObjectURL(image);
  const link = document.createElement('a');
  link.href = url;
  link.download = `formula.${format}`;
  link.hidden = true;
  document.body.append(link);
  try { link.click(); }
  finally {
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
  }
}
