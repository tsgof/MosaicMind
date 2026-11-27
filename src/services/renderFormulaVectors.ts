import { liteAdaptor, type LiteBase } from 'mathjax-full/js/adaptors/liteAdaptor.js';
import type { LiteElement } from 'mathjax-full/js/adaptors/lite/Element.js';
import { RegisterHTMLHandler } from 'mathjax-full/js/handlers/html.js';
import { MathML } from 'mathjax-full/js/input/mathml.js';
import { mathjax } from 'mathjax-full/js/mathjax.js';
import { SVG } from 'mathjax-full/js/output/svg.js';

export type FormulaGlyph = { path: string; w: number; h: number; d: number };
export type FormulaOutlines = (character: string, variant: string) => FormulaGlyph;
export class NeedsFormulaFont extends Error {}

type SvgNode = LiteElement;
const adaptor = liteAdaptor();
RegisterHTMLHandler(adaptor);

class PortableSvgJax extends SVG<SvgNode, ReturnType<LiteBase['text']>, ReturnType<LiteBase['createDocument']>> {
  private readonly sizes = new WeakMap<SvgNode, FormulaGlyph>();
  constructor(private readonly outline?: FormulaOutlines) {
    super({ fontCache: 'none', internalSpeechTitles: false });
  }

  override unknownText(text: string, variant: string): SvgNode {
    if (!this.outline) throw new NeedsFormulaFont();
    const glyph = this.outline(text, variant);
    // MathJax's inner coordinates are y-up; OpenType.getPath uses y-down.
    const node = this.svg('path', { d: glyph.path, transform: 'scale(1,-1)' });
    this.sizes.set(node, glyph);
    return node;
  }

  override measureTextNode(node: SvgNode): FormulaGlyph {
    const size = this.sizes.get(node);
    if (!size) throw new Error('Unmeasured formula fallback');
    return size;
  }
}

export function renderFormulaVectors(mathml: string, display: boolean, outline?: FormulaOutlines): string {
  const document = mathjax.document('', {
    InputJax: new MathML(), OutputJax: new PortableSvgJax(outline),
    compileError(_document: unknown, _math: unknown, error: Error) { throw error; },
    typesetError(_document: unknown, _math: unknown, error: Error) { throw error; },
  });
  const result = document.convert(mathml, { display, em: 16, ex: 8 });
  const svg = adaptor.tags(result, 'svg')[0];
  if (!svg) throw new Error('No SVG generated');
  return adaptor.serializeXML(svg);
}
