import { useLayoutEffect, type RefObject } from 'react';

/** One stop per eligible table; arrows move the stop without consuming Tab. */
export function usePreviewCellKeyboard(table: RefObject<HTMLTableElement | null>, enabled: boolean, contents: unknown) {
  useLayoutEffect(() => {
    const dom = table.current;
    if (!dom || !enabled) return;
    const controls = new AbortController(),
      signal = controls.signal;
    const cells = Array.from(dom.rows).flatMap((row) => Array.from(row.cells));
    if (!cells.length) return;
    const focus = (cell: HTMLTableCellElement) => {
      for (const item of cells) if (item.tabIndex === 0 && item !== cell) item.tabIndex = -1;
      cell.tabIndex = 0;
    };
    for (const cell of cells) {
      cell.tabIndex = -1;
      cell.setAttribute('aria-keyshortcuts', 'Enter F2');
    }
    focus(cells.find((cell) => cell === dom.ownerDocument.activeElement) ?? cells[0]!);
    dom.addEventListener(
      'focusin',
      (event) => {
        if (event.target instanceof HTMLTableCellElement && cells.includes(event.target)) focus(event.target);
      },
      { signal },
    );
    return () => {
      controls.abort();
      for (const cell of cells) {
        cell.removeAttribute('tabindex');
        cell.removeAttribute('aria-keyshortcuts');
      }
    };
  }, [table, enabled, contents]);
}
