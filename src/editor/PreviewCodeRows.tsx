import { useContext, type ReactNode } from 'react';
import type { Element, ElementContent } from 'hast';
import { PreviewCodeWrap } from './previewCodeWrap';

// Lowlight can return a token spanning physical lines (e.g. a block comment).
// Keep its token classes on both sides of each newline without re-tokenizing.
function highlightedRows(children: readonly ElementContent[]): ElementContent[][] {
  const rows: ElementContent[][] = [[]];
  for (const child of children) {
    const pieces = child.type === 'text' ? child.value.split('\n').map(value => [{ ...child, value }]) :
      child.type === 'element' ? highlightedRows(child.children).map(children => [{ ...child, children }]) : [[child]];
    rows.at(-1)!.push(...pieces[0]!);
    rows.push(...pieces.slice(1));
  }
  return rows;
}

export function PreviewCodeRows({ code, fenced, numbered, lines, render, children }: {
  code: Element | undefined; fenced: boolean; numbered: boolean; lines: number;
  render(nodes: ElementContent[]): ReactNode; children: ReactNode;
}) {
  const wrap = useContext(PreviewCodeWrap);
  if (fenced && numbered && wrap && code) {
    const rows = highlightedRows(code.children);
    return <pre className="preview-wrapped-numbered-code"><code className="hljs">
      {rows.map((row, index) => <span key={index} className="preview-wrapped-code-row" data-line={index < lines ? index + 1 : undefined}>
        {render(row)}{index < rows.length - 1 && '\n'}
      </span>)}
    </code></pre>;
  }
  return <pre className={numbered ? 'preview-numbered-code' : undefined}>{numbered && <span className="preview-line-numbers" aria-hidden="true">
    {Array.from({ length: lines }, (_, index) => index + 1).join('\n')}
  </span>}{children}</pre>;
}
