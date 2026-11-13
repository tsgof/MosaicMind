import { Children, type ReactNode } from 'react';

/** Read-only DOM layout blocks, split only after existing line breaks. Text is
 * neither normalized nor truncated. Native selection still spans every block.
 * Editable DOM must never use this helper. */
export function documentVectorBlocks(children: ReactNode): ReactNode {
  return Children.map(children, (child, index) => {
    if (typeof child !== 'string' || child.length < 8192) return child;
    const blocks: ReactNode[] = [];
    let start = 0;
    while (start < child.length) {
      const newline = child.indexOf('\n', start + 4096);
      const end = newline < 0 ? child.length : newline + 1;
      blocks.push(<span data-vector-block key={`${index}:${start}`}>{child.slice(start, end)}</span>);
      start = end;
    }
    return blocks;
  });
}
