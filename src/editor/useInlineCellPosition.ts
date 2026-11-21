import { useLayoutEffect, useState } from 'react';
import { autoUpdate } from '@floating-ui/react';

export function useInlineCellPosition(cell: HTMLTableCellElement, pane: HTMLElement, stale: boolean) {
  const [position, setPosition] = useState<{ cell: DOMRect | null; pane: DOMRect }>({
    cell: null,
    pane: new DOMRect(),
  });
  useLayoutEffect(() => {
    const scroller = cell.closest('.preview-table-scroll');
    const update = () => {
      const bounds = pane.getBoundingClientRect(),
        box = cell.getBoundingClientRect(),
        clip = scroller?.getBoundingClientRect();
      const left = Math.max(box.left, bounds.left, clip?.left ?? 0, 0),
        right = Math.min(box.right, bounds.right, clip?.right ?? innerWidth, innerWidth);
      const top = Math.max(box.top, bounds.top, 0),
        bottom = Math.min(box.bottom, bounds.bottom, innerHeight);
      const width = right - left,
        height = bottom - top;
      const visible =
        !stale &&
        cell.isConnected &&
        box.width > 0 &&
        box.height > 0 &&
        width >= Math.min(48, box.width) - 1 &&
        height >= Math.min(20, box.height) - 1;
      setPosition({ pane: bounds, cell: visible ? new DOMRect(left, top, width, height) : null });
    };
    if (!stale && cell.isConnected) return autoUpdate(cell, pane, update);
    return autoUpdate(pane, pane, update);
  }, [cell, pane, stale]);
  return position;
}
